import { Router } from 'express';
import { db } from '../db';
import {
  gameAdministrators,
  rosterExceptionDates,
  rosters,
  users,
} from '../db/schema';
import { asc, eq, inArray } from 'drizzle-orm';
import { parseGameFormat } from '../domain/gameFormat';
import {
  parseDateString,
  parseTimeOfDay,
} from '../domain/rosterSchedule';
import {
  removeRosterGames,
  synchronizeRoster,
  type RosterSyncSummary,
  type RosterTemplate,
} from '../services/rosterSyncService';
import { getUserSelectFields } from '../utils/dbQueryUtils';

const router = Router();

type RosterResponse = typeof rosters.$inferSelect & {
  exceptionDates: string[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  administrators: Array<{ userId: number; user: any }>;
};

async function loadRosterResponse(rosterId: number): Promise<RosterResponse | null> {
  const [roster] = await db.select().from(rosters).where(eq(rosters.id, rosterId)).limit(1);
  if (!roster) {
    return null;
  }
  const [exceptions, admins] = await Promise.all([
    db
      .select({ exceptionDate: rosterExceptionDates.exceptionDate })
      .from(rosterExceptionDates)
      .where(eq(rosterExceptionDates.rosterId, rosterId))
      .orderBy(asc(rosterExceptionDates.exceptionDate)),
    db
      .select({
        userId: gameAdministrators.userId,
        user: getUserSelectFields(),
      })
      .from(gameAdministrators)
      .innerJoin(users, eq(users.id, gameAdministrators.userId))
      .where(eq(gameAdministrators.rosterId, rosterId))
      .orderBy(asc(users.displayName)),
  ]);
  return {
    ...roster,
    exceptionDates: exceptions.map((e) => e.exceptionDate),
    administrators: admins,
  };
}

type ValidatedRosterInput = RosterTemplate & {
  exceptionDates: string[];
  administratorUserIds: number[];
};

function validateRosterInput(body: any): { ok: true; value: ValidatedRosterInput } | { ok: false; error: string } {
  const {
    dayOfWeek,
    timeOfDay,
    startDate,
    endDate,
    gameFormat: gameFormatInput,
    maxPlayers,
    unregisterDeadlineHours,
    paymentAmount,
    pricingMode = 'per_participant',
    locationName,
    locationLink,
    title,
    exceptionDates = [],
    administratorUserIds = [],
  } = body ?? {};

  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    return { ok: false, error: 'dayOfWeek must be an integer between 0 (Monday) and 6 (Sunday)' };
  }
  try {
    parseTimeOfDay(timeOfDay);
  } catch {
    return { ok: false, error: 'timeOfDay must be HH:mm' };
  }
  try {
    parseDateString(startDate);
    parseDateString(endDate);
  } catch {
    return { ok: false, error: 'startDate and endDate must be YYYY-MM-DD dates' };
  }
  if (startDate > endDate) {
    return { ok: false, error: 'startDate must be on or before endDate' };
  }
  const gameFormat = parseGameFormat(gameFormatInput);
  if (!gameFormat) {
    return { ok: false, error: 'gameFormat must be recreational or positions' };
  }
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2) {
    return { ok: false, error: 'maxPlayers must be an integer of at least 2' };
  }
  if (!Number.isInteger(unregisterDeadlineHours) || unregisterDeadlineHours < 0) {
    return { ok: false, error: 'unregisterDeadlineHours must be a non-negative integer' };
  }
  if (!Number.isInteger(paymentAmount) || paymentAmount < 0) {
    return { ok: false, error: 'paymentAmount must be a non-negative integer (cents)' };
  }
  if (pricingMode !== 'per_participant' && pricingMode !== 'total_cost') {
    return { ok: false, error: "pricingMode must be 'per_participant' or 'total_cost'" };
  }
  if (!Array.isArray(exceptionDates) || exceptionDates.some((d: unknown) => typeof d !== 'string')) {
    return { ok: false, error: 'exceptionDates must be an array of YYYY-MM-DD dates' };
  }
  try {
    exceptionDates.forEach((d: string) => parseDateString(d));
  } catch {
    return { ok: false, error: 'exceptionDates must be YYYY-MM-DD dates' };
  }
  if (!Array.isArray(administratorUserIds) || administratorUserIds.some((id: unknown) => !Number.isInteger(id))) {
    return { ok: false, error: 'administratorUserIds must be an array of user ids' };
  }

  return {
    ok: true,
    value: {
      dayOfWeek,
      timeOfDay,
      startDate,
      endDate,
      gameFormat,
      maxPlayers,
      unregisterDeadlineHours,
      paymentAmount,
      pricingMode,
      locationName: locationName ?? null,
      locationLink: locationLink ?? null,
      title: title ?? null,
      exceptionDates: [...new Set(exceptionDates as string[])],
      administratorUserIds: [...new Set(administratorUserIds as number[])],
      createdById: 0, // set by caller
    },
  };
}

