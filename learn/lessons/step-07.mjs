// Step 7 lesson: users on Neo4j. The source of truth for the "neo4j-step-07" view.
// step-07/: change.patch (the Neo4j repository, the contract and its tests, the Postgres search fix),
// search.mjs (the same search on both databases), searches.jsonl (one search per line), review.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'step-07');
const read = (f, d) => (fs.existsSync(path.join(DIR, f)) ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : d);
const patch = fs.readFileSync(path.join(DIR, 'change.patch'), 'utf8');
const searches = fs.existsSync(path.join(DIR, 'searches.jsonl'))
  ? fs.readFileSync(path.join(DIR, 'searches.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : [];
const review = read('review.json', {});

function lineOf(file, needle) {
  let inFile = false;
  let line = 0;
  for (const l of patch.split('\n')) {
    if (l.startsWith('diff --git ')) { inFile = l.endsWith(` b/${file}`); continue; }
    if (!inFile) continue;
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
    if (h) { line = Number(h[1]) - 1; continue; }
    if (l.startsWith('-') || l.startsWith('+++')) continue;
    if (l.startsWith('+') || l.startsWith(' ')) { line++; if (l.includes(needle)) return line; }
  }
  throw new Error(`step-07: "${needle}" not found in ${file}`);
}
/** A diff with only context lines: DiffView then works as a code viewer. */
const asCode = (files) => files.map(([name, text]) => {
  const lines = text.replace(/\n$/, '').split('\n');
  return `diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n@@ -1,${lines.length} +1,${lines.length} @@\n${lines.map((l) => ` ${l}`).join('\n')}\n`;
}).join('');

const quiz = (n, label, options, correct, right, wrong) => [
  { id: `quiz${n}`, component: 'ChoicePicker', label, displayStyle: 'chips', value: { path: `/quiz${n}` }, options },
  {
    id: `quiz${n}-fb`, component: 'Text',
    visible: { call: 'isSet', args: { value: { path: `/quiz${n}/0` } } },
    text: { call: 'if', args: { condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } }, then: `✓ ${right}`, else: `✗ ${wrong}` } },
  },
];
const point = (n, correct) => ({ call: 'if', args: { condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } }, then: 1, else: 0 } });

const R = 'backend/src/repositories';
const notes = [
  { id: 'n-map', path: `${R}/neo4j/neo4jUserRepository.ts`, needle: 'const USER_MAP = `u {', text: 'A **map projection**: `u {.*, blockedById: blocker.id, …}` returns all of the node\'s properties plus values from the linked nodes, as one map. Two Postgres columns (blocked_by_id, player_level_set_by_id) are relationships here, so they are read back from the links.' },
  { id: 'n-with', path: `${R}/neo4j/neo4jUserRepository.ts`, needle: 'WITH u: Cypher needs it between a write', text: 'Cypher needs `WITH` between a writing clause (SET, CREATE) and a reading one (OPTIONAL MATCH). Every write here ends by reading the user back, so the helper always puts `WITH u` between them.' },
  { id: 'n-insert', path: `${R}/neo4j/neo4jUserRepository.ts`, needle: 'const id = await nextId(tx, \'User\');', text: 'Step 6\'s nextId, in the same transaction as the CREATE: if creating the user fails, the id is not used up. `isAdmin: false, isTc: false` are written explicitly, because Neo4j has no column defaults.' },
  { id: 'n-block', path: `${R}/neo4j/neo4jUserRepository.ts`, needle: 'MERGE (u)-[:BLOCKED_BY]->(by)', text: 'blocked_by_id becomes a BLOCKED_BY relationship: delete the old one (OPTIONAL MATCH, so it works when there is none), then MERGE the new one. Unblocking deletes it and REMOVEs blockReason.' },
  { id: 'n-level', path: `${R}/neo4j/neo4jUserRepository.ts`, needle: 'CREATE (u)-[:LEVEL_SET_BY {at: $at}]->(by)', text: 'Who set the level, and when, is one relationship with a property: `LEVEL_SET_BY {at}` (ADR 1, rule 6). Setting the level again replaces it.' },
  { id: 'n-fulltext', path: `${R}/neo4j/neo4jUserRepository.ts`, needle: 'export function fullTextQuery(text: string): string | null {', text: 'The search text is split the way the index splits text (letters, digits, underscores), each piece a wildcard term. The index narrows the candidates; the exact CONTAINS after it gives Postgres\'s semantics. No character the person typed reaches the Lucene query, so nothing needs escaping.' },
  { id: 'n-contract', path: `${R}/userRepository.contract.ts`, needle: 'export function userRepositoryContract(h: ContractHarness) {', text: 'One suite, written once, run against both implementations. It found a bug in my own test first (Johannasearch contains annasearch): both databases agreed, the expectation was wrong.' },
  { id: 'n-harness', path: `${R}/userRepository.test.ts`, needle: "name: 'neo4j',", text: 'Each storage brings a harness: is it reachable, how to set it up (migrations or schema), how to delete the test users afterwards. Without Neo4j its half skips, as in CI.' },
  { id: 'n-like', path: `${R}/postgres/pgUserRepository.ts`, needle: 'const literal = query.toLowerCase().replace(', text: 'A bug in the existing app, found by comparing the two implementations: % and _ are LIKE wildcards, so searching for "%" returned every user. The Neo4j version matched literally; now both do, and the contract checks it.' },
].map(({ needle, ...n }) => ({ ...n, line: lineOf(n.path, needle), author: 'Agent', ...(review[n.id] ?? {}) }));

