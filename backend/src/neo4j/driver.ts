import neo4j, { type Driver } from 'neo4j-driver';

/**
 * One driver per process. A driver is a connection pool plus routing; it is expensive to create and meant to live
 * as long as the process. Sessions are cheap and short-lived (see tx.ts). Created on first use, so a backend running
 * with STORAGE=postgres never connects to Neo4j.
 */
let driver: Driver | null = null;

export function getDriver(): Driver {
  if (!driver) {
    driver = neo4j.driver(
      process.env.NEO4J_URI ?? 'bolt://localhost:7687',
      neo4j.auth.basic(process.env.NEO4J_USER ?? 'neo4j', process.env.NEO4J_PASSWORD ?? 'devpassword'),
    );
  }
  return driver;
}

/** The database sessions use. Community edition has one user database, "neo4j". */
export function neo4jDatabase(): string {
  return process.env.NEO4J_DATABASE ?? 'neo4j';
}

/** Closes the pool (waits for sessions in use). Called on shutdown; safe to call when no driver was created. */
export async function closeDriver(): Promise<void> {
  if (!driver) return;
  const closing = driver;
  driver = null;
  await closing.close();
}
