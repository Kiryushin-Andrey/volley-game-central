#!/usr/bin/env node
// Step 8's purge form: the same deletion on both databases, over the same sample sessions, each in a transaction
// that is rolled back. The repository's deleteOlderThan is per phone with an absolute cutoff; this form is the
// age-based deletion of the lesson (datetime() - duration), over every sample session, optionally only those
// whose code is already used (Neo4j: the authCode property is absent; Postgres: auth_code is null).
//
//   node learn/lessons/step-08/purge.mjs '<iso cutoff>' '<true|false>'
// prints {before, onlyUnused, postgres: {deleted: [...]}, neo4j: {deleted: [...]}, same}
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

// [label, minutes ago, code]: a null code means the code was used (erased).
const SAMPLE = [
  ['fresh-2min', 2, '123456'],
  ['eight-min', 8, '654321'],
  ['twelve-min-used', 12, null],
  ['thirty-min', 30, '111111'],
  ['two-hour-used', 120, null],
  ['two-hour-fresh-code', 121, '222222'],
];

const before = process.argv[2];
const onlyUnused = process.argv[3] === 'true';
if (!before || Number.isNaN(Date.parse(before))) {
  console.error('usage: purge.mjs <iso cutoff> <true|false>');
  process.exit(2);
}

/** A JS Date as a UTC DateTime, like neo4j/mappers.ts fromDate (the server's local offset would shift the cutoff). */
function utcDateTime(d) {
  return new neo4j.DateTime(
    d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(),
    d.getUTCMilliseconds() * 1_000_000, 0,
  );
}

async function onPostgres() {
  const client = new Client({ host: env.POSTGRES_HOST, port: Number(env.POSTGRES_PORT), user: env.POSTGRES_USER, password: env.POSTGRES_PASSWORD, database: env.POSTGRES_DB });
  await client.connect();
  try {
    await client.query('BEGIN');
    for (const [label, minutesAgo, code] of SAMPLE) {
      await client.query(
        'INSERT INTO auth_sessions (id, phone_number, auth_code, creating_new_user, created_at) VALUES (gen_random_uuid(), $1, $2, false, $3)',
        [`sample-${label}`, code, new Date(Date.now() - minutesAgo * 60_000)],
      );
    }
    const r = await client.query(
      'DELETE FROM auth_sessions WHERE phone_number LIKE $3 AND created_at < $1 AND ($2 OR auth_code IS NULL) RETURNING phone_number',
      // The cutoff as a Date, not the ISO string: node-postgres renders Dates in the local timezone, and the
      // timestamp column is naive, so string and Date would disagree by the UTC offset (this script found that).
      [new Date(before), !onlyUnused, 'sample-%'],
    );
    return r.rows.map((x) => x.phone_number.replace('sample-', ''));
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
    await tx.run(
      'UNWIND $rows AS row CREATE (:AuthSession {phoneNumber: "sample-" + row[0], authCode: row[2], creatingNewUser: false, createdAt: datetime() - duration({minutes: row[1]})})',
      { rows: SAMPLE },
    );
    const r = await tx.run(
      `MATCH (s:AuthSession)
       WHERE s.phoneNumber STARTS WITH 'sample-'
         AND s.createdAt < $before
         AND ($onlyUnused = false OR s.authCode IS NULL)
       WITH s.phoneNumber AS phone, s
       DELETE s
       RETURN collect(phone) AS phones`,
      { before: utcDateTime(new Date(before)), onlyUnused },
    );
    return r.records[0].get('phones').map((p) => p.replace('sample-', ''));
  } finally {
    await tx.rollback().catch(() => {});
    await session.close();
    await driver.close();
  }
}

const [pg, n4] = await Promise.all([onPostgres(), onNeo4j()]);
const sorted = (xs) => [...xs].sort();
console.log(JSON.stringify({ before, onlyUnused, postgres: { deleted: sorted(pg) }, neo4j: { deleted: sorted(n4) }, same: JSON.stringify(sorted(pg)) === JSON.stringify(sorted(n4)) }));