/**
 * The one place that picks a storage implementation (learn/PLAN.md, D1: one STORAGE switch for the whole backend).
 * Everything else imports repositories from here.
 */
import { pgUserRepository } from './postgres/pgUserRepository';
import type { UserRepository } from './userRepository';

export type Storage = 'postgres' | 'neo4j';

export const storage: Storage = (process.env.STORAGE ?? 'postgres') as Storage;

if (storage !== 'postgres') {
  throw new Error(
    `STORAGE=${process.env.STORAGE}: only "postgres" is implemented so far. ` +
      'The Neo4j repositories arrive one by one (learn/PLAN.md, from step 7).',
  );
}

export const userRepository: UserRepository = pgUserRepository;

export type { User, UserRepository, UserSearchResult, PlayerLevelUser, TelegramProfileFields } from './userRepository';
