#!/usr/bin/env node
// Step 5's helpers, on the person's real Neo4j (the docker-compose one):
//
//   node learn/lessons/step-05/check.mjs status            which schema items exist → writes status.json
//   node learn/lessons/step-05/check.mjs violate <name>    try to break one constraint (rolled back) → updates violations.json
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', '..', '..', 'backend', 'package.json'));
const neo4j = require('neo4j-driver');
const items = JSON.parse(fs.readFileSync(path.join(HERE, 'schema.json'), 'utf8'));
const readJson = (f) => (fs.existsSync(path.join(HERE, f)) ? JSON.parse(fs.readFileSync(path.join(HERE, f), 'utf8')) : {});
const writeJson = (f, v) => fs.writeFileSync(path.join(HERE, f), JSON.stringify(v, null, 2) + '\n');

const driver = neo4j.driver(process.env.NEO4J_URI ?? 'bolt://localhost:7687', neo4j.auth.basic('neo4j', process.env.NEO4J_PASSWORD ?? 'devpassword'));
const session = driver.session();
const [cmd, name] = process.argv.slice(2);
try {
  if (cmd === 'status') {
    const c = await session.run('SHOW CONSTRAINTS YIELD name RETURN collect(name) AS names');
    const i = await session.run('SHOW INDEXES YIELD name RETURN collect(name) AS names');
    const present = new Set([...c.records[0].get('names'), ...i.records[0].get('names')]);
    const status = Object.fromEntries(items.map((it) => [it.name, present.has(it.name)]));
    writeJson('status.json', status);
    console.log(JSON.stringify(status));
  } else if (cmd === 'violate') {
    const item = items.find((it) => it.name === name);
    if (!item || item.kind !== 'unique') throw new Error(`${name} is not a uniqueness constraint`);
    const props = item.properties.length === 1 ? { [item.properties[0]]: neo4j.int(424242) } : { dayOfWeek: neo4j.int(2), withPositions: true };
    const map = Object.keys(props).map((k) => `${k}: $${k}`).join(', ');
    const cypher = `CREATE (:${item.label} {${map}}), (:${item.label} {${map}})`;
    const tx = session.beginTransaction();
    let outcome;
    try {
      await tx.run(cypher, props);
      outcome = { rejected: false, message: 'Both nodes were created: nothing stopped the duplicate (is the constraint applied?).', cypher };
    } catch (e) {
      outcome = { rejected: true, message: String(e.message).split('\n')[0], cypher };
    } finally {
      await tx.rollback().catch(() => {});
    }
    const violations = readJson('violations.json');
    violations[name] = { ...outcome, at: new Date().toISOString() };
    writeJson('violations.json', violations);
    console.log(JSON.stringify(outcome));
  } else {
    console.error('usage: check.mjs status | violate <name>');
    process.exitCode = 2;
  }
} finally {
  await session.close();
  await driver.close();
}
