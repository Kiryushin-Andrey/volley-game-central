/**
 * The one place that picks a storage implementation (learn/PLAN.md, D1: one STORAGE switch for the whole backend).
 * Everything else imports repositories from here.
 */
import { pgAuthSessionRepository } from './postgres/pgAuthSessionRepository';
import { pgUserRepository } from './postgres/pgUserRepository';
import type { AuthSessionRepository } from './authSessionRepository';
import type { UserRepository } from './userRepository';

export type Storage = 'postgres' | 'neo4j';

export const storage: Storage = (process.env.STORAGE ?? 'postgres') as Storage;

if (storage !== 'postgres') {
  throw new Error(
    `STORAGE=${process.env.STORAGE}: only "postgres" runs the whole backend so far. ` +
      'Users exist on Neo4j (neo4j/neo4jUserRepository.ts, proven by the same contract tests), but the other areas ' +
      'still join users in SQL, so the backend switches as a whole once every repository exists (learn/PLAN.md, D1, step 13).',
  );
}

export const userRepository: UserRepository = pgUserRepository;
export const authSessionRepository: AuthSessionRepository = pgAuthSessionRepository;

export type { User, UserRepository, UserSearchResult, PlayerLevelUser, TelegramProfileFields } from './userRepository';
export type { AuthSession, AuthSessionRepository } from './authSessionRepository';
