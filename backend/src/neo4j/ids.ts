import type { ManagedTransaction } from 'neo4j-driver';
import { int, toNumber } from './mappers';

/**
 * Integer ids for new nodes. Neo4j has no serial columns, and its own elementId() is not a stable public id (it can
 * be reused after a node is deleted), so the app keeps the numeric ids the API and the frontend already use.
 *
 * Each sequence is one node, (:Sequence {name, value}). nextId() increments it in a single statement inside the
 * caller's write transaction:
 *
 *   MERGE (s:Sequence {name: $name}) SET s.value = coalesce(s.value, 0) + 1 RETURN s.value
 *
 * - SET takes the node's write lock until the transaction ends, so concurrent writers take turns and each one reads
 *   the value the previous one committed. Reading first and writing value + 1 in a second statement does not
 *   hold a lock in between, and two writers get the same id (the course's race lab shows it).
 * - MERGE is only safe against two writers creating the same Sequence node at once because of the uniqueness
 *   constraint sequence_name (schema.ts): the constraint's index lock serialises them.
 * - Being part of the caller's transaction, the id is used only if that transaction commits: a rollback undoes the
 *   increment too, so ids have no gaps (unlike Postgres sequences). The price: everyone creating, say, a User waits
 *   for the previous creator's transaction to end. At this app's write rate that is invisible.
 */
export async function nextId(tx: ManagedTransaction, sequence: string): Promise<number> {
  const result = await tx.run(
    'MERGE (s:Sequence {name: $name}) SET s.value = coalesce(s.value, 0) + 1 RETURN s.value AS value',
    { name: sequence },
  );
  return toNumber(result.records[0].get('value'))!;
}

/**
 * Makes sure the next id handed out is above `atLeast` (the data migration, step 14, seeds each sequence with the
 * highest id copied from Postgres). Never moves a sequence backwards.
 */
export async function ensureSequenceAtLeast(tx: ManagedTransaction, sequence: string, atLeast: number): Promise<number> {
  const result = await tx.run(
    `MERGE (s:Sequence {name: $name})
     SET s.value = CASE WHEN coalesce(s.value, 0) < $atLeast THEN $atLeast ELSE s.value END
     RETURN s.value AS value`,
    { name: sequence, atLeast: int(atLeast) },
  );
  return toNumber(result.records[0].get('value'))!;
}
