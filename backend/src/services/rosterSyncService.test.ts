import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { and, eq, inArray } from 'drizzle-orm';
import { pool, db } from '../db';
import { migrateTestDatabase } from '../db/migrateForTests';
import {
  gameRegistrations,
  games,
  paymentRequests,
  rosters,
  spotOffers,
  users,
} from '../db/schema';
import { removeRosterGames, synchronizeRoster, type RosterTemplate } from './rosterSyncService';

const NOW = new Date('2026-06-01T00:00:00Z');

const BASE_TEMPLATE: RosterTemplate = {
  dayOfWeek: 0, // Mondays
  timeOfDay: '20:00',
  startDate: '2026-06-01',
  endDate: '2026-06-30',
  gameFormat: 'recreational',
  maxPlayers: 10,
  unregisterDeadlineHours: 5,
  paymentAmount: 1000,
  pricingMode: 'per_participant',
  createdById: 0, // replaced by createRoster()
  locationName: 'Main hall',
  locationLink: null,
  title: 'Monday game',
};

describe('roster sync service', { concurrency: false }, () => {
  const userIds: number[] = [];
  const rosterIds: number[] = [];
  const gameIds: number[] = [];

  before(async () => {
    await migrateTestDatabase();
  });

  after(async () => {
    await pool.end();
  });

  afterEach(async () => {
    if (gameIds.length > 0) {
      await db.delete(spotOffers).where(inArray(spotOffers.gameId, gameIds));
      await db.delete(paymentRequests).where(
        inArray(
          paymentRequests.gameRegistrationId,
          db
            .select({ id: gameRegistrations.id })
            .from(gameRegistrations)
            .where(inArray(gameRegistrations.gameId, gameIds)),
        ),
      );
      await db.delete(gameRegistrations).where(inArray(gameRegistrations.gameId, gameIds));
      await db.delete(games).where(inArray(games.id, gameIds));
      gameIds.length = 0;
    }
    if (rosterIds.length > 0) {
      await db.delete(rosters).where(inArray(rosters.id, rosterIds));
      rosterIds.length = 0;
    }
    if (userIds.length > 0) {
      await db.delete(users).where(inArray(users.id, userIds));
      userIds.length = 0;
    }
  });

  async function createUser(displayName: string) {
    const [user] = await db.insert(users).values({ displayName }).returning();
    userIds.push(user.id);
    return user;
  }

  async function createRoster(overrides: Partial<RosterTemplate> = {}) {
    const admin = await createUser('Roster Admin');
    const [roster] = await db
      .insert(rosters)
      .values({ ...BASE_TEMPLATE, createdById: admin.id, ...overrides })
      .returning();
    rosterIds.push(roster.id);
    return roster;
  }

  async function linkedGames(rosterId: number) {
    const rows = await db
      .select()
      .from(games)
      .where(eq(games.rosterId, rosterId))
      .orderBy(games.dateTime);
    gameIds.push(...rows.map((g) => g.id));
    return rows;
  }

  it('creates one future game per occurrence, in Amsterdam time', async () => {
    const roster = await createRoster();
    const summary = await synchronizeRoster(db, roster, [], NOW);

    assert.deepEqual(summary, { created: 5, updated: 0, deleted: 0 });
    const rows = await linkedGames(roster.id);
    assert.equal(rows.length, 5);
    // 20:00 CEST = 18:00Z.
    assert.equal(new Date(rows[0].dateTime).toISOString(), '2026-06-01T18:00:00.000Z');
    assert.equal(rows[0].maxPlayers, 10);
    assert.equal(rows[0].paymentAmount, 1000);
    assert.equal(rows[0].locationName, 'Main hall');
    assert.equal(rows[0].gameFormat, 'recreational');
  });

  it('is idempotent', async () => {
    const roster = await createRoster();
    await synchronizeRoster(db, roster, [], NOW);
    const second = await synchronizeRoster(db, roster, [], NOW);
    assert.deepEqual(second, { created: 0, updated: 0, deleted: 0 });
    assert.equal((await linkedGames(roster.id)).length, 5);
  });

  it('updates eligible games when the template changes, and deletes exception dates', async () => {
    const roster = await createRoster();
    await synchronizeRoster(db, roster, [], NOW);

    const changed = { ...roster, timeOfDay: '21:00', maxPlayers: 12 };
    const updated = await db
      .update(rosters)
      .set(changed)
      .where(eq(rosters.id, roster.id))
      .returning();
    const summary = await synchronizeRoster(db, updated[0], ['2026-06-15'], NOW);

    assert.deepEqual(summary, { created: 0, updated: 4, deleted: 1 });
    const rows = await linkedGames(roster.id);
    assert.equal(rows.length, 4);
    assert.ok(rows.every((g) => g.maxPlayers === 12));
    assert.equal(new Date(rows[0].dateTime).toISOString(), '2026-06-01T19:00:00.000Z');
  });

  it('protects games with registrations and past games', async () => {
    const roster = await createRoster();
    await synchronizeRoster(db, roster, [], NOW);
    const rows = await linkedGames(roster.id);
    const secondMonday = rows[1]; // 2026-06-08
    const user = await createUser('Registered Player');
    await db.insert(gameRegistrations).values({ gameId: secondMonday.id, userId: user.id });

    // Now: after the first Monday, so it is past; change everything.
    const laterNow = new Date('2026-06-02T00:00:00Z');
    const changed = { ...roster, maxPlayers: 99, timeOfDay: '22:00' };
    const updated = await db
      .update(rosters)
      .set(changed)
      .where(eq(rosters.id, roster.id))
      .returning();
    const summary = await synchronizeRoster(db, updated[0], [], laterNow);

    assert.deepEqual(summary, { created: 0, updated: 3, deleted: 0 });
    const after = await linkedGames(roster.id);
    const past = after.find((g) => g.id === rows[0].id)!;
    assert.equal(past.maxPlayers, 10);
    assert.equal(new Date(past.dateTime).toISOString(), '2026-06-01T18:00:00.000Z');
    const registered = after.find((g) => g.id === secondMonday.id)!;
    assert.equal(registered.maxPlayers, 10);
    assert.equal(new Date(registered.dateTime).toISOString(), '2026-06-08T18:00:00.000Z');
  });

  it('does not create past occurrences', async () => {
    const roster = await createRoster();
    const summary = await synchronizeRoster(db, roster, [], new Date('2026-06-20T00:00:00Z'));
    assert.deepEqual(summary, { created: 2, updated: 0, deleted: 0 });
    const rows = await linkedGames(roster.id);
    assert.deepEqual(
      rows.map((g) => new Date(g.dateTime).toISOString()),
      ['2026-06-22T18:00:00.000Z', '2026-06-29T18:00:00.000Z'],
    );
  });

  it('removeRosterGames deletes only eligible future games', async () => {
    const roster = await createRoster();
    await synchronizeRoster(db, roster, [], NOW);
    const rows = await linkedGames(roster.id);
    const user = await createUser('Keeps Spot');
    await db.insert(gameRegistrations).values({ gameId: rows[1].id, userId: user.id });

    const summary = await removeRosterGames(db, roster.id, new Date('2026-06-02T00:00:00Z'));
    // 2026-06-01 is past, 2026-06-08 has a registration; the other 3 go.
    assert.deepEqual(summary, { created: 0, updated: 0, deleted: 3 });
    const remaining = await db.select().from(games).where(eq(games.rosterId, roster.id));
    assert.equal(remaining.length, 2);
  });

  it('works inside a caller transaction', async () => {
    const roster = await createRoster();
    const summary = await db.transaction(async (tx) => synchronizeRoster(tx as any, roster, [], NOW));
    assert.deepEqual(summary, { created: 5, updated: 0, deleted: 0 });
    assert.equal((await linkedGames(roster.id)).length, 5);
  });
});
