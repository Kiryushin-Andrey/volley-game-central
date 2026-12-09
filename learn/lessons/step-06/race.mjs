#!/usr/bin/env node
// Step 6's race lab: N writers ask for the next id at the same moment, each in its own write transaction.
//
//   node learn/lessons/step-06/race.mjs <writers> <safe|naive>
//
// safe:  one statement, MERGE … SET s.value = coalesce(s.value, 0) + 1 RETURN s.value
//        (the SET takes the node's write lock, so writers take turns and each sees the previous one's value)
// naive: read the value in one statement, write value + 1 in the next (no lock is held between them, so two
//        writers can read the same value: a lost update, and two nodes get the same id)
// Uses a throwaway Sequence node, deleted afterwards. Prints {mode, writers, ids, distinct, duplicates, ms}.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', '..', '..', 'backend', 'package.json'));
const neo4j = require('neo4j-driver');

const writers = Math.max(1, Math.min(200, Number(process.argv[2] ?? 50)));
const mode = process.argv[3] === 'naive' ? 'naive' : 'safe';
const name = `race-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const SAFE = 'MERGE (s:Sequence {name: $name}) SET s.value = coalesce(s.value, 0) + 1 RETURN s.value AS value';
const READ = 'MATCH (s:Sequence {name: $name}) RETURN s.value AS value';
const WRITE = 'MATCH (s:Sequence {name: $name}) SET s.value = $value RETURN s.value AS value';

const driver = neo4j.driver(process.env.NEO4J_URI ?? 'bolt://localhost:7687', neo4j.auth.basic('neo4j', process.env.NEO4J_PASSWORD ?? 'devpassword'), {
  maxConnectionPoolSize: 250,
});
try {
  const setup = driver.session();
  await setup.run('CREATE (:Sequence {name: $name, value: 0})', { name });
  await setup.close();

  const one = async () => {
    const session = driver.session();
    try {
      return await session.executeWrite(async (tx) => {
        if (mode === 'safe') return (await tx.run(SAFE, { name })).records[0].get('value').toNumber();
        const seen = (await tx.run(READ, { name })).records[0].get('value').toNumber();
        await new Promise((r) => setTimeout(r, 5)); // the gap between read and write, where the race happens
        return (await tx.run(WRITE, { name, value: neo4j.int(seen + 1) })).records[0].get('value').toNumber();
      });
    } finally {
      await session.close();
    }
  };

  const started = Date.now();
  const ids = await Promise.all(Array.from({ length: writers }, one));
  const ms = Date.now() - started;
  const distinct = new Set(ids).size;
  console.log(JSON.stringify({ mode, writers, ids: ids.sort((a, b) => a - b), distinct, duplicates: writers - distinct, ms }));
} finally {
  const cleanup = driver.session();
  await cleanup.run('MATCH (s:Sequence {name: $name}) DELETE s', { name }).catch(() => {});
  await cleanup.close();
  await driver.close();
}
