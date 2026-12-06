import neo4j, { type ManagedTransaction } from 'neo4j-driver';
import { getDriver, neo4jDatabase } from './driver';

/**
 * Run `work` in a read transaction and return its result.
 *
 * Both helpers use the driver's transaction functions (executeRead / executeWrite): the driver retries `work`
 * when the database reports a transient error (a deadlock, a leader switch in a cluster), for up to 30 seconds.
 * So `work` must be safe to run more than once: no side effects outside the transaction (no HTTP calls, no
 * Telegram messages), and it must not keep state between attempts.
 *
 * Each call opens a short session and closes it. A session is where causal consistency lives: within one
 * session, a read always sees the writes before it. Across sessions the driver passes "bookmarks" for that,
 * which only matters on a cluster.
 */
export async function read<T>(work: (tx: ManagedTransaction) => Promise<T>): Promise<T> {
  const session = getDriver().session({ database: neo4jDatabase(), defaultAccessMode: neo4j.session.READ });
  try {
    return await session.executeRead(work);
  } finally {
    await session.close();
  }
}

/** Run `work` in a write transaction: committed if it returns, rolled back if it throws. See read(). */
export async function write<T>(work: (tx: ManagedTransaction) => Promise<T>): Promise<T> {
  const session = getDriver().session({ database: neo4jDatabase(), defaultAccessMode: neo4j.session.WRITE });
  try {
    return await session.executeWrite(work);
  } finally {
    await session.close();
  }
}
