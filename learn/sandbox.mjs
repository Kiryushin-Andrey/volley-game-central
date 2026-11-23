#!/usr/bin/env node
// Runs a Cypher query on throwaway sample data, in a transaction that is always rolled back,
// so the lessons can compare queries without changing the person's database.
//
//   node learn/sandbox.mjs <sample.cypher | -> '<query>' [--profile]   prints {columns, rows[, dbHits]} or {error}
//
// --profile runs the query under PROFILE and adds dbHits: the total work Neo4j's operators did (lookups,
// property reads, relationship expansions), a size-independent way to compare two queries.
//
// The sample file is a list of statements separated by ";" at the end of a line. "-" means no sample data.
// Uses the backend's neo4j-driver and the docker-compose credentials (override with NEO4J_URI/USER/PASSWORD).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(ROOT, '..', 'backend', 'package.json'));
const neo4j = require('neo4j-driver');

const args = process.argv.slice(2);
const profile = args.includes('--profile');
const [sampleFile, query] = args.filter((a) => a !== '--profile');
if (!sampleFile || !query) {
  console.error("usage: sandbox.mjs <sample.cypher | -> '<query>'");
  process.exit(2);
}
const statements = sampleFile === '-'
  ? []
  : fs.readFileSync(sampleFile, 'utf8')
    .split(/;\s*$/m)
    .map((s) => s.replace(/^\s*\/\/.*$/gm, '').trim())
    .filter(Boolean);

/** Plain JSON for what the driver returns: Integers as numbers, nodes as {labels, properties}, temporals as strings. */
function plain(v) {
  if (v === null || v === undefined) return null;
  if (neo4j.isInt(v)) return v.toNumber();
  if (Array.isArray(v)) return v.map(plain);
  if (neo4j.isDate(v) || neo4j.isDateTime(v) || neo4j.isLocalDateTime(v) || neo4j.isTime(v) || neo4j.isLocalTime(v) || neo4j.isDuration(v)) return v.toString();
  if (v.labels && v.properties) return { labels: v.labels, properties: plain(v.properties) };
  if (v.type && v.properties && v.start !== undefined) return { type: v.type, properties: plain(v.properties) };
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

const driver = neo4j.driver(
  process.env.NEO4J_URI ?? 'bolt://localhost:7687',
  neo4j.auth.basic(process.env.NEO4J_USER ?? 'neo4j', process.env.NEO4J_PASSWORD ?? 'devpassword'),
);
const session = driver.session();
const tx = session.beginTransaction();
let out;
try {
  for (const s of statements) await tx.run(s);
  const result = await tx.run(profile ? `PROFILE ${query}` : query);
  out = { columns: result.records[0]?.keys ?? [], rows: result.records.map((r) => plain(r.toObject())) };
  if (profile) {
    const sum = (op) => (op ? Number(op.dbHits ?? 0) + (op.children ?? []).reduce((t, c) => t + sum(c), 0) : 0);
    out.dbHits = sum(result.summary.profile);
  }
} catch (e) {
  out = { error: String(e.message ?? e).split('\n')[0] };
} finally {
  await tx.rollback().catch(() => {});
  await session.close();
  await driver.close();
}
console.log(JSON.stringify(out));
