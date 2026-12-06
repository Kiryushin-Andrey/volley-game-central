/**
 * The users port: everything the app asks of user storage, one method per use case.
 * Implementations: repositories/postgres/pgUserRepository.ts (now), a Neo4j one later
 * (learn/PLAN.md, step 7). Pick one through repositories/index.ts, never import an implementation directly.
 *
 * Types here are storage-neutral on purpose: no Drizzle, no driver types, so any implementation can produce them.
 */

/** A user as the app sees it (same fields as the users table, without tying callers to it). */
export interface User {
  id: number;
  telegramId: string | null;
  telegramUsername: string | null;
  displayName: string;
  avatarUrl: string | null;
  /** Up to 5 earlier display names, newest first, comma-separated. */
  prevDisplayNames: string | null;
  blockReason: string | null;
  blockedById: number | null;
  isAdmin: boolean;
  isTc: boolean;
  phoneNumber: string | null;
  playerLevel: string | null;
  playerLevelSetById: number | null;
  playerLevelSetAt: Date | null;
  createdAt: Date | null;
}

export type TelegramProfileFields = {
  telegramId: string;
  displayName: string;
  telegramUsername: string | null;
  avatarUrl: string | null;
};

/** What the admin user search returns. */
export type UserSearchResult = Pick<User, 'id' | 'displayName' | 'telegramUsername' | 'telegramId' | 'avatarUrl' | 'blockReason'>;

/** A user with their player level and the display name of whoever set it (null if nobody did). */
export type PlayerLevelUser = Pick<
  User,
  'id' | 'displayName' | 'telegramUsername' | 'telegramId' | 'avatarUrl' | 'blockReason' | 'phoneNumber' | 'playerLevel' | 'playerLevelSetById'
> & { setterDisplayName: string | null };

export interface UserRepository {
  // Sign-in (middleware/auth.ts)
  findById(userId: number): Promise<User | null>;
  findByTelegramId(telegramId: string): Promise<User | null>;
  updateTelegramProfile(telegramId: string, fields: Omit<TelegramProfileFields, 'telegramId'>): Promise<User>;
  insertTelegramUser(fields: TelegramProfileFields): Promise<User>;

  // Own profile (routes/users.ts)
  /** Sets the display name and the history list; null when the user does not exist. */
  updateDisplayName(userId: number, displayName: string, prevDisplayNames: string): Promise<User | null>;

  // Moderation (routes/usersAdmin.ts)
  /** Case-insensitive substring match on display name or Telegram username. */
  search(query: string): Promise<UserSearchResult[]>;
  /** null when the user does not exist. */
  block(userId: number, reason: string, blockedById: number): Promise<User | null>;
  unblock(userId: number): Promise<User | null>;

  // Player levels (routes/playerLevels.ts)
  listWithPlayerLevels(): Promise<PlayerLevelUser[]>;
  findWithPlayerLevel(userId: number): Promise<PlayerLevelUser | null>;
  /** false when the user does not exist. */
  setPlayerLevel(userId: number, playerLevel: string, setById: number, setAt: Date): Promise<boolean>;
}
