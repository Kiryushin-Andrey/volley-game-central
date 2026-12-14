import { eq, ilike, or, type InferSelectModel } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../../db';
import { users } from '../../db/schema';
import type { User, UserRepository } from '../userRepository';

// The storage-neutral User must stay exactly the users row; this line stops compiling if the two drift apart.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const userMatchesRow: Same<User, InferSelectModel<typeof users>> = true;
void userMatchesRow;

const levelSetter = alias(users, 'levelSetter');
const playerLevelSelect = {
  id: users.id,
  displayName: users.displayName,
  telegramUsername: users.telegramUsername,
  telegramId: users.telegramId,
  avatarUrl: users.avatarUrl,
  blockReason: users.blockReason,
  phoneNumber: users.phoneNumber,
  playerLevel: users.playerLevel,
  playerLevelSetById: users.playerLevelSetById,
  setterDisplayName: levelSetter.displayName,
};

/** UserRepository on PostgreSQL, through Drizzle. The queries are the ones the routes used to run themselves. */
export const pgUserRepository: UserRepository = {
  async findById(userId) {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] || null;
  },

  async findByTelegramId(telegramId) {
    const rows = await db.select().from(users).where(eq(users.telegramId, telegramId)).limit(1);
    return rows[0] || null;
  },

  async updateTelegramProfile(telegramId, fields) {
    const [updated] = await db
      .update(users)
      .set({
        displayName: fields.displayName,
        avatarUrl: fields.avatarUrl,
        telegramUsername: fields.telegramUsername,
      })
      .where(eq(users.telegramId, telegramId))
      .returning();
    return updated;
  },

  async insertTelegramUser(fields) {
    const [created] = await db
      .insert(users)
      .values({
        telegramId: fields.telegramId,
        displayName: fields.displayName,
        telegramUsername: fields.telegramUsername,
        avatarUrl: fields.avatarUrl,
      })
      .returning();
    return created;
  },

  async updateDisplayName(userId, displayName, prevDisplayNames) {
    const [updated] = await db
      .update(users)
      .set({ displayName, prevDisplayNames })
      .where(eq(users.id, userId))
      .returning();
    return updated || null;
  },

  async search(query) {
    // % and _ are LIKE wildcards and \ is LIKE's escape character: escape them, so the text is matched literally.
    // (Before step 7 they were not escaped, and searching for "%" or "_" returned every user.)
    const literal = query.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
    const searchTerm = `%${literal}%`;
    return db
      .select({
        id: users.id,
        displayName: users.displayName,
        telegramUsername: users.telegramUsername,
        telegramId: users.telegramId,
        avatarUrl: users.avatarUrl,
        blockReason: users.blockReason,
      })
      .from(users)
      .where(or(ilike(users.displayName, searchTerm), ilike(users.telegramUsername, searchTerm)));
  },

  async block(userId, reason, blockedById) {
    const [updated] = await db
      .update(users)
      .set({ blockReason: reason, blockedById })
      .where(eq(users.id, userId))
      .returning();
    return updated || null;
  },

  async unblock(userId) {
    const [updated] = await db
      .update(users)
      .set({ blockReason: null, blockedById: null })
      .where(eq(users.id, userId))
      .returning();
    return updated || null;
  },

  async listWithPlayerLevels() {
    return db.select(playerLevelSelect).from(users).leftJoin(levelSetter, eq(users.playerLevelSetById, levelSetter.id));
  },

  async findWithPlayerLevel(userId) {
    const rows = await db
      .select(playerLevelSelect)
      .from(users)
      .leftJoin(levelSetter, eq(users.playerLevelSetById, levelSetter.id))
      .where(eq(users.id, userId))
      .limit(1);
    return rows[0] || null;
  },

  async setPlayerLevel(userId, playerLevel, setById, setAt) {
    const updated = await db
      .update(users)
      .set({ playerLevel, playerLevelSetById: setById, playerLevelSetAt: setAt })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return updated.length > 0;
  },
};
