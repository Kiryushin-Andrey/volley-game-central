import { after, describe, it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { closeDriver, getDriver, neo4jDatabase } from './driver';
import { ensureSequenceAtLeast, nextId } from './ids';
import { ensureSchema } from './schema';
import { write } from './tx';

// Need a Neo4j (docker compose up -d neo4j); they skip where there is none, as in CI today.
// Each test uses its own sequence name and deletes it afterwards.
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

const uniqueName = (what: string) => `test-${what}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
async function dropSequence(name: string) {
  const session = getDriver().session({ database: neo4jDatabase() });
  try {
    await session.run('MATCH (s:Sequence {name: $name}) DELETE s', { name });
  } finally {
    await session.close();
  }
}

describe('neo4j ids', () => {
  after(closeDriver);

  it('starts at 1 and counts up', async (t) => {
    if (!(await needsNeo4j(t))) return;
    const name = uniqueName('count');
    try {
      assert.deepEqual([await write((tx) => nextId(tx, name)), await write((tx) => nextId(tx, name)), await write((tx) => nextId(tx, name))], [1, 2, 3]);
    } finally {
      await dropSequence(name);
    }
  });

  it('gives 50 concurrent writers 50 different ids, with no gaps', async (t) => {
    if (!(await needsNeo4j(t))) return;
    await ensureSchema(); // sequence_name keeps the first MERGE from creating two Sequence nodes
    const name = uniqueName('race');
    try {
      const ids = await Promise.all(Array.from({ length: 50 }, () => write((tx) => nextId(tx, name))));
      assert.deepEqual([...ids].sort((a, b) => a - b), Array.from({ length: 50 }, (_, i) => i + 1));
    } finally {
      await dropSequence(name);
    }
  });

  it('does not use up an id when the transaction rolls back', async (t) => {
    if (!(await needsNeo4j(t))) return;
    const name = uniqueName('rollback');
    try {
      assert.equal(await write((tx) => nextId(tx, name)), 1);
      await assert.rejects(write(async (tx) => {
        await nextId(tx, name);
        throw new Error('the work after taking the id failed');
      }));
      assert.equal(await write((tx) => nextId(tx, name)), 2);
    } finally {
      await dropSequence(name);
    }
  });

  it('ensureSequenceAtLeast moves a sequence forward, never back', async (t) => {
    if (!(await needsNeo4j(t))) return;
    const name = uniqueName('seed');
    try {
      assert.equal(await write((tx) => ensureSequenceAtLeast(tx, name, 120)), 120);
      assert.equal(await write((tx) => nextId(tx, name)), 121);
      assert.equal(await write((tx) => ensureSequenceAtLeast(tx, name, 5)), 121);
    } finally {
      await dropSequence(name);
    }
  });
});
