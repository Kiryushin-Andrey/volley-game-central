// Step 5 lesson: schema without migrations. The source of truth for the "neo4j-step-05" view.
// step-05/: change.patch, schema.json (the items, saved from schema.ts), check.mjs (status / violate),
// status.json, violations.json, review.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'step-05');
const read = (f, d) => (fs.existsSync(path.join(DIR, f)) ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : d);
const patch = fs.readFileSync(path.join(DIR, 'change.patch'), 'utf8');
const items = read('schema.json', []);
const status = read('status.json', {});
const violations = read('violations.json', {});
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
  throw new Error(`step-05: "${needle}" not found in ${file}`);
}

const quiz = (n, label, options, correct, right, wrong) => [
  { id: `quiz${n}`, component: 'ChoicePicker', label, displayStyle: 'chips', value: { path: `/quiz${n}` }, options },
  {
    id: `quiz${n}-fb`, component: 'Text',
    visible: { call: 'isSet', args: { value: { path: `/quiz${n}/0` } } },
    text: { call: 'if', args: { condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } }, then: `✓ ${right}`, else: `✗ ${wrong}` } },
  },
];
const point = (n, correct) => ({ call: 'if', args: { condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } }, then: 1, else: 0 } });

const B = 'backend';
const notes = [
  { id: 'n-list', path: `${B}/src/neo4j/schema.ts`, needle: 'export const SCHEMA: SchemaItem[] = [', text: 'The whole schema is one list in code, each item with the reason it exists. There is no migration history: the list is the desired state, and the database is brought up to it.' },
  { id: 'n-ifnot', path: `${B}/src/neo4j/schema.ts`, needle: "return `CREATE CONSTRAINT ${item.name} IF NOT EXISTS", text: '`IF NOT EXISTS` makes each statement idempotent: the first run creates it, every later run is a no-op. That is what lets the same function run on every startup and before every test run.' },
  { id: 'n-composite', path: `${B}/src/neo4j/schema.ts`, needle: "name: 'admin_slot_day_format'", text: 'A composite uniqueness constraint on (dayOfWeek, withPositions). A node key would also require both properties to exist, but node keys are Enterprise-only; checked on this machine\'s Community edition.' },
  { id: 'n-text', path: `${B}/src/neo4j/schema.ts`, needle: "name: 'user_search', kind: 'fulltext index'", text: 'One full-text index over displayName and telegramUsername for the admin search. (This first was two text indexes; your question showed they would never be used, see the reply.)' },
  { id: 'n-autocommit', path: `${B}/src/neo4j/schema.ts`, needle: 'await session.run(schemaStatement(item));', text: 'Schema statements cannot share a transaction with data writes, so each runs on its own with `session.run` (auto-commit), not inside `write()`.' },
  { id: 'n-skip', path: `${B}/src/neo4j/schema.test.ts`, needle: "if (!available) t.skip(", text: 'These tests need a Neo4j. Where there is none (CI today), they skip instead of failing: 73 pass and 4 skip without Neo4j, 77 pass with it.' },
  { id: 'n-rollback', path: `${B}/src/neo4j/schema.test.ts`, needle: 'await tx.rollback().catch(() => {});', text: 'Every write in the tests is rolled back, so they can run against your development database without leaving nodes behind. Only the schema (which the app owns) is changed.' },
  { id: 'n-startup', path: `${B}/src/index.ts`, needle: "if (storage === 'neo4j') {", text: 'On Neo4j, the backend applies the schema at startup. Until step 7 this cannot run (STORAGE=neo4j stops startup earlier), so for now `npm run neo4j:schema` applies it by hand.' },
].map(({ needle, ...n }) => ({ ...n, line: lineOf(n.path, needle), author: 'Agent', ...(review[n.id] ?? {}) }));

const card = (it) => {
  const applied = !!status[it.name];
  const v = violations[it.name];
  const rule = `:${it.label}(${it.properties.join(', ')})${it.kind === 'unique' ? ' IS UNIQUE' : ` · ${it.kind}`}`;
  let st = applied ? 'applied' : 'missing';
  let meta = it.why;
  if (v) {
    st = v.rejected ? 'passed: duplicate rejected' : 'failed: duplicate allowed';
    meta = `${v.rejected ? 'Rejected' : 'Allowed'} at ${new Date(v.at).toLocaleTimeString('en-GB')}: ${v.message}`;
  }
  return { name: it.name, rule, status: st, meta, canViolate: it.kind === 'unique' };
};
const cards = items.map(card);
const appliedCount = items.filter((it) => status[it.name]).length;
const statusFile = path.join(DIR, 'status.json');
const checkedAt = fs.existsSync(statusFile)
  ? fs.statSync(statusFile).mtime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  : null;

