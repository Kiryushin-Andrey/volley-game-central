import type { ManagedTransaction } from 'neo4j-driver';
import { booleanField, dateOrNullField, fromDate, recordMapper, stringField, stringOrNullField } from '../../neo4j/mappers';
import { read, write } from '../../neo4j/tx';
import type { AuthSession, AuthSessionRepository } from '../authSessionRepository';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/**
 * AuthSessionRepository on Neo4j (learn/PLAN.md, step 8). A session is a (:AuthSession) node and nothing else:
 * no relationships, its UUID as a string property, and no integer sequence (step 6 is for the areas with integer ids).
 * The constraints and the phone index already exist (step 5: auth_session_id, auth_session_phone).
 */

/** The session as one map; Neo4j stores no nulls, so an erased code reads back as absent, and the codec turns it into null. */
const SESSION_MAP = `s { .id, .phoneNumber, .authCode, .creatingNewUser, .createdAt }`;

const toSession = recordMapper({
  id: stringField,
  phoneNumber: stringField,
  authCode: stringOrNullField,
  creatingNewUser: booleanField(false),
  createdAt: dateOrNullField,
});
const sessionMatchesSession: Same<AuthSession, ReturnType<typeof toSession>> = true;
void sessionMatchesSession;

async function oneSession(tx: ManagedTransaction, params: Record<string, unknown>): Promise<AuthSession | null> {
  const result = await tx.run(`MATCH (s:AuthSession {id: $id}) RETURN ${SESSION_MAP} AS session`, params);
  return result.records.length ? toSession(result.records[0].get('session')) : null;
}

export const neo4jAuthSessionRepository: AuthSessionRepository = {
  countRecent: (phoneNumber, since) =>
    read((tx) =>
      tx
        .run(
          `MATCH (s:AuthSession {phoneNumber: $phoneNumber})
           WHERE s.createdAt > $since
           RETURN count(s) AS n`,
          { phoneNumber, since: fromDate(since) },
        )
        .then((r) => Number(r.records[0].get('n'))),
    ),

  findLatest: (phoneNumber) =>
    read(async (tx) => {
      const result = await tx.run(
        `MATCH (s:AuthSession {phoneNumber: $phoneNumber})
         WITH s ORDER BY s.createdAt DESC
         LIMIT 1
         RETURN ${SESSION_MAP} AS session`,
        { phoneNumber },
      );
      return result.records.length ? toSession(result.records[0].get('session')) : null;
    }),

  deleteOlderThan: (phoneNumber, before) =>
    write((tx) =>
      tx
        .run(
          `MATCH (s:AuthSession {phoneNumber: $phoneNumber})
           WHERE s.createdAt < $before
           DELETE s
           RETURN count(s) AS deleted`,
          { phoneNumber, before: fromDate(before) },
        )
        .then((r) => Number(r.records[0].get('deleted'))),
    ),

  create: ({ id, phoneNumber, authCode, createdAt }) =>
    write(async (tx) => {
      const result = await tx.run(
        `CREATE (s:AuthSession {
           id: $id, phoneNumber: $phoneNumber, authCode: $authCode,
           creatingNewUser: false, createdAt: $createdAt
         })
         RETURN ${SESSION_MAP} AS session`,
        { id, phoneNumber, authCode, createdAt: fromDate(createdAt ?? new Date()) },
      );
      return toSession(result.records[0].get('session'))!;
    }),

  findById: (id) => read((tx) => oneSession(tx, { id })),

  invalidateCode: (id) =>
    write((tx) => tx.run('MATCH (s:AuthSession {id: $id}) SET s.authCode = null', { id }).then(() => undefined)),

  startCreatingNewUser: (id) =>
    write((tx) =>
      tx.run('MATCH (s:AuthSession {id: $id}) SET s.creatingNewUser = true, s.authCode = null', { id }).then(() => undefined),
    ),

  consume: (id) =>
    write((tx) =>
      tx.run('MATCH (s:AuthSession {id: $id}) SET s.authCode = null, s.creatingNewUser = false', { id }).then(() => undefined),
    ),
};