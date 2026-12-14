import type { ManagedTransaction } from 'neo4j-driver';
import { nextId } from '../../neo4j/ids';
import {
  booleanField,
  dateOrNullField,
  fromDate,
  int,
  numberField,
  numberOrNullField,
  recordMapper,
  stringField,
  stringOrNullField,
} from '../../neo4j/mappers';
import { read, write } from '../../neo4j/tx';
import type { PlayerLevelUser, User, UserRepository, UserSearchResult } from '../userRepository';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/**
 * UserRepository on Neo4j (ADR 1). A user is a (:User) node; two of its Postgres columns are relationships here:
 *   blocked_by_id          → (:User)-[:BLOCKED_BY]->(:User)
 *   player_level_set_by_id → (:User)-[:LEVEL_SET_BY {at}]->(:User)   (player_level_set_at moves onto the link)
 * The same contract tests run against this and the Postgres repository (userRepository.contract.ts).
 */

/** The user's properties plus the two links, as one map; Neo4j has no null properties, so absent means null. */
const USER_MAP = `u {
  .*,
  blockedById: blocker.id,
  playerLevelSetById: setter.id,
  playerLevelSetAt: levelSet.at
}`;
const WITH_LINKS = `
  OPTIONAL MATCH (u)-[:BLOCKED_BY]->(blocker:User)
  OPTIONAL MATCH (u)-[levelSet:LEVEL_SET_BY]->(setter:User)`;

/** Turns a record's map into a User with every field present, in the shape Postgres returns. The guards fail
 * the build if User and the parsers ever drift apart (as in pgUserRepository.ts, against the Drizzle row). */
const userFields = {
  id: numberField,
  telegramId: stringOrNullField,
  telegramUsername: stringOrNullField,
  displayName: stringField,
  avatarUrl: stringOrNullField,
  prevDisplayNames: stringOrNullField,
  blockReason: stringOrNullField,
  blockedById: numberOrNullField,
  isAdmin: booleanField(false),
  isTc: booleanField(false),
  phoneNumber: stringOrNullField,
  playerLevel: stringOrNullField,
  playerLevelSetById: numberOrNullField,
  playerLevelSetAt: dateOrNullField,
  createdAt: dateOrNullField,
};
const toUser = recordMapper(userFields);
const userMatchesUser: Same<User, ReturnType<typeof toUser>> = true;
void userMatchesUser;

async function oneUser(tx: ManagedTransaction, match: string, params: Record<string, unknown>): Promise<User | null> {
  // WITH u: Cypher needs it between a write (SET, CREATE) and the reads that follow.
  const result = await tx.run(`${match}\n  WITH u${WITH_LINKS}\n  RETURN ${USER_MAP} AS user`, params);
  return result.records.length ? toUser(result.records[0].get('user')) : null;
}

const PLAYER_LEVEL_MAP = `{
  id: u.id, displayName: u.displayName, telegramUsername: u.telegramUsername, telegramId: u.telegramId,
  avatarUrl: u.avatarUrl, blockReason: u.blockReason, phoneNumber: u.phoneNumber, playerLevel: u.playerLevel,
  playerLevelSetById: setter.id, setterDisplayName: setter.displayName
}`;
const toPlayerLevelUser = recordMapper({
  id: numberField,
  displayName: stringField,
  telegramUsername: stringOrNullField,
  telegramId: stringOrNullField,
  avatarUrl: stringOrNullField,
  blockReason: stringOrNullField,
  phoneNumber: stringOrNullField,
  playerLevel: stringOrNullField,
  playerLevelSetById: numberOrNullField,
  setterDisplayName: stringOrNullField,
});
const playerLevelMatchesPlayerLevelUser: Same<PlayerLevelUser, ReturnType<typeof toPlayerLevelUser>> = true;
void playerLevelMatchesPlayerLevelUser;

/**
 * The full-text query for a search text: the text split the way the index splits it (runs of letters, digits and
 * underscores), each piece a *wildcard* term, all required. The index narrows the candidates; the exact CONTAINS
 * after it gives Postgres's ILIKE '%q%' semantics. No user character reaches the Lucene query, so nothing needs
 * escaping. Null when the text has no such piece (e.g. "+"): then every user is a candidate.
 */
export function fullTextQuery(text: string): string | null {
  const pieces = text.toLowerCase().match(/[\p{L}\p{N}_]+/gu);
  return pieces ? pieces.map((p) => `*${p}*`).join(' AND ') : null;
}

const SEARCH_FILTER = 'toLower(u.displayName) CONTAINS $q OR toLower(coalesce(u.telegramUsername, \'\')) CONTAINS $q';
const SEARCH_RETURN = `RETURN {
  id: u.id, displayName: u.displayName, telegramUsername: u.telegramUsername, telegramId: u.telegramId,
  avatarUrl: u.avatarUrl, blockReason: u.blockReason
} AS user`;

