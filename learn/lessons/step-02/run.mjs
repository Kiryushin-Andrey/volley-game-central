#!/usr/bin/env node
// Runs step 2's Compare queries on both shapes (sandbox: always rolled back) and records the results.
//
//   node learn/lessons/step-02/run.mjs [<id> [--a '<cypher for shape A>'] [--b '<cypher for shape B>']]
//
// With an id and --a/--b, that query's Cypher is replaced first (the person's edited text from a click).
// Without an id, every query is run. Writes results.json, which the lesson reads.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SANDBOX = path.join(HERE, '..', '..', 'sandbox.mjs');
const queriesFile = path.join(HERE, 'queries.json');
const resultsFile = path.join(HERE, 'results.json');
const queries = JSON.parse(fs.readFileSync(queriesFile, 'utf8'));
const results = fs.existsSync(resultsFile) ? JSON.parse(fs.readFileSync(resultsFile, 'utf8')) : {};

const args = process.argv.slice(2);
const id = args[0] && !args[0].startsWith('--') ? args[0] : null;
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
if (id) {
  const q = queries.find((x) => x.id === id);
  if (!q) { console.error(`no query ${id}`); process.exit(1); }
  if (opt('--a') !== undefined) q.cypherA = opt('--a');
  if (opt('--b') !== undefined) q.cypherB = opt('--b');
  fs.writeFileSync(queriesFile, JSON.stringify(queries, null, 2) + '\n');
}

const show = (v) => (Array.isArray(v) ? `[${v.map(show).join(', ')}]` : v && typeof v === 'object' ? JSON.stringify(v) : String(v));
/** One line of text for a Text component (which has no line breaks): the columns, then each row. */
function summarize(out) {
  if (out.error) return { text: `Error: ${out.error}`, hits: null, ok: false };
  if (!out.rows.length) return { text: 'No rows.', hits: out.dbHits ?? null, ok: true };
  const rows = out.rows.map((r) => out.columns.map((c) => show(r[c])).join(', ')).join('   ·   ');
  return { text: `${out.columns.join(', ')} →   ${rows}`, hits: out.dbHits ?? null, ok: true };
}
const run = (shape, cypher) => {
  const r = spawnSync('node', [SANDBOX, path.join(HERE, `shape-${shape}.cypher`), cypher, '--profile'], { encoding: 'utf8' });
  try { return summarize(JSON.parse(r.stdout)); } catch { return { text: `Error: ${(r.stderr || r.stdout).trim().split('\n')[0]}`, hits: null, ok: false }; }
};

for (const q of queries.filter((x) => !id || x.id === id)) {
  results[q.id] = { a: run('a', q.cypherA), b: run('b', q.cypherB), at: new Date().toISOString() };
  console.log(q.id, 'A:', results[q.id].a.hits, 'hits ·', results[q.id].a.text.slice(0, 80));
  console.log(q.id, 'B:', results[q.id].b.hits, 'hits ·', results[q.id].b.text.slice(0, 80));
}
fs.writeFileSync(resultsFile, JSON.stringify(results, null, 2) + '\n');
