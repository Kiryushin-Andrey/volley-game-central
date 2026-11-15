import neo4j from 'neo4j-driver';

const driver = neo4j.driver(
  process.env.NEO4J_URI ?? 'bolt://localhost:7687',
  neo4j.auth.basic(process.env.NEO4J_USER ?? 'neo4j', process.env.NEO4J_PASSWORD ?? 'devpassword'),
);

async function main() {
  await driver.verifyConnectivity();
  const { records, summary } = await driver.executeQuery(
    'CREATE (u:User {displayName: $name}) RETURN u.displayName AS name',
    { name: 'Anna' },
    { database: 'neo4j' },
  );
  console.log(records[0].get('name'), '- nodes created:', summary.counters.updates().nodesCreated);
}

main().finally(() => driver.close());
