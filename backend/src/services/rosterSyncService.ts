import { and, eq, inArray, sql } from 'drizzle-orm';
import { clubWallTimeToUtc, generateOccurrenceDates } from '../domain/rosterSchedule';
import {
  gameRegistrations,
  games,
  paymentRequests,
  rosters,
} from '../db/schema';

/**
 * Roster synchronization.
 *
 * Must run inside a caller-owned transaction (roster create/update/delete),
 * so it accepts any drizzle executor (`db` or a `tx`).
 * Idempotent: re-running with the same template is a no-op.
 *
 * Eligibility: only future games (dateTime > now) with zero registrations
 * may be created, updated, or deleted. Past games and games with any
 * registrations (confirmed or waitlisted, incl. guests) are skipped
 * unchanged. Games with payment requests are never deleted.
 */

export type RosterSyncSummary = {
  created: number;
  updated: number;
  deleted: number;
};

export type RosterTemplate = Pick<
  typeof rosters.$inferInsert,
  | 'dayOfWeek'
  | 'timeOfDay'
  | 'startDate'
  | 'endDate'
  | 'gameFormat'
  | 'maxPlayers'
  | 'unregisterDeadlineHours'
  | 'paymentAmount'
  | 'pricingMode'
  | 'locationName'
  | 'locationLink'
  | 'title'
  | 'createdById'
>;

type GameRow = typeof games.$inferSelect;

/** Minimal query-executor surface shared by `db` and transaction objects. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbExecutor = any;

function isFuture(game: GameRow, now: Date): boolean {
  return new Date(game.dateTime).getTime() > now.getTime();
}

function templateValues(template: RosterTemplate, dateTime: Date) {
  return {
    dateTime,
    gameFormat: template.gameFormat,
    maxPlayers: template.maxPlayers,
    unregisterDeadlineHours: template.unregisterDeadlineHours,
    paymentAmount: template.paymentAmount,
    pricingMode: template.pricingMode,
    locationName: template.locationName ?? null,
    locationLink: template.locationLink ?? null,
    title: template.title ?? null,
  };
}

function templateDiffers(game: GameRow, template: RosterTemplate, dateTime: Date): boolean {
  const next = templateValues(template, dateTime);
  return (
    new Date(game.dateTime).getTime() !== next.dateTime.getTime() ||
    game.gameFormat !== next.gameFormat ||
    game.maxPlayers !== next.maxPlayers ||
    game.unregisterDeadlineHours !== next.unregisterDeadlineHours ||
    game.paymentAmount !== next.paymentAmount ||
    game.pricingMode !== next.pricingMode ||
    (game.locationName ?? null) !== next.locationName ||
    (game.locationLink ?? null) !== next.locationLink ||
    (game.title ?? null) !== next.title
  );
}

/**
 * Core sync: reconcile linked games of `rosterId` with `desiredDates`
 * (Amsterdam `YYYY-MM-DD` occurrence dates). `template` supplies the
 * inherited game properties; pass `desiredDates: []` on roster delete.
 */
