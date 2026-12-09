import { after, describe, it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import neo4j from 'neo4j-driver';
import { closeDriver, getDriver, neo4jDatabase } from './driver';
import { describeSchema, ensureSchema, SCHEMA, schemaStatement } from './schema';

// These tests need a Neo4j (docker compose up -d neo4j). Where there is none, as in CI today, they skip.
// They change the schema (which the app owns anyway) but never leave data: every write is rolled back.
let available: boolean | undefined;
async function needsNeo4j(t: TestContext): Promise<boolean> {
  if (available === undefined) {
    try {
      await getDriver().verifyConnectivity();
      available = true;
    } catch {
      available = false;
    }
  }
  if (!available) t.skip('no Neo4j reachable (NEO4J_URI); start it with docker compose up -d neo4j');
  return available;
}

/** Runs `cypher` in a transaction that is always rolled back; returns the error message, or null if it succeeded. */
async function tryWrite(cypher: string, params: Record<string, unknown> = {}): Promise<string | null> {
  const session = getDriver().session({ database: neo4jDatabase() });
  const tx = session.beginTransaction();
  try {
    await tx.run(cypher, params);
    return null;
  } catch (e) {
    return (e as Error).message;
  } finally {
    await tx.rollback().catch(() => {});
    await session.close();
  }
}

describe('neo4j schema', () => {
  after(closeDriver);

  it('builds one idempotent statement per item', () => {
    for (const item of SCHEMA) assert.match(schemaStatement(item), /IF NOT EXISTS/);
    assert.equal(
      schemaStatement(SCHEMA.find((i) => i.name === 'admin_slot_day_format')!),
      'CREATE CONSTRAINT admin_slot_day_format IF NOT EXISTS FOR (n:AdminSlot) REQUIRE (n.dayOfWeek, n.withPositions) IS UNIQUE',
    );
  });

  it('applies everything, and running it again changes nothing', async (t) => {
    if (!(await needsNeo4j(t))) return;
    await ensureSchema();
    await ensureSchema();
    const described = await describeSchema();
    assert.deepEqual(described.filter((i) => !i.applied).map((i) => i.name), []);
  });

  it('rejects a second node with the same unique id, for every single-property constraint', async (t) => {
    if (!(await needsNeo4j(t))) return;
    await ensureSchema();
    for (const item of SCHEMA.filter((i) => i.kind === 'unique' && i.properties.length === 1)) {
      const [prop] = item.properties;
      const error = await tryWrite(`CREATE (:${item.label} {${prop}: $v}), (:${item.label} {${prop}: $v})`, { v: neo4j.int(424242) });
      assert.ok(error && /already exists/.test(error), `${item.name} let a duplicate through`);
    }
  });

  it('checks the admin slot pair, not each property alone', async (t) => {
    if (!(await needsNeo4j(t))) return;
    await ensureSchema();
    const same = await tryWrite('CREATE (:AdminSlot {dayOfWeek: 2, withPositions: true}), (:AdminSlot {dayOfWeek: 2, withPositions: true})');
    assert.ok(same && /already exists/.test(same));
    const differentFormat = await tryWrite('CREATE (:AdminSlot {dayOfWeek: 2, withPositions: true}), (:AdminSlot {dayOfWeek: 2, withPositions: false})');
    assert.equal(differentFormat, null);
  });

  it('finds users by part of a name or username, ignoring case, through the full-text index', async (t) => {
    if (!(await needsNeo4j(t))) return;
    await ensureSchema();
    // Full-text indexes are updated when a transaction commits, so this test commits two users and removes them again.
    const session = getDriver().session({ database: neo4jDatabase() });
    try {
      await session.run("CREATE (:User {displayName: 'Schema Test Johanna', telegramUsername: 'schema_test_jo'}), (:User {displayName: 'Schema Test Bram', telegramUsername: 'SCHEMA_TEST_BRAMV'})");
      await session.run("CALL db.awaitIndexes()");
      const hits = async (q: string) =>
        (await session.run("CALL db.index.fulltext.queryNodes('user_search', $q) YIELD node WHERE node.displayName STARTS WITH 'Schema Test' RETURN node.displayName AS name ORDER BY name", { q }))
          .records.map((r) => r.get('name'));
      assert.deepEqual(await hits('*HANN*'), ['Schema Test Johanna']);
      assert.deepEqual(await hits('*bramv*'), ['Schema Test Bram']);
    } finally {
      await session.run("MATCH (u:User) WHERE u.displayName STARTS WITH 'Schema Test' DETACH DELETE u");
      await session.close();
    }
  });

  it('does not check nodes that lack the property (users without a telegramId)', async (t) => {
    if (!(await needsNeo4j(t))) return;
    await ensureSchema();
    assert.equal(await tryWrite("CREATE (:User {displayName: 'By phone 1'}), (:User {displayName: 'By phone 2'})"), null);
  });
});
