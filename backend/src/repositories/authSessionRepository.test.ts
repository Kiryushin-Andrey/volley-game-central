import { sql } from 'drizzle-orm';
import { db, pool } from '../db';
import { migrateTestDatabase } from '../db/migrateForTests';
import { closeDriver, getDriver, neo4jDatabase } from '../neo4j/driver';
import { ensureSchema } from '../neo4j/schema';
import { authSessionRepositoryContract } from './authSessionRepository.contract';
import { neo4jAuthSessionRepository } from './neo4j/neo4jAuthSessionRepository';
import { pgAuthSessionRepository } from './postgres/pgAuthSessionRepository';

// The same contract, once per storage (learn/PLAN.md, D1).

authSessionRepositoryContract({
  name: 'postgres',
  repo: pgAuthSessionRepository,
  async available() {
    try {
      await db.execute(sql`select 1`);
      return true;
    } catch {
      return false;
    }
  },
  setup: migrateTestDatabase,
  async cleanup(prefix) {
    await db.execute(sql`delete from auth_sessions where phone_number like ${`${prefix}%`}`);
  },
  close: () => pool.end(),
});

authSessionRepositoryContract({
  name: 'neo4j',
  repo: neo4jAuthSessionRepository,
  async available() {
    try {
      await getDriver().verifyConnectivity();
      return true;
    } catch {
      return false;
    }
  },
  setup: ensureSchema,
  async cleanup(prefix) {
    const session = getDriver().session({ database: neo4jDatabase() });
    try {
      await session.run('MATCH (s:AuthSession) WHERE s.phoneNumber STARTS WITH $prefix DELETE s', { prefix });
    } finally {
      await session.close();
    }
  },
  close: closeDriver,
});