const searchItem = (s) => ({
  title: `"${s.q}"`,
  verdict: s.same ? 'same results' : 'different results',
  tone: s.same ? 'success' : 'danger',
  postgres: `PostgreSQL (${s.postgres.length}): ${s.postgres.join(', ') || 'none'}`,
  neo4j: `Neo4j (${s.neo4j.length}): ${s.neo4j.join(', ') || 'none'}`,
  how: `Full-text query: ${s.lucene ?? '(no letters or digits, so every user is a candidate)'}${s.note ? `. ${s.note}.` : ''}`,
});

const methods = [
  {
    name: 'findById',
    why: 'A lookup by the unique id (index from step 5), plus the two optional links read back into the User\'s columns.',
    code: asCode([
      ['postgres.ts', "db.select().from(users).where(eq(users.id, userId)).limit(1)"],
      ['neo4j.cypher', "MATCH (u:User {id: $id})\nWITH u\nOPTIONAL MATCH (u)-[:BLOCKED_BY]->(blocker:User)\nOPTIONAL MATCH (u)-[levelSet:LEVEL_SET_BY]->(setter:User)\nRETURN u { .*, blockedById: blocker.id, playerLevelSetById: setter.id, playerLevelSetAt: levelSet.at } AS user"],
    ]),
  },
  {
    name: 'insertTelegramUser',
    why: 'Postgres fills id (serial), isAdmin, isTc and createdAt by default. Neo4j has no defaults: the id comes from step 6\'s Sequence, the rest is written explicitly.',
    code: asCode([
      ['postgres.ts', "db.insert(users).values({ telegramId, displayName, telegramUsername, avatarUrl }).returning()"],
      ['neo4j.cypher', "// in the same transaction: nextId(tx, 'User') → $id\nCREATE (u:User {\n  id: $id, telegramId: $telegramId, displayName: $displayName, telegramUsername: $telegramUsername,\n  avatarUrl: $avatarUrl, isAdmin: false, isTc: false, createdAt: datetime()\n})"],
    ]),
  },
  {
    name: 'block',
    why: 'A foreign-key column becomes a relationship: replace the old BLOCKED_BY link with a new one.',
    code: asCode([
      ['postgres.ts', "db.update(users).set({ blockReason: reason, blockedById }).where(eq(users.id, userId)).returning()"],
      ['neo4j.cypher', "MATCH (u:User {id: $id}), (by:User {id: $byId})\nOPTIONAL MATCH (u)-[old:BLOCKED_BY]->()\nDELETE old\nSET u.blockReason = $reason\nMERGE (u)-[:BLOCKED_BY]->(by)"],
    ]),
  },
  {
    name: 'setPlayerLevel',
    why: 'Two columns (who, when) become one relationship with a property.',
    code: asCode([
      ['postgres.ts', "db.update(users).set({ playerLevel, playerLevelSetById: setById, playerLevelSetAt: setAt }).where(eq(users.id, userId))"],
      ['neo4j.cypher', "MATCH (u:User {id: $id}), (by:User {id: $byId})\nOPTIONAL MATCH (u)-[old:LEVEL_SET_BY]->()\nDELETE old\nSET u.playerLevel = $playerLevel\nCREATE (u)-[:LEVEL_SET_BY {at: $at}]->(by)\nRETURN count(u) AS n"],
    ]),
  },
  {
    name: 'search',
    why: 'Postgres: ILIKE on both columns (with % and _ now escaped). Neo4j: the full-text index for candidates, then the same exact test.',
    code: asCode([
      ['postgres.ts', "const literal = query.toLowerCase().replace(/[\\\\%_]/g, (c) => `\\\\${c}`);\ndb.select({ … }).from(users)\n  .where(or(ilike(users.displayName, `%${literal}%`), ilike(users.telegramUsername, `%${literal}%`)))"],
      ['neo4j.cypher', "// $lucene = fullTextQuery(query), e.g. 'a sm' → '*a* AND *sm*'\nCALL db.index.fulltext.queryNodes('user_search', $lucene) YIELD node AS u\nWITH u WHERE toLower(u.displayName) CONTAINS $q\n          OR toLower(coalesce(u.telegramUsername, '')) CONTAINS $q\nRETURN { id: u.id, displayName: u.displayName, … } AS user"],
    ]),
  },
];

