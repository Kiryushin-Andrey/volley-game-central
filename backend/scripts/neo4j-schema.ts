import 'dotenv/config';
import { closeDriver } from '../src/neo4j/driver';
import { describeSchema, ensureSchema } from '../src/neo4j/schema';

// Apply the Neo4j schema (constraints and indexes) and list what the database now has. Safe to run any time.
async function main() {
  await ensureSchema();
  for (const item of await describeSchema()) {
    console.log(`${item.applied ? '✓' : '✗'} ${item.name.padEnd(28)} ${item.kind.padEnd(11)} :${item.label}(${item.properties.join(', ')})`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDriver());
