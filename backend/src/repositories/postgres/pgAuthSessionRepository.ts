import { and, desc, eq, gt, lt, sql, type InferSelectModel } from 'drizzle-orm';
import { db } from '../../db';
import { authSessions } from '../../db/schema';
import type { AuthSession, AuthSessionRepository } from '../authSessionRepository';

// The storage-neutral AuthSession must stay exactly the auth_sessions row; this line stops compiling if they drift.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sessionMatchesRow: Same<AuthSession, InferSelectModel<typeof authSessions>> = true;
void sessionMatchesRow;

/** AuthSessionRepository on PostgreSQL, through Drizzle. The queries are the ones routes/auth.ts used to run itself. */
export const pgAuthSessionRepository: AuthSessionRepository = {
  async countRecent(phoneNumber, since) {
    const rows = await db
      .select({ cnt: sql<number>`count(*)` })
      .from(authSessions)
      .where(and(eq(authSessions.phoneNumber, phoneNumber), gt(authSessions.createdAt, since)));
    // node-postgres returns count(*) as a string (bigint); the old route compared with >= and never noticed.
    return Number(rows[0]?.cnt ?? 0);
  },

  async findLatest(phoneNumber) {
    const rows = await db
      .select()
      .from(authSessions)
      .where(eq(authSessions.phoneNumber, phoneNumber))
      .orderBy(desc(authSessions.createdAt))
      .limit(1);
    return rows[0] || null;
  },

  async deleteOlderThan(phoneNumber, before) {
    const deleted = await db
      .delete(authSessions)
      .where(and(eq(authSessions.phoneNumber, phoneNumber), lt(authSessions.createdAt, before)))
      .returning({ id: authSessions.id });
    return deleted.length;
  },

  async create({ id, phoneNumber, authCode, createdAt }) {
    const values: typeof authSessions.$inferInsert = { id, phoneNumber, authCode };
    if (createdAt) values.createdAt = createdAt;
    const rows = await db.insert(authSessions).values(values).returning();
    return rows[0];
  },

  async findById(id) {
    const rows = await db.select().from(authSessions).where(eq(authSessions.id, id)).limit(1);
    return rows[0] || null;
  },

  async invalidateCode(id) {
    await db.update(authSessions).set({ authCode: null }).where(eq(authSessions.id, id));
  },

  async startCreatingNewUser(id) {
    await db.update(authSessions).set({ creatingNewUser: true, authCode: null }).where(eq(authSessions.id, id));
  },

  async consume(id) {
    await db.update(authSessions).set({ authCode: null, creatingNewUser: false }).where(eq(authSessions.id, id));
  },
};