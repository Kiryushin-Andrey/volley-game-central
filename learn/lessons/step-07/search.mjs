#!/usr/bin/env node
// Step 7's search box: the same search on both databases, over the same sample users, each in a transaction that is
// rolled back. Postgres runs pgUserRepository's query (ILIKE '%q%', with %, _ and the backslash escaped since step 7); Neo4j runs neo4jUserRepository's (the full-text
// index for candidates, then an exact CONTAINS). The query text here is copied from the repositories.
//
//   node learn/lessons/step-07/search.mjs '<text>'     prints {q, lucene, postgres: [...], neo4j: [...], neo4jMs, postgresMs}
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.join(HERE, '..', '..', '..', 'backend');
const require = createRequire(path.join(BACKEND, 'package.json'));
const neo4j = require('neo4j-driver');
const { Client } = require('pg');
const env = Object.fromEntries(
  fs.readFileSync(path.join(BACKEND, '.env'), 'utf8').split('\n')
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]),
);

const SAMPLE = [
  ['Anna Smit', 'anna_s'], ['Johanna de Vries', 'jo_dv'], ['Bram Jansen', 'BramV'], ['Chen Li', 'chenli'],
  ['Dana Kowalski', 'dana+test'], ['Erik Bakker', null], ['Fatima El Amrani', 'fatima.e'], ['Hannah Visser', 'hannahv'],
];

/** Copied from neo4jUserRepository.fullTextQuery. */
function fullTextQuery(text) {
  const pieces = text.toLowerCase().match(/[\p{L}\p{N}_]+/gu);
  return pieces ? pieces.map((p) => `*${p}*`).join(' AND ') : null;
}

const q = process.argv[2] ?? '';

async function onPostgres() {
  const client = new Client({ host: env.POSTGRES_HOST, port: Number(env.POSTGRES_PORT), user: env.POSTGRES_USER, password: env.POSTGRES_PASSWORD, database: env.POSTGRES_DB });
  await client.connect();
  try {
    await client.query('BEGIN');
    for (const [name, username] of SAMPLE) {
      await client.query('INSERT INTO users (display_name, telegram_username, telegram_id) VALUES ($1, $2, $3)', [name, username, `sample-${name}`]);
    }
    const started = Date.now();
    const r = await client.query(
      "SELECT display_name, telegram_username FROM users WHERE telegram_id LIKE 'sample-%' AND (display_name ILIKE $1 OR telegram_username ILIKE $1) ORDER BY display_name",
      [`%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`], // escaped as in pgUserRepository since step 7
    );
    return { rows: r.rows.map((x) => x.display_name), ms: Date.now() - started };
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end();
  }
}

async function onNeo4j() {
  const driver = neo4j.driver(env.NEO4J_URI ?? 'bolt://localhost:7687', neo4j.auth.basic(env.NEO4J_USER ?? 'neo4j', env.NEO4J_PASSWORD ?? 'devpassword'));
  const session = driver.session();
  const tx = session.beginTransaction();
  try {
    await tx.run('UNWIND $users AS u CREATE (:User {displayName: u[0], telegramUsername: u[1], telegramId: "sample-" + u[0]})', { users: SAMPLE });
    const lucene = fullTextQuery(q);
    const candidates = lucene ? "CALL db.index.fulltext.queryNodes('user_search', $lucene) YIELD node AS u" : 'MATCH (u:User)';
    const started = Date.now();
    const r = await tx.run(
      `${candidates} WITH u WHERE u.telegramId STARTS WITH 'sample-'
         AND (toLower(u.displayName) CONTAINS $q OR toLower(coalesce(u.telegramUsername, '')) CONTAINS $q)
       RETURN u.displayName AS name ORDER BY name`,
      { q: q.toLowerCase(), lucene },
    );
    return { rows: r.records.map((x) => x.get('name')), ms: Date.now() - started, lucene };
  } finally {
    await tx.rollback().catch(() => {});
    await session.close();
    await driver.close();
  }
}

const [pg, n4] = await Promise.all([onPostgres(), onNeo4j()]);
console.log(JSON.stringify({ q, lucene: n4.lucene, postgres: pg.rows, neo4j: n4.rows, postgresMs: pg.ms, neo4jMs: n4.ms, same: JSON.stringify(pg.rows) === JSON.stringify(n4.rows) }));
