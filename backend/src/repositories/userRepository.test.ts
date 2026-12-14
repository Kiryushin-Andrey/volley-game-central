import { sql } from 'drizzle-orm';
import { db, pool } from '../db';
import { migrateTestDatabase } from '../db/migrateForTests';
import { closeDriver, getDriver, neo4jDatabase } from '../neo4j/driver';
import { ensureSchema } from '../neo4j/schema';
import { neo4jUserRepository } from './neo4j/neo4jUserRepository';
import { pgUserRepository } from './postgres/pgUserRepository';
import { userRepositoryContract } from './userRepository.contract';

// The same contract, once per storage (learn/PLAN.md, D1).

userRepositoryContract({
  name: 'postgres',
  repo: pgUserRepository,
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
    await db.execute(sql`delete from users where telegram_id like ${`${prefix}%`}`);
  },
  close: () => pool.end(),
});

userRepositoryContract({
  name: 'neo4j',
  repo: neo4jUserRepository,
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
      await session.run('MATCH (u:User) WHERE u.telegramId STARTS WITH $prefix DETACH DELETE u', { prefix });
    } finally {
      await session.close();
    }
  },
  close: closeDriver,
});