async function assertUsersExist(userIds: number[]): Promise<boolean> {
  if (userIds.length === 0) {
    return true;
  }
  const found = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.id, userIds));
  return found.length === userIds.length;
}

function rosterColumns(input: ValidatedRosterInput) {
  return {
    dayOfWeek: input.dayOfWeek,
    timeOfDay: input.timeOfDay,
    startDate: input.startDate,
    endDate: input.endDate,
    gameFormat: input.gameFormat,
    maxPlayers: input.maxPlayers,
    unregisterDeadlineHours: input.unregisterDeadlineHours,
    paymentAmount: input.paymentAmount,
    pricingMode: input.pricingMode,
    locationName: input.locationName,
    locationLink: input.locationLink,
    title: input.title,
  };
}

async function replaceChildren(
  tx: any,
  rosterId: number,
  input: ValidatedRosterInput,
): Promise<void> {
  await tx.delete(rosterExceptionDates).where(eq(rosterExceptionDates.rosterId, rosterId));
  await tx.delete(gameAdministrators).where(eq(gameAdministrators.rosterId, rosterId));
  if (input.exceptionDates.length > 0) {
    await tx.insert(rosterExceptionDates).values(
      input.exceptionDates.map((exceptionDate) => ({ rosterId, exceptionDate })),
    );
  }
  if (input.administratorUserIds.length > 0) {
    await tx.insert(gameAdministrators).values(
      input.administratorUserIds.map((userId) => ({ rosterId, userId })),
    );
  }
}

router.get('/', async (_req, res) => {
  try {
    const rows = await db.select().from(rosters).orderBy(asc(rosters.dayOfWeek), asc(rosters.timeOfDay));
    const result = [];
    for (const row of rows) {
      const loaded = await loadRosterResponse(row.id);
      if (loaded) {
        result.push(loaded);
      }
    }
    res.json(result);
  } catch (error) {
    console.error('Error fetching rosters:', error);
    res.status(500).json({ error: 'Failed to fetch rosters' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Invalid roster ID' });
    }
    const roster = await loadRosterResponse(id);
    if (!roster) {
      return res.status(404).json({ error: 'Roster not found' });
    }
    res.json(roster);
  } catch (error) {
    console.error('Error fetching roster:', error);
    res.status(500).json({ error: 'Failed to fetch roster' });
  }
});

router.post('/', async (req, res) => {
  try {
    const validated = validateRosterInput(req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error });
    }
    const input = validated.value;
    if (!(await assertUsersExist(input.administratorUserIds))) {
      return res.status(404).json({ error: 'One or more administrator user ids do not exist' });
    }

    const { roster, sync } = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(rosters)
        .values({ ...rosterColumns(input), createdById: req.user!.id })
        .returning();
      await replaceChildren(tx, created.id, input);
      const syncSummary: RosterSyncSummary = await synchronizeRoster(
        tx as any,
        created,
        input.exceptionDates,
      );
      return { roster: created, sync: syncSummary };
    });

    const response = await loadRosterResponse(roster.id);
    res.status(201).json({ ...response, sync });
  } catch (error) {
    console.error('Error creating roster:', error);
    res.status(500).json({ error: 'Failed to create roster' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Invalid roster ID' });
    }
    const validated = validateRosterInput(req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error });
    }
    const input = validated.value;
    if (!(await assertUsersExist(input.administratorUserIds))) {
      return res.status(404).json({ error: 'One or more administrator user ids do not exist' });
    }

    const result = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(rosters)
        .set({ ...rosterColumns(input), updatedAt: new Date() })
        .where(eq(rosters.id, id))
        .returning();
      if (!updated) {
        return null;
      }
      await replaceChildren(tx, id, input);
      const syncSummary = await synchronizeRoster(tx as any, updated, input.exceptionDates);
      return { sync: syncSummary };
    });
    if (!result) {
      return res.status(404).json({ error: 'Roster not found' });
    }
    const { sync } = result;

    const response = await loadRosterResponse(id);
    res.json({ ...response, sync });
  } catch (error) {
    console.error('Error updating roster:', error);
    res.status(500).json({ error: 'Failed to update roster' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Invalid roster ID' });
    }
    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(rosters).where(eq(rosters.id, id)).limit(1);
      if (!existing) {
        return false;
      }
      await removeRosterGames(tx as any, id);
      await tx.delete(rosters).where(eq(rosters.id, id));
      return true;
    });
    if (!deleted) {
      return res.status(404).json({ error: 'Roster not found' });
    }
    res.status(204).send();
  } catch (error) {
    console.error('Error deleting roster:', error);
    res.status(500).json({ error: 'Failed to delete roster' });
  }
});

export default router;