export default {
  surfaceId: 'neo4j-step-05',
  userKeys: ['quiz1', 'quiz2', 'quiz3', 'exercise', 'checklist'],
  livePaths: [
    { path: '/quiz1/0', from: 'quiz1 (ChoicePicker)' },
    { path: '/quiz2/0', from: 'quiz2 (ChoicePicker)' },
    { path: '/quiz3/0', from: 'quiz3 (ChoicePicker)' },
    { path: '/exercise/answer', from: 'e-answer (TextField)' },
  ],
  tabs: [
    { title: 'Concept', child: 'tab-concept' },
    { title: 'Schema', child: 'tab-schema' },
    { title: 'Exercise', child: 'tab-ex' },
    { title: 'Changes', child: 'tab-changes' },
  ],
  components: [
    { id: 'root', component: 'Column', children: ['header', 'tabs'] },
    { id: 'header', component: 'Column', children: ['title', 'meta'] },
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 5 · Schema without migrations' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-applied', 'b-tests'] },
    { id: 'b-step', component: 'Badge', text: 'Step 5 / 16', tone: 'accent' },
    { id: 'b-applied', component: 'Badge', text: { path: '/summary/applied' }, tone: { path: '/summary/tone' } },
    { id: 'b-tests', component: 'Badge', text: { path: '/checks/tests' }, tone: 'success' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-compare', 'c-points-h', 'c-points', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'Postgres needs its tables created before anything is stored, and changes them through numbered migrations. Neo4j needs nothing created: a node with a new label simply appears when written. What a Neo4j schema adds is rules (uniqueness) and indexes, and they can be declared as one list that is applied idempotently on every startup. This step adds that list, backend/src/neo4j/schema.ts, with 8 uniqueness constraints and 5 indexes.' },
    { id: 'c-compare', component: 'Mermaid', title: 'What each database checks for you (click a box to ask)', source: { path: '/compare' } },
    { id: 'c-points-h', component: 'Text', variant: 'h2', text: 'What to know' },
    { id: 'c-points', component: 'Column', align: 'stretch', children: { path: '/points', componentId: 'c-point' } },
    { id: 'c-point', component: 'Column', align: 'stretch', children: ['c-point-d', 'c-point-h', 'c-point-t'] },
    { id: 'c-point-d', component: 'Divider' },
    { id: 'c-point-h', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'c-point-t', component: 'Text', text: { path: 'text' } },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Schema ──
    { id: 'tab-schema', component: 'Column', align: 'stretch', children: ['s-intro', 's-recheck-row', 's-grid'] },
    { id: 's-intro', component: 'Text', text: 'Every constraint and index, and whether your Neo4j has it (read with SHOW CONSTRAINTS and SHOW INDEXES). Try to violate a constraint: I write two nodes with the same value in a transaction that is rolled back, and show what Neo4j says. Before the change is applied, every duplicate gets through.' },
    { id: 's-recheck-row', component: 'Row', justify: 'end', children: ['s-recheck'] },
    { id: 's-recheck', component: 'Button', child: 's-recheck-l', action: { event: { name: 'schemaStatus', context: {} } } },
    { id: 's-recheck-l', component: 'Text', text: 'Check my database again' },
    { id: 's-grid', component: 'Grid', minItemWidth: 300, children: { path: '/cards', componentId: 's-card' } },
    { id: 's-card', component: 'StatusCard', title: { path: 'name' }, subtitle: { path: 'rule' }, status: { path: 'status' }, meta: { path: 'meta' }, footer: 's-card-foot' },
    { id: 's-card-foot', component: 'Row', justify: 'end', children: ['s-violate'], visible: { path: 'canViolate' } },
    { id: 's-violate', component: 'Button', variant: 'borderless', child: 's-violate-l', action: { event: { name: 'violate', context: { name: { path: 'name' } } } } },
    { id: 's-violate-l', component: 'Text', text: 'Try to violate it' },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Quick check (graded instantly)' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 3', s: { call: 'add', args: { values: [point(1, 'idempotent'), point(2, 'no'), point(3, 'existence')] } } } },
    },
    ...quiz(1, '1. Why does every statement in schema.ts say IF NOT EXISTS?',
      [{ label: 'So it can run on every startup and do nothing after the first time', value: 'idempotent' }, { label: 'It is faster', value: 'faster' }, { label: 'Neo4j requires it', value: 'required' }, { label: 'To drop old constraints', value: 'drop' }],
      'idempotent',
      'Right. The list is the desired state; running it again is a no-op. That replaces a migration history: there is nothing to number or replay.',
      'Not quite. Without IF NOT EXISTS, the second run fails with "already exists". With it, every run after the first changes nothing, so ensureSchema() can run on every startup.'),
    ...quiz(2, '2. Two users signed up by phone, so neither has a telegramId. Does user_telegram_id stop them both existing?',
      [{ label: 'Yes, both have no value', value: 'yes' }, { label: 'No: nodes without the property are not checked', value: 'no' }, { label: 'Only the second one is rejected', value: 'second' }, { label: 'Neo4j stores null for them', value: 'null' }],
      'no',
      'Right. A uniqueness constraint only looks at nodes that have the property; Neo4j has no null property, the property is just absent. The last schema test checks exactly this.',
      'Not quite. Neo4j does not store null properties at all; a node simply lacks telegramId, and the constraint ignores it. Many phone users can exist side by side.'),
    ...quiz(3, '3. admin_slot_day_format is a composite uniqueness constraint instead of a node key. What does that give up?',
      [{ label: 'Nothing', value: 'nothing' }, { label: 'Requiring both properties to exist', value: 'existence' }, { label: 'Checking the pair together', value: 'pair' }, { label: 'The index', value: 'index' }],
      'existence',
      'Right. A node key is uniqueness plus existence; Community edition has only the uniqueness half. A slot written without withPositions would not be checked, so the repository must always set both (step 11).',
      'Not quite. The pair is still checked together, and it still has an index. What is lost is existence: a node key also refuses a slot that lacks one of the two properties, and that part is Enterprise-only.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Write a constraint (I apply it, break it, and drop it again)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'Bunq\'s own id for a payment request (PaymentRequest.paymentRequestId) must never repeat. Write the constraint.' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your Cypher', placeholder: 'CREATE CONSTRAINT … IF NOT EXISTS FOR (p:PaymentRequest) REQUIRE …', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'Copy the shape of user_id from the Schema tab: CREATE CONSTRAINT <name> IF NOT EXISTS FOR (<var>:<Label>) REQUIRE <var>.<property> IS UNIQUE. Give it a snake_case name.' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 5, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Check my constraint' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'schema.ts (the list, ensureSchema, describeSchema), its tests, the npm run neo4j:schema script, and applying the schema at startup on Neo4j. Apply it, and I also run npm run neo4j:schema, so the Schema tab turns from missing to applied.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 5 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch with git apply (checked first), run npm run neo4j:schema, then tsc and the unit tests. Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    {
      id: 'ch-diff', component: 'DiffView', title: 'Step 5: the Neo4j schema, applied idempotently',
      diff: { path: '/diff' }, notes: { path: '/notes' }, noteEvent: 'reviewNote',
      noteActions: [
        { label: 'Makes sense', value: 'ok', done: '✓ Makes sense' },
        { label: 'Ask about this', value: 'ask', input: 'Your question about this line', done: 'Asked' },
      ],
    },
  ],

  a2uiLessons: [
    {
      title: 'Recap: steps 0 to 4',
      where: 'Earlier steps',
      summary: 'The basis, diagram threads, data-bound tones, Chart, several values from one button, note buttons on a diff, and a loading state.',
      how: 'The header\'s "applied" pill changes tone with the data (/summary/tone), the same idea as the Mapping pills in step 1.',
      file: 'recap.json',
      snippet: `{ "id": "b-applied", "component": "Badge", "text": { "path": "/summary/applied" }, "tone": { "path": "/summary/tone" } }`,
      tryIt: 'After you apply the change, watch the header pill go from amber "0 / 14 applied" to green "14 / 14 applied".',
    },
    {
      title: 'Status cards in a Grid, with a button each',
      where: 'Schema tab',
      summary: 'A StatusCard shows one thing with a state: a title, a subtitle, a status coloured by meaning, a line of detail, and a footer for controls. A Grid lays out as many as fit per row and wraps.',
      how: 'The Grid\'s children are a template over /cards, so each schema item becomes one s-card. status is free text that Roer colours by its meaning (words like passed read as success, failed as failure), so the card for a rejected duplicate turns green and an allowed one red without the agent sending a colour. footer takes a component id; here s-card-foot is a Row holding the "Try to violate it" button, and its visible is bound to canViolate, so indexes (which cannot be violated) show no button. Inside the template the button\'s context { name: { path: "name" } } resolves to this card\'s item. minItemWidth: 300 lets the Grid fit two or three cards per row in the panel and one on a narrow screen. This is the dashboard pattern from Roer\'s catalog.',
      file: 'tab-schema.json',
      snippet: `{ "id": "s-grid", "component": "Grid", "minItemWidth": 300, "children": { "path": "/cards", "componentId": "s-card" } },
{ "id": "s-card", "component": "StatusCard", "title": { "path": "name" }, "subtitle": { "path": "rule" },
  "status": { "path": "status" }, "meta": { "path": "meta" }, "footer": "s-card-foot" },
{ "id": "s-card-foot", "component": "Row", "children": ["s-violate"], "visible": { "path": "canViolate" } }`,
      tryIt: 'Press "Try to violate it" on user_id before applying the change (the duplicate gets through, red), then again after (rejected, green).',
    },
  ],

  dataModel: {
    checks: { tests: '77 tests pass with Neo4j (73 + 4 skipped without)' },
    summary: { applied: `${appliedCount} / ${items.length} applied in your Neo4j${checkedAt ? ` · checked ${checkedAt}` : ''}`, tone: appliedCount === items.length ? 'success' : 'warning' },
    compare: 'flowchart LR\n  subgraph PG["PostgreSQL checks"]\n    direction TB\n    P1(["tables and columns exist"]) ~~~ P2(["NOT NULL"]) ~~~ P3(["column types"]) ~~~ P4(["foreign keys"]) ~~~ P5(["UNIQUE, also partial"]) ~~~ P6(["indexes"])\n  end\n  subgraph NEO["Neo4j Community checks"]\n    direction TB\n    N1(["nothing to create: labels appear on write"]) ~~~ N2(["NOT NULL: Enterprise only"]) ~~~ N3(["property types: Enterprise only"]) ~~~ N4(["links are relationships: nothing dangles"]) ~~~ N5(["UNIQUE, single and composite"]) ~~~ N6(["range, text and full-text indexes"])\n  end\n  PG ~~~ NEO',
    points: [
      { title: 'The list is the schema', text: 'schema.ts declares every constraint and index with its reason. ensureSchema() brings the database up to the list; there are no numbered migrations to write, order or replay.' },
      { title: 'Idempotent by construction', text: 'Every statement says IF NOT EXISTS, so applying the list twice is the same as once. The backend can apply it on every startup, and the tests before they run.' },
      { title: 'What Community edition enforces', text: 'Uniqueness, on one property or a combination, and indexes. Checked on this machine: node keys, NOT NULL and property type constraints all answer "requires Neo4j Enterprise Edition".' },
      { title: 'Absent is not null', text: 'Neo4j does not store null properties; a property is either there or not. Uniqueness ignores nodes without the property, which is right for telegramId (phone users have none).' },
      { title: 'Uniqueness brings an index', text: 'Each uniqueness constraint creates an index for its property, so user_id also makes lookups by id fast. The five extra indexes are for questions that are not by id: dates, phone numbers, the poller, and search.' },
      { title: 'Changing a constraint', text: 'IF NOT EXISTS checks the name only. To change a constraint, add one with a new name and drop the old one; the list is still the place to say so.' },
    ],
    cards,
    checklist: [
      { id: 'c0', text: 'Agent: write schema.ts and its tests, check them against your Neo4j, and turn them into this patch (done)', met: true },
      { id: 'c1', text: 'You: try to violate a constraint before the change is applied', met: false },
      { id: 'c2', text: 'You: apply the change, then try again and see it rejected', met: true },
      { id: 'c3', text: 'You: score 3 / 3 and write the PaymentRequest constraint', met: false },
      { id: 'c4', text: 'You: review the notes on the Changes tab', met: false },
    ],
    quiz1: [], quiz2: [], quiz3: [],
    exercise: { answer: '' },
    exerciseResult: {},
    changesResult: {"verdict": "Applied, and the schema is in your Neo4j", "tone": "success", "text": "Changed 5 files: schema.ts (8 uniqueness constraints, 5 indexes), schema.test.ts, scripts/neo4j-schema.ts, package.json (npm run neo4j:schema) and index.ts (applies it at startup on Neo4j). Your question on the text index led to one change first: the two text indexes became one full-text index, user_search, with a test. Then: npm run neo4j:schema applied all 13 items to your Neo4j; tsc passes; 78 / 78 tests pass (the Postgres container had gone again and was restarted). The Schema tab now reads your database. Nothing is committed."},
    diff: patch,
    notes,
  },
};