export default {
  surfaceId: 'neo4j-step-07',
  userKeys: ['quiz1', 'quiz2', 'quiz3', 'quiz4', 'exercise', 'checklist', 'q'],
  livePaths: [
    { path: '/q', from: 'q-search (TextField, search)' },
    { path: '/quiz1/0', from: 'quiz1 (ChoicePicker)' },
    { path: '/exercise/answer', from: 'e-answer (TextField)' },
  ],
  tabs: [
    { title: 'Concept', child: 'tab-concept' },
    { title: 'Compare', child: 'tab-compare' },
    { title: 'Exercise', child: 'tab-ex' },
    { title: 'Changes', child: 'tab-changes' },
  ],
  components: [
    { id: 'root', component: 'Column', children: ['header', 'tabs'] },
    { id: 'header', component: 'Column', children: ['title', 'meta'] },
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 7 · Users on Neo4j' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-contract', 'b-tests'] },
    { id: 'b-step', component: 'Badge', text: 'Step 7 / 16', tone: 'accent' },
    { id: 'b-contract', component: 'Badge', text: 'Same contract, both databases: 9 / 9 each', tone: 'success' },
    { id: 'b-tests', component: 'Badge', text: { path: '/checks/tests' }, tone: 'success' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-shape-h', 'c-pg-h', 'c-row', 'c-row-note', 'c-div', 'c-neo-h', 'c-neo', 'c-points-h', 'c-points', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'The first real Neo4j repository: Neo4jUserRepository implements the same UserRepository as step 3\'s Postgres adapter, method for method. How do we know it behaves the same? One contract suite, written once, runs against both and must pass on both. It did, and on the way it found a bug in the existing Postgres search. The backend still runs on Postgres: the switch flips as a whole once every area has its repository (D1, step 13).' },
    { id: 'c-shape-h', component: 'Text', variant: 'h2', text: 'One user, in each database' },
    { id: 'c-pg-h', component: 'Text', variant: 'h4', text: 'PostgreSQL — one row in users' },
    { id: 'c-row', component: 'Column', align: 'stretch', children: { path: '/row', componentId: 'c-col' } },
    { id: 'c-col', component: 'Column', align: 'stretch', children: ['c-col-badge', 'c-col-note'] },
    { id: 'c-col-badge', component: 'Badge', text: { path: 'text' }, tone: { path: 'tone' } },
    { id: 'c-col-note', component: 'Text', variant: 'caption', text: { path: 'note' }, visible: { path: 'link' } },
    { id: 'c-row-note', component: 'Text', variant: 'caption', text: 'Highlighted columns leave the row and become the two links on the right: 3 columns → 2 links.' },
    { id: 'c-div', component: 'Divider' },
    { id: 'c-neo-h', component: 'Text', variant: 'h4', text: 'Neo4j — a node and two links (click a box to ask)' },
    { id: 'c-neo', component: 'Mermaid', source: { path: '/neoShape' } },
    { id: 'c-points-h', component: 'Text', variant: 'h2', text: 'What to know' },
    { id: 'c-points', component: 'Column', align: 'stretch', children: { path: '/points', componentId: 'c-point' } },
    { id: 'c-point', component: 'Column', align: 'stretch', children: ['c-point-d', 'c-point-h', 'c-point-t'] },
    { id: 'c-point-d', component: 'Divider' },
    { id: 'c-point-h', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'c-point-t', component: 'Text', text: { path: 'text' } },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Compare ──
    { id: 'tab-compare', component: 'Column', align: 'stretch', children: ['q-h', 'q-intro', 'q-search', 'q-running', 'q-list', 'm-h', 'm-intro', 'm-list'] },
    { id: 'q-h', component: 'Text', variant: 'h2', text: 'Search both databases' },
    { id: 'q-intro', component: 'Text', text: 'Type part of a name or a username and press Enter. I run it on both databases, over the same 8 sample users (Anna Smit, Johanna de Vries, Bram Jansen, Chen Li, Dana Kowalski, Erik Bakker, Fatima El Amrani, Hannah Visser), each in a transaction that is rolled back. Try "anna", "a sm", "dana+" and "_".' },
    { id: 'q-search', component: 'TextField', variant: 'search', placeholder: 'Search users, then press Enter', value: { path: '/q' }, action: { event: { name: 'userSearch', context: { q: { path: '/q' } } } } },
    { id: 'q-running', component: 'EmptyState', variant: 'loading', text: 'Searching both databases…', visible: { path: '/running' } },
    { id: 'q-list', component: 'Column', align: 'stretch', children: { path: '/searches', componentId: 'q-item' } },
    { id: 'q-item', component: 'Column', align: 'stretch', children: ['q-item-d', 'q-item-top', 'q-item-pg', 'q-item-n4', 'q-item-how'] },
    { id: 'q-item-d', component: 'Divider' },
    { id: 'q-item-top', component: 'Row', align: 'center', children: ['q-item-title', 'q-item-verdict'] },
    { id: 'q-item-title', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'q-item-verdict', component: 'Badge', tone: { path: 'tone' }, text: { path: 'verdict' } },
    { id: 'q-item-pg', component: 'Text', text: { path: 'postgres' } },
    { id: 'q-item-n4', component: 'Text', text: { path: 'neo4j' } },
    { id: 'q-item-how', component: 'Text', variant: 'caption', text: { path: 'how' } },
    { id: 'm-h', component: 'Text', variant: 'h2', text: 'Method by method' },
    { id: 'm-intro', component: 'Text', text: 'Five of the eleven methods, Postgres (Drizzle) beside Neo4j (Cypher). The rest follow the same patterns.' },
    { id: 'm-list', component: 'Column', align: 'stretch', children: { path: '/methods', componentId: 'm-item' } },
    { id: 'm-item', component: 'Expandable', title: { path: 'name' }, child: 'm-body' },
    { id: 'm-body', component: 'Column', align: 'stretch', children: ['m-why', 'm-code'] },
    { id: 'm-why', component: 'Text', text: { path: 'why' } },
    { id: 'm-code', component: 'DiffView', diff: { path: 'code' } },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Quick check (graded instantly)' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 4', s: { call: 'add', args: { values: [point(1, 'merge'), point(2, 'removes'), point(3, 'both'), point(4, 'codec')] } } } },
    },
    ...quiz(1, '1. Step 0 left two "Anna" User nodes in your database. Which clause would have left one?',
      [{ label: 'CREATE', value: 'create' }, { label: 'MERGE', value: 'merge' }, { label: 'SET', value: 'set' }, { label: 'MATCH', value: 'match' }],
      'merge',
      'Right. CREATE always creates; MERGE first looks for the whole pattern and creates it only if it is missing. With the uniqueness constraints from step 5, MERGE on (:User {id}) is also safe under concurrency.',
      'Not quite. CREATE always makes a new node, which is how the hello script made a second Anna. MERGE matches the pattern first and creates only when nothing matches.'),
    ...quiz(2, '2. updateTelegramProfile runs SET u.avatarUrl = $avatarUrl with $avatarUrl = null. What happens?',
      [{ label: 'avatarUrl becomes null', value: 'null' }, { label: 'The property is removed', value: 'removes' }, { label: 'An error', value: 'error' }, { label: 'Nothing changes', value: 'nothing' }],
      'removes',
      'Right. Neo4j has no null properties, so setting null removes the property. Reading it back gives null again, which is why toUser() turns every absent field into null.',
      'Not quite. Neo4j stores no nulls: SET to null removes the property, the same as REMOVE u.avatarUrl. The repository reads absent properties back as null.'),
    ...quiz(3, '3. Why does search ask the full-text index first and then filter with CONTAINS?',
      [{ label: 'The index is case-sensitive', value: 'case' }, { label: 'The index finds candidates fast; CONTAINS gives the exact Postgres result', value: 'both' }, { label: 'CONTAINS is required by Cypher', value: 'required' }, { label: 'To escape the text', value: 'escape' }],
      'both',
      'Right. The index matches words, so alone it would miss "a sm" across a space and would split "dana+test". It narrows the candidates; CONTAINS makes the answer exactly the substring match Postgres gives.',
      'Not quite. The full-text index works on words: fast, but not the same as a substring match (try "a sm"). So it only picks the candidates, and CONTAINS decides, which gives Postgres\'s result.'),
    ...quiz(4, '4. The record readers were full of unknown and as casts. What replaced them, and why was unknown there at all?',
      [{ label: 'The driver returns unknown at the boundary; per-field parsers (recordMapper) type the record instead', value: 'codec' },
        { label: 'unknown and any are the same thing, so nothing could be done', value: 'any' },
        { label: 'A generic toPlain<T> would have removed the need for the casts', value: 'generic' },
        { label: 'Cypher has no types, so the casts were unavoidable', value: 'notypes' }],
      'codec',
      'Right. record.get() returns unknown on purpose — a property can be a string, an Integer, a DateTime. recordMapper parses each property with a typed parser, the row type is derived from the parsers, and a Same<Row, …> guard fails the build when they drift.',
      'Not quite. unknown is the checked cousin of any (the compiler forces narrowing), and a bare generic toPlain<T> without runtime checks is just a cast with extra steps. The fix is per-field parsers: recordMapper derives the row type from them, no casts left.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Write it in Cypher (I run it)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'Write unblock(userId) in Cypher: remove the user\'s BLOCKED_BY relationship and their blockReason, and return the user\'s displayName. It must also work for a user who is not blocked.' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your Cypher', placeholder: 'MATCH (u:User {id: $id}) …', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'A plain MATCH on the relationship would find nothing for a user who is not blocked, and the whole query would return no rows. Use OPTIONAL MATCH for the link, DELETE it (deleting null does nothing), then REMOVE the property.' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 7, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Check my query' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'One patch, everything of step 7: Neo4jUserRepository, the contract and the test file that runs it twice, the Postgres search fix, and the STORAGE message — plus the codec refactor from your n-map question: mappers.ts gained per-field parsers and recordMapper (the row type is derived from them), and the record readers lost their as casts, guarded by Same<Row, …>. Apply it, and I run tsc and all the tests, with the contract on both databases.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 7 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch with git apply (checked first), then run tsc and the unit tests. Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    {
      id: 'ch-diff', component: 'DiffView', title: 'Step 7: UserRepository on Neo4j, one contract for both, and the codec refactor',
      diff: { path: '/diff' }, notes: { path: '/notes' }, noteEvent: 'reviewNote',
      noteActions: [
        { label: 'Makes sense', value: 'ok', done: '✓ Makes sense' },
        { label: 'Ask about this', value: 'ask', input: 'Your question about this line', done: 'Asked' },
      ],
    },
  ],

  a2uiLessons: [
    {
      title: 'Recap: steps 0 to 6',
      where: 'Earlier steps',
      summary: 'The basis, diagram threads, data-bound tones, Chart, several values from one button, note buttons, a loading state, status cards, and a Slider with computed text.',
      how: 'The Compare tab\'s "Method by method" list is a template of Expandables, each holding a DiffView used as a code viewer with two files (postgres.ts, neo4j.cypher), the same trick as the Learn snippets.',
      file: 'recap.json',
      snippet: `{ "id": "m-item", "component": "Expandable", "title": { "path": "name" }, "child": "m-body" },
{ "id": "m-code", "component": "DiffView", "diff": { "path": "code" } }`,
      tryIt: 'Open "search" under Method by method and compare the two queries with what the search box does.',
    },
    {
      title: 'A text field that acts on Enter',
      where: 'Compare: the search box',
      summary: 'A one-line TextField can have an action of its own: pressing Enter sends it, with the field\'s current text in the context, exactly like a Button.',
      how: 'q-search is a TextField with variant "search" (a rounded box with a magnifier and no label, so it has a placeholder instead), value bound to /q, and action: { event: { name: "userSearch", context: { q: { path: "/q" } } } }. Typing only changes /q in the panel; Enter sends the event, and I receive the text as it was at that moment. No button is needed, which suits a search box. Actions on Enter only exist for one-line fields; a longText field uses Enter for a new line. My reply follows the step 4 pattern: /running on (the spinner), then the new result at the top of /searches and /running off.',
      file: 'tab-compare.json',
      snippet: `{ "id": "q-search", "component": "TextField", "variant": "search", "placeholder": "Search users, then press Enter",
  "value": { "path": "/q" },
  "action": { "event": { "name": "userSearch", "context": { "q": { "path": "/q" } } } } }`,
      tryIt: 'Type "a sm" and press Enter, then look in the A2UI Inspector\'s Message log for the userSearch action with your text.',
    },
  ],

  dataModel: {
    checks: { tests: '101 tests pass with Neo4j (83 + 18 skipped without)' },
    // PG row as its columns (small boxes), not one giant stadium; the three that leave the row become links,
    // so they are highlighted. Neo4j: one node, two links. Stacked subgraphs, wide and short.
    // A graph is the wrong tool for listing a row's columns, so the PG row is a column list (one badge per column);
    // the Neo4j side is a real graph, so it stays a Mermaid. The three link-source columns are highlighted.
    row: [
      { text: 'id = 7', tone: 'neutral' },
      { text: 'display_name = Anna', tone: 'neutral' },
      { text: 'player_level = advanced', tone: 'neutral' },
      { text: 'blocked_by_id = 2', tone: 'warning', link: true, note: 'leaves the row → becomes the BLOCKED_BY link' },
      { text: 'player_level_set_by_id = 3', tone: 'warning', link: true, note: 'leaves the row → becomes part of LEVEL_SET_BY' },
      { text: 'player_level_set_at = …', tone: 'warning', link: true, note: 'moves onto the LEVEL_SET_BY link, as its at property' },
    ],
    neoShape: 'flowchart LR\n  U(["User 7 · Anna · playerLevel: advanced"])\n  U -->|BLOCKED_BY| A2(["User 2 · Global Admin"])\n  U -->|"LEVEL_SET_BY {at}"| T(["User 3 · TC member"])',
    points: [
      { title: 'Same interface, two implementations', text: 'Neo4jUserRepository has exactly the methods of UserRepository from step 3. The routes cannot tell the two apart, which is the point of the seam.' },
      { title: 'A contract, not two test files', text: 'userRepository.contract.ts holds one suite; userRepository.test.ts runs it once with each implementation, through a small harness (reachable? set up how? clean up how?). 9 tests, passing on both.' },
      { title: 'Columns become links', text: 'blocked_by_id is a BLOCKED_BY relationship; player_level_set_by_id and player_level_set_at are one LEVEL_SET_BY {at} relationship. A map projection, u {.*, blockedById: blocker.id, …}, reads them back as the User\'s fields.' },
      { title: 'No defaults, no nulls', text: 'Neo4j has no column defaults, so isAdmin, isTc and createdAt are written on CREATE. It stores no nulls either: SET x = null removes x, and the repository turns absent properties into null.' },
      { title: 'Search: index, then exact', text: 'The full-text index from step 5 finds candidates by words; CONTAINS then gives exactly Postgres\'s substring match. Splitting the text the way the index does means no escaping is needed.' },
      { title: 'Comparing found a bug', text: 'Postgres\'s ILIKE treats % and _ as wildcards, and the existing search did not escape them: searching "%" returned every user. Neo4j matched literally. Postgres now escapes them, and the contract checks both.' },
      { title: 'Typed at the boundary', text: 'The driver returns unknown on every read, because a property can be anything. recordMapper parses each property with a typed parser (numberField, stringOrNullField, …), so the readers carry no as casts, and a Same<Row, …> guard fails the build when the row and the parsers drift apart. See the Codec refactor tab.' },
    ],
    q: '',
    running: false,
    searches: [...searches].reverse().map(searchItem),
    methods,
    checklist: [
      { id: 'c0', text: 'Agent: write the Neo4j repository and the contract, pass it on both databases, and turn it into this patch (done)', met: true },
      { id: 'c1', text: 'You: search both databases for a few texts, including one with % or _', met: true },
      { id: 'c2', text: 'You: score 4 / 4 and write unblock in Cypher', met: false },
      { id: 'c3', text: 'You: review the notes and apply the change; I run the contract on both databases', met: true },
    ],
    quiz1: [], quiz2: [], quiz3: [], quiz4: [],
    exercise: { answer: '' },
    exerciseResult: {},
    changesResult: {
      verdict: 'Already applied',
      tone: 'success',
      text: 'This button is spent: the patch is already in the working tree on learn/neo4j-migration, and it will keep answering "already applied" until the tree changes. What is left is the commit — tell me "two commits" or "one commit" and I make them; the review notes and tests are all in.',
    },
    diff: patch,
    notes,
  },
};