export async function applyRosterSync(
  executor: DbExecutor,
  input: {
    rosterId: number;
    template: RosterTemplate;
    desiredDates: readonly string[];
    now?: Date;
  },
): Promise<RosterSyncSummary> {
  const now = input.now ?? new Date();
  const desired = new Set(input.desiredDates);

  const existing: GameRow[] = await executor
    .select()
    .from(games)
    .where(eq(games.rosterId, input.rosterId))
    .orderBy(games.dateTime);

  const summary: RosterSyncSummary = { created: 0, updated: 0, deleted: 0 };
  if (existing.length === 0 && desired.size === 0) {
    return summary;
  }

  const gameIds = existing.map((g) => g.id);
  const registrationCounts = new Map<number, number>();
  const gamesWithPaymentRequests = new Set<number>();
  if (gameIds.length > 0) {
    const counts = await executor
      .select({ gameId: gameRegistrations.gameId, count: sql<number>`count(*)::int` })
      .from(gameRegistrations)
      .where(inArray(gameRegistrations.gameId, gameIds))
      .groupBy(gameRegistrations.gameId);
    for (const row of counts) {
      if (row.gameId != null) {
        registrationCounts.set(row.gameId, Number(row.count));
      }
    }
    const paid = await executor
      .selectDistinct({ gameId: gameRegistrations.gameId })
      .from(paymentRequests)
      .innerJoin(
        gameRegistrations,
        eq(gameRegistrations.id, paymentRequests.gameRegistrationId),
      )
      .where(inArray(gameRegistrations.gameId, gameIds));
    for (const row of paid) {
      if (row.gameId != null) {
        gamesWithPaymentRequests.add(row.gameId);
      }
    }
  }

  const isEligible = (game: GameRow): boolean =>
    isFuture(game, now) &&
    (registrationCounts.get(game.id) ?? 0) === 0 &&
    !gamesWithPaymentRequests.has(game.id);

  // First linked game per UTC calendar date is the occurrence owner;
  // any extra linked game on the same date is redundant.
  const ownerByDate = new Map<string, GameRow>();
  const extras: GameRow[] = [];
  for (const game of existing) {
    const date = new Date(game.dateTime).toISOString().slice(0, 10);
    if (ownerByDate.has(date)) {
      extras.push(game);
    } else {
      ownerByDate.set(date, game);
    }
  }

  // Create missing / update eligible desired occurrences.
  for (const date of input.desiredDates) {
    const dateTime = clubWallTimeToUtc(date, input.template.timeOfDay);
    const owner = ownerByDate.get(date);
    if (!owner) {
      if (dateTime.getTime() > now.getTime()) {
        await executor.insert(games).values({
          ...templateValues(input.template, dateTime),
          rosterId: input.rosterId,
          createdById: input.template.createdById,
        });
        summary.created += 1;
      }
      continue;
    }
    if (isEligible(owner) && templateDiffers(owner, input.template, dateTime)) {
      await executor
        .update(games)
        .set(templateValues(input.template, dateTime))
        .where(eq(games.id, owner.id));
      summary.updated += 1;
    }
  }

  // Delete eligible redundant linked games (undesired dates + duplicates).
  const redundant = [
    ...extras,
    ...existing.filter((g) => !desired.has(new Date(g.dateTime).toISOString().slice(0, 10))),
  ];
  for (const game of redundant) {
    if (isEligible(game)) {
      await executor.delete(games).where(eq(games.id, game.id));
      summary.deleted += 1;
    }
  }

  return summary;
}

/** Synchronize a roster's games from its template + exception dates. */
export async function synchronizeRoster(
  executor: DbExecutor,
  roster: RosterTemplate & { id: number },
  exceptionDates: readonly string[] = [],
  now?: Date,
): Promise<RosterSyncSummary> {
  const desiredDates = generateOccurrenceDates({
    dayOfWeek: roster.dayOfWeek,
    startDate: roster.startDate,
    endDate: roster.endDate,
    exceptionDates,
  });
  return applyRosterSync(executor, {
    rosterId: roster.id,
    template: roster,
    desiredDates,
    now,
  });
}

/**
 * Roster delete: remove eligible future linked games. Past/registered games
 * stay; the subsequent hard delete of the roster row sets their
 * `roster_id` to NULL via the FK.
 */
export async function removeRosterGames(
  executor: DbExecutor,
  rosterId: number,
  now?: Date,
): Promise<RosterSyncSummary> {
  const [roster] = await executor.select().from(rosters).where(eq(rosters.id, rosterId)).limit(1);
  if (!roster) {
    return { created: 0, updated: 0, deleted: 0 };
  }
  return applyRosterSync(executor, {
    rosterId,
    template: roster,
    desiredDates: [],
    now,
  });
}