const toSearchResult = recordMapper({
  id: numberField,
  displayName: stringField,
  telegramUsername: stringOrNullField,
  telegramId: stringOrNullField,
  avatarUrl: stringOrNullField,
  blockReason: stringOrNullField,
});
const searchMatchesSearchResult: Same<UserSearchResult, ReturnType<typeof toSearchResult>> = true;
void searchMatchesSearchResult;

export const neo4jUserRepository: UserRepository = {
  findById: (userId) => read((tx) => oneUser(tx, 'MATCH (u:User {id: $id})', { id: int(userId) })),

  findByTelegramId: (telegramId) => read((tx) => oneUser(tx, 'MATCH (u:User {telegramId: $telegramId})', { telegramId })),

  updateTelegramProfile: (telegramId, fields) =>
    write(async (tx) => {
      const user = await oneUser(
        tx,
        `MATCH (u:User {telegramId: $telegramId})
         SET u.displayName = $displayName, u.avatarUrl = $avatarUrl, u.telegramUsername = $telegramUsername`,
        { telegramId, ...fields },
      );
      if (!user) throw new Error(`no user with telegramId ${telegramId}`);
      return user;
    }),

  insertTelegramUser: (fields) =>
    write(async (tx) => {
      const id = await nextId(tx, 'User');
      const user = await oneUser(
        tx,
        `CREATE (u:User {
           id: $id, telegramId: $telegramId, displayName: $displayName, telegramUsername: $telegramUsername,
           avatarUrl: $avatarUrl, isAdmin: false, isTc: false, createdAt: datetime()
         })`,
        { id: int(id), ...fields },
      );
      return user!;
    }),

  updateDisplayName: (userId, displayName, prevDisplayNames) =>
    write((tx) =>
      oneUser(tx, 'MATCH (u:User {id: $id}) SET u.displayName = $displayName, u.prevDisplayNames = $prevDisplayNames', {
        id: int(userId), displayName, prevDisplayNames,
      }),
    ),

  search: (query) =>
    read(async (tx) => {
      const q = query.toLowerCase();
      const lucene = fullTextQuery(query);
      const candidates = lucene
        ? "CALL db.index.fulltext.queryNodes('user_search', $lucene) YIELD node AS u"
        : 'MATCH (u:User)';
      const result = await tx.run(`${candidates} WITH u WHERE ${SEARCH_FILTER} ${SEARCH_RETURN}`, { q, lucene });
      return result.records.map((r) => toSearchResult(r.get('user')));
    }),

  block: (userId, reason, blockedById) =>
    write((tx) =>
      oneUser(
        tx,
        `MATCH (u:User {id: $id}), (by:User {id: $byId})
         OPTIONAL MATCH (u)-[old:BLOCKED_BY]->()
         DELETE old
         SET u.blockReason = $reason
         MERGE (u)-[:BLOCKED_BY]->(by)`,
        { id: int(userId), byId: int(blockedById), reason },
      ),
    ),

  unblock: (userId) =>
    write((tx) =>
      oneUser(
        tx,
        `MATCH (u:User {id: $id})
         OPTIONAL MATCH (u)-[old:BLOCKED_BY]->()
         DELETE old
         REMOVE u.blockReason`,
        { id: int(userId) },
      ),
    ),

  listWithPlayerLevels: () =>
    read(async (tx) => {
      const result = await tx.run(`MATCH (u:User) OPTIONAL MATCH (u)-[:LEVEL_SET_BY]->(setter:User) RETURN ${PLAYER_LEVEL_MAP} AS user`);
      return result.records.map((r) => toPlayerLevelUser(r.get('user')));
    }),

  findWithPlayerLevel: (userId) =>
    read(async (tx) => {
      const result = await tx.run(
        `MATCH (u:User {id: $id}) OPTIONAL MATCH (u)-[:LEVEL_SET_BY]->(setter:User) RETURN ${PLAYER_LEVEL_MAP} AS user`,
        { id: int(userId) },
      );
      return result.records.length ? toPlayerLevelUser(result.records[0].get('user')) : null;
    }),

  setPlayerLevel: (userId, playerLevel, setById, setAt) =>
    write(async (tx) => {
      const result = await tx.run(
        `MATCH (u:User {id: $id}), (by:User {id: $byId})
         OPTIONAL MATCH (u)-[old:LEVEL_SET_BY]->()
         DELETE old
         SET u.playerLevel = $playerLevel
         CREATE (u)-[:LEVEL_SET_BY {at: $at}]->(by)
         RETURN count(u) AS n`,
        { id: int(userId), byId: int(setById), playerLevel, at: fromDate(setAt) },
      );
      return result.records.length > 0 && Number(result.records[0].get('n')) > 0;
    }),
};
