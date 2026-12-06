// Step 4's type playground: write a value to Neo4j two ways, raw and through backend/src/neo4j/mappers.ts, and show
// what Neo4j stored (valueType) and what came back. Runs in a transaction that is always rolled back.
//
//   npx tsx learn/lessons/step-04/roundtrip.ts [<kind> <value>]     (no arguments: the lesson's default cases)
//   kinds: number, int, bigint, float, date, string, boolean, null
// Prints a JSON list of rows.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const require = createRequire(path.join(ROOT, 'backend', 'package.json'));
const neo4j = require('neo4j-driver');
const mappersPath = path.join(ROOT, 'backend', 'src', 'neo4j', 'mappers.ts');
const mappers = fs.existsSync(mappersPath) ? require(mappersPath) : null;

type Case = { kind: string; input: string };
const defaults: Case[] = [
  { kind: 'number', input: '7' },
  { kind: 'int', input: '7' },
  { kind: 'bigint', input: '9007199254740993' },
  { kind: 'float', input: '1.5' },
  { kind: 'date', input: '2026-11-20T19:30:00.123Z' },
  { kind: 'null', input: '' },
];
const args = process.argv.slice(2);
const cases: Case[] = args.length ? [{ kind: args[0], input: args[1] ?? '' }] : defaults;

/** The value as the code would have it, and as it is sent raw (no mapper). */
function rawParam(c: Case): unknown {
  switch (c.kind) {
    case 'number': return Number(c.input);
    case 'int': return neo4j.int(Number(c.input));
    case 'bigint': return neo4j.int(c.input);
    case 'float': return Number(c.input);
    case 'date': return neo4j.types.DateTime.fromStandardDate(new Date(c.input));
    case 'string': return c.input;
    case 'boolean': return c.input === 'true';
    case 'null': return null;
    default: throw new Error(`unknown kind ${c.kind}`);
  }
}
/** The value sent through the mappers, the way repositories will send it. */
function mappedParam(c: Case): unknown {
  switch (c.kind) {
    case 'number': case 'int': return mappers.int(Number(c.input));
    case 'bigint': return mappers.int(Number(c.input));
    case 'float': return Number(c.input);
    case 'date': return mappers.fromDate(new Date(c.input));
    default: return rawParam(c);
  }
}
const show = (v: unknown): string => {
  if (v === null || v === undefined) return 'null';
  if (v instanceof Date) return `Date ${v.toISOString()}`;
  if (typeof v === 'object') return `${(v as object).constructor.name} ${String(v)}`;
  return `${typeof v} ${String(v)}`;
};

async function main() {
  const driver = neo4j.driver(process.env.NEO4J_URI ?? 'bolt://localhost:7687', neo4j.auth.basic('neo4j', process.env.NEO4J_PASSWORD ?? 'devpassword'));
  const session = driver.session();
  const tx = session.beginTransaction();
  const rows = [];
  try {
    for (const c of cases) {
      const row: Record<string, string> = { kind: c.kind, input: c.input || '(none)' };
      try {
        const r = await tx.run('CREATE (n:Roundtrip {v: $v}) RETURN valueType(n.v) AS type, n.v AS back', { v: rawParam(c) });
        row.rawType = r.records[0].get('type');
        row.rawBack = show(r.records[0].get('back'));
      } catch (e) { row.rawType = 'error'; row.rawBack = String((e as Error).message); }
      if (!mappers) {
        row.mappedType = 'not applied yet';
        row.mappedBack = 'Apply the step 4 change to see this';
      } else {
        try {
          const r = await tx.run('CREATE (n:Roundtrip {v: $v}) RETURN valueType(n.v) AS type, n.v AS back', { v: mappedParam(c) });
          row.mappedType = r.records[0].get('type');
          row.mappedBack = show(mappers.toPlain(r.records[0].get('back')));
        } catch (e) { row.mappedType = 'refused'; row.mappedBack = String((e as Error).message); }
      }
      rows.push(row);
    }
  } finally {
    await tx.rollback().catch(() => {});
    await session.close();
    await driver.close();
  }
  console.log(JSON.stringify(rows));
}
main().catch((e) => { console.error(e); process.exit(1); });
