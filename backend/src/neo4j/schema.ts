import { getDriver, neo4jDatabase } from './driver';

/**
 * The graph's schema: constraints and indexes, applied idempotently instead of by numbered migrations.
 * Neo4j has no tables to create; nodes and relationships appear when written. What a schema adds is
 * rules (uniqueness) and indexes. Every statement says IF NOT EXISTS, so ensureSchema() can run on every
 * startup and before every test run: the first time creates, every later time does nothing.
 *
 * Community edition (what we run) supports uniqueness constraints, single and composite, and range, text and
 * full-text indexes. Node keys, property existence (NOT NULL) and property type constraints are Enterprise-only, so
 * "required" and "is an integer" stay the repositories' job (with the mappers from step 4).
 */
export type SchemaItem = {
  name: string;
  kind: 'unique' | 'range index' | 'fulltext index';
  label: string;
  properties: string[];
  /** Why it exists, in the app's terms. */
  why: string;
};

export const SCHEMA: SchemaItem[] = [
  { name: 'user_id', kind: 'unique', label: 'User', properties: ['id'], why: 'The app\'s integer id for a user (generated in step 6). Uniqueness also gives every lookup by id an index.' },
  { name: 'user_telegram_id', kind: 'unique', label: 'User', properties: ['telegramId'], why: 'One account per Telegram user. Users who signed up by phone have no telegramId, and nodes without the property are not checked.' },
  { name: 'game_id', kind: 'unique', label: 'Game', properties: ['id'], why: 'Questions start from a game (ADR 2), so finding it by id must be an index lookup.' },
  { name: 'registration_id', kind: 'unique', label: 'Registration', properties: ['id'], why: 'Payment requests and spot offers refer to a registration; its id must not repeat.' },
  { name: 'payment_request_id', kind: 'unique', label: 'PaymentRequest', properties: ['id'], why: 'The app\'s integer id for a payment request.' },
  { name: 'spot_offer_id', kind: 'unique', label: 'SpotOffer', properties: ['id'], why: 'The app\'s integer id for a spot offer.' },
  { name: 'auth_session_id', kind: 'unique', label: 'AuthSession', properties: ['id'], why: 'A phone login in progress, keyed by a UUID.' },
  { name: 'sequence_name', kind: 'unique', label: 'Sequence', properties: ['name'], why: 'One counter node per id sequence (ids.ts). It also makes the first MERGE of a sequence safe when several writers create it at once.' },
  {
    name: 'admin_slot_day_format', kind: 'unique', label: 'AdminSlot', properties: ['dayOfWeek', 'withPositions'],
    why: 'One administrator slot per weekday and format, like UNIQUE(day_of_week, with_positions) in Postgres. A node key would also require both properties, but node keys are Enterprise-only.',
  },
  { name: 'game_date_time', kind: 'range index', label: 'Game', properties: ['dateTime'], why: 'Games are listed and filtered by date (step 9).' },
  { name: 'user_phone', kind: 'range index', label: 'User', properties: ['phoneNumber'], why: 'Phone sign-in finds the user by phone number.' },
  { name: 'auth_session_phone', kind: 'range index', label: 'AuthSession', properties: ['phoneNumber'], why: 'Phone sign-in looks up recent sessions by phone number (rate limiting).' },
  { name: 'spot_offer_next_action', kind: 'range index', label: 'SpotOffer', properties: ['nextActionAt'], why: 'The spot offer poller asks for offers that are due; Postgres has a partial index for the same question.' },
  {
    name: 'user_search', kind: 'fulltext index', label: 'User', properties: ['displayName', 'telegramUsername'],
    why: 'Admin user search: part of a name or a Telegram username, ignoring case. A text index would only serve case-sensitive CONTAINS; toLower(…) CONTAINS skips it and reads every user. A full-text index is case-insensitive and covers both fields; query it with db.index.fulltext.queryNodes.',
  },
];

/** The Cypher that creates one item, idempotently. */
export function schemaStatement(item: SchemaItem): string {
  const props = item.properties.map((p) => `n.${p}`);
  const target = props.length === 1 ? props[0] : `(${props.join(', ')})`;
  switch (item.kind) {
    case 'unique':
      return `CREATE CONSTRAINT ${item.name} IF NOT EXISTS FOR (n:${item.label}) REQUIRE ${target} IS UNIQUE`;
    case 'range index':
      return `CREATE INDEX ${item.name} IF NOT EXISTS FOR (n:${item.label}) ON (${props.join(', ')})`;
    case 'fulltext index':
      return `CREATE FULLTEXT INDEX ${item.name} IF NOT EXISTS FOR (n:${item.label}) ON EACH [${props.join(', ')}]`;
  }
}

/**
 * Create whatever is missing. Schema statements cannot share a transaction with data writes, so each runs on its
 * own (auto-commit). Safe to call any number of times, and from several processes at once.
 */
export async function ensureSchema(): Promise<void> {
  const session = getDriver().session({ database: neo4jDatabase() });
  try {
    for (const item of SCHEMA) {
      await session.run(schemaStatement(item));
    }
  } finally {
    await session.close();
  }
}

/** Each item and whether the database has it (by name), from SHOW CONSTRAINTS and SHOW INDEXES. */
export async function describeSchema(): Promise<Array<SchemaItem & { applied: boolean }>> {
  const session = getDriver().session({ database: neo4jDatabase() });
  try {
    const constraints = await session.run('SHOW CONSTRAINTS YIELD name RETURN collect(name) AS names');
    const indexes = await session.run('SHOW INDEXES YIELD name RETURN collect(name) AS names');
    const present = new Set<string>([...constraints.records[0].get('names'), ...indexes.records[0].get('names')]);
    return SCHEMA.map((item) => ({ ...item, applied: present.has(item.name) }));
  } finally {
    await session.close();
  }
}
