// Step 4 lesson: driver fundamentals. The source of truth for the "neo4j-step-04" view.
// step-04/: change.patch (the neo4j/ module), roundtrip.ts (the playground runner), results.json, review.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'step-04');
const read = (f, d) => (fs.existsSync(path.join(DIR, f)) ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : d);
const patch = fs.readFileSync(path.join(DIR, 'change.patch'), 'utf8');
const results = read('results.json', []);
const tries = read('tries.json', []);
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
  throw new Error(`step-04: "${needle}" not found in ${file}`);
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

const B = 'backend/src';
const notes = [
  { id: 'n-driver', path: `${B}/neo4j/driver.ts`, needle: 'let driver: Driver | null = null;', text: 'One driver per process, made on first use. A driver is a connection pool; making one per request would open and close TCP connections all the time. Lazy creation also means `STORAGE=postgres` never connects to Neo4j.' },
  { id: 'n-read', path: `${B}/neo4j/tx.ts`, needle: 'export async function read<T>', text: '`executeRead` / `executeWrite` are transaction functions: the driver retries `work` on transient errors for up to 30 s. So `work` must be safe to run twice: nothing outside the transaction (no Telegram message, no HTTP call) belongs inside it.' },
  { id: 'n-session', path: `${B}/neo4j/tx.ts`, needle: 'const session = getDriver().session({ database: neo4jDatabase(), defaultAccessMode: neo4j.session.READ });', text: 'A session per call, closed in `finally`. Sessions are cheap and must not be shared between concurrent requests. The access mode lets a cluster send reads to followers; on one server it changes nothing.' },
  { id: 'n-int', path: `${B}/neo4j/mappers.ts`, needle: 'export function int(n: number): Integer {', text: 'Trap 1: a plain JS number is sent as a FLOAT, so `{id: 7}` stores `7.0`. Every integer parameter goes through `int()`. The playground\'s first row shows it.' },
  { id: 'n-safe', path: `${B}/neo4j/mappers.ts`, needle: 'if (!neo4j.integer.inSafeRange(value)) {', text: 'Trap 2: Neo4j integers are 64-bit, JS numbers are exact up to 2^53 - 1, and `Integer.toNumber()` rounds silently beyond that. Here it throws instead: a wrong id is worse than an error.' },
  { id: 'n-date', path: `${B}/neo4j/mappers.ts`, needle: 'export function fromDate(', text: 'Trap 3: `DateTime.fromStandardDate()` keeps the server\'s local offset (+01:00 on this machine). Building the DateTime from the UTC parts stores `…Z`, the same wherever the backend runs. Milliseconds survive; a Date has nothing finer.' },
  { id: 'n-test', path: `${B}/neo4j/mappers.test.ts`, needle: 'the driver itself rounds silently', text: 'The test proves the trap exists (the driver rounds) before proving the mapper refuses. These tests need no database, so CI (which has no Neo4j) keeps running them.' },
  { id: 'n-shutdown', path: `${B}/index.ts`, needle: 'function shutdown() {', text: 'On SIGTERM / SIGINT, close the pool before exiting, so sessions in use can finish. With `STORAGE=postgres` no driver exists and this does nothing.' },
].map(({ needle, ...n }) => ({ ...n, line: lineOf(n.path, needle), author: 'Agent', ...(review[n.id] ?? {}) }));

const row = (r) => r.mappedType === 'not applied yet' ? ({
  title: `${r.kind} · ${r.input}`,
  raw: `Raw driver: stored as ${r.rawType}, read back as ${r.rawBack}`,
  mapped: 'Through the mappers: not in your working tree yet. Apply the step 4 change (Changes tab) and run it again to compare.',
  tone: 'neutral', verdict: 'raw only',
}) : ({
  title: `${r.kind} · ${r.input}`,
  raw: `Raw driver: stored as ${r.rawType}, read back as ${r.rawBack}`,
  mapped: `Through the mappers: ${r.mappedType === 'refused' ? 'refused' : `stored as ${r.mappedType}`}, ${r.mappedType === 'refused' ? r.mappedBack : `read back as ${r.mappedBack}`}`,
  tone: r.mappedType === 'refused' ? 'danger' : r.rawType === r.mappedType && r.rawBack === r.mappedBack ? 'neutral' : 'success',
  verdict: r.mappedType === 'refused' ? 'mapper refuses' : r.rawType === r.mappedType && r.rawBack === r.mappedBack ? 'same either way' : 'mapper fixes it',
});

export default {
  surfaceId: 'neo4j-step-04',
  userKeys: ['quiz1', 'quiz2', 'quiz3', 'exercise', 'checklist', 'try'],
  livePaths: [
    { path: '/try/kind/0', from: 'pg-kind (ChoicePicker)' },
    { path: '/try/value', from: 'pg-value (TextField)' },
    { path: '/quiz1/0', from: 'quiz1 (ChoicePicker)' },
    { path: '/exercise/answer', from: 'e-answer (TextField)' },
  ],
  tabs: [
    { title: 'Concept', child: 'tab-concept' },
    { title: 'Playground', child: 'tab-pg' },
    { title: 'Exercise', child: 'tab-ex' },
    { title: 'Changes', child: 'tab-changes' },
  ],
  components: [
    { id: 'root', component: 'Column', children: ['header', 'tabs'] },
    { id: 'header', component: 'Column', children: ['title', 'meta'] },
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 4 · Driver fundamentals' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-kind', 'b-tests'] },
    { id: 'b-step', component: 'Badge', text: 'Step 4 / 16', tone: 'accent' },
    { id: 'b-kind', component: 'Badge', text: 'New module, not used by the app yet', tone: 'neutral' },
    { id: 'b-tests', component: 'Badge', text: { path: '/checks/tests' }, tone: 'success' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-layers', 'c-points-h', 'c-points', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'Before any repository talks to Neo4j, the backend needs a small, correct way to do it: one driver, short sessions, transactions that may be retried, and mappers for the three places where JavaScript and Neo4j disagree about values. This step adds backend/src/neo4j/ with exactly that. Nothing in the app uses it yet; step 7\'s users repository will.' },
    { id: 'c-layers', component: 'Mermaid', title: 'From the backend to a query (click a box to ask)', source: { path: '/layers' } },
    { id: 'c-points-h', component: 'Text', variant: 'h2', text: 'What to know' },
    { id: 'c-points', component: 'Column', align: 'stretch', children: { path: '/points', componentId: 'c-point' } },
    { id: 'c-point', component: 'Column', align: 'stretch', children: ['c-point-d', 'c-point-h', 'c-point-t'] },
    { id: 'c-point-d', component: 'Divider' },
    { id: 'c-point-h', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'c-point-t', component: 'Text', text: { path: 'text' } },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Playground ──
    { id: 'tab-pg', component: 'Column', align: 'stretch', children: ['pg-intro', 'pg-form-h', 'pg-kind', 'pg-value', 'pg-run-row', 'pg-running', 'pg-tries', 'pg-default-h', 'pg-rows'] },
    { id: 'pg-intro', component: 'Text', text: 'Each value is written to Neo4j twice, raw with the driver and through the new mappers, then read back. The type is what Neo4j itself says it stored (valueType). Everything runs in a transaction that is rolled back.' },
    { id: 'pg-form-h', component: 'Text', variant: 'h2', text: 'Try a value' },
    {
      id: 'pg-kind', component: 'ChoicePicker', label: 'Kind of value', value: { path: '/try/kind' },
      options: [
        { label: 'number (plain JS)', value: 'number' }, { label: 'integer (neo4j.int)', value: 'int' }, { label: 'big integer (text)', value: 'bigint' },
        { label: 'float', value: 'float' }, { label: 'date (ISO text)', value: 'date' }, { label: 'string', value: 'string' }, { label: 'boolean', value: 'boolean' }, { label: 'null', value: 'null' },
      ],
    },
    { id: 'pg-value', component: 'TextField', label: 'Value', placeholder: 'e.g. 9007199254740993 or 2026-11-20T19:30:00.123Z', value: { path: '/try/value' } },
    { id: 'pg-run-row', component: 'Row', justify: 'end', children: ['pg-run'] },
    { id: 'pg-run', component: 'Button', variant: 'primary', child: 'pg-run-l', action: { event: { name: 'roundtrip', context: { kind: { path: '/try/kind/0' }, value: { path: '/try/value' } } } } },
    { id: 'pg-run-l', component: 'Text', text: 'Run it' },
    { id: 'pg-running', component: 'EmptyState', variant: 'loading', text: 'Running in Neo4j…', detail: 'The agent writes your value both ways and reads it back.', visible: { path: '/running' } },
    { id: 'pg-tries', component: 'Column', align: 'stretch', children: { path: '/tries', componentId: 'pg-item' } },
    { id: 'pg-default-h', component: 'Text', variant: 'h2', text: 'The lesson\'s cases' },
    { id: 'pg-rows', component: 'Column', align: 'stretch', children: { path: '/rows', componentId: 'pg-item' } },
    { id: 'pg-item', component: 'Column', align: 'stretch', children: ['pg-item-d', 'pg-item-top', 'pg-item-raw', 'pg-item-mapped'] },
    { id: 'pg-item-d', component: 'Divider' },
    { id: 'pg-item-top', component: 'Row', align: 'center', children: ['pg-item-title', 'pg-item-verdict'] },
    { id: 'pg-item-title', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'pg-item-verdict', component: 'Badge', tone: { path: 'tone' }, text: { path: 'verdict' } },
    { id: 'pg-item-raw', component: 'Text', text: { path: 'raw' } },
    { id: 'pg-item-mapped', component: 'Text', text: { path: 'mapped' } },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Predict, then check in the Playground' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 3', s: { call: 'add', args: { values: [point(1, 'throws'), point(2, 'same'), point(3, 'retry')] } } } },
    },
    ...quiz(1, '1. A User has id 9007199254740993 (2^53 + 1) in Neo4j. What does toNumber() from mappers.ts return for it?',
      [{ label: '9007199254740993', value: 'exact' }, { label: '9007199254740992, silently', value: 'rounded' }, { label: 'It throws a RangeError', value: 'throws' }, { label: 'A string', value: 'string' }],
      'throws',
      'Right. The driver\'s own toNumber() would round to …992 without a word (the mappers test shows it); ours checks inSafeRange and throws, because a wrong id is worse than an error.',
      'Not quite. Integer.toNumber() would silently give 9007199254740992, which is why mappers.ts checks inSafeRange first and throws a RangeError instead.'),
    ...quiz(2, '2. new Date(\'2026-11-20T19:30:00.123Z\') goes through fromDate(), into Neo4j, and back through toDate(). What comes back?',
      [{ label: 'The same instant, .123 included', value: 'same' }, { label: 'The milliseconds are dropped', value: 'ms' }, { label: 'It is an hour off', value: 'hour' }, { label: 'Extra nanoseconds appear', value: 'ns' }],
      'same',
      'Right. fromDate() keeps the milliseconds as 123 000 000 nanoseconds and stores UTC; toDate() gives back the same Date. Try the date row in the Playground.',
      'Not quite. Nothing is lost: a Date has millisecond precision, Neo4j stores nanoseconds, and the offset is 0, so the same instant comes back.'),
    ...quiz(3, '3. Why must the function you pass to write() be safe to run more than once?',
      [{ label: 'The driver retries it on transient errors', value: 'retry' }, { label: 'Neo4j runs every transaction twice', value: 'twice' }, { label: 'So the tests pass', value: 'tests' }, { label: 'It does not have to be', value: 'no' }],
      'retry',
      'Right. executeWrite retries the whole function after a deadlock or a cluster leader switch. A Telegram message sent inside it could go out twice; send it after write() returns.',
      'Not quite. executeRead / executeWrite retry the function on transient errors (deadlocks, leader switches) for up to 30 seconds, so anything with an effect outside the transaction must stay out of it.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Use the module (I review it)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'Write a call to read() from neo4j/tx.ts that returns the display names of all users, sorted, as string[].' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your TypeScript', placeholder: 'const names = await read(async (tx) => { … });', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'tx.run(cypher, params) returns a result with records; record.get(\'name\') reads a column by its alias. Sort in Cypher with ORDER BY. A string needs no mapper.' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 4, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Ask for a review' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'The new backend/src/neo4j/ module (driver, transactions, mappers and their tests), closing the driver on shutdown, and the NEO4J_* settings. Review the notes with their buttons; apply it when you are happy, and I run the type check and the tests.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 4 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch with git apply (checked first), then run tsc and the unit tests. Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    {
      id: 'ch-diff', component: 'DiffView', title: 'Step 4: the neo4j/ module',
      diff: { path: '/diff' }, notes: { path: '/notes' }, noteEvent: 'reviewNote',
      noteActions: [
        { label: 'Makes sense', value: 'ok', done: '✓ Makes sense' },
        { label: 'Ask about this', value: 'ask', input: 'Your question about this line', done: 'Asked' },
      ],
    },
  ],

  a2uiLessons: [
    {
      title: 'Recap: what you have used so far',
      where: 'Steps 0 to 3',
      summary: 'The basis, diagram threads, data-bound tones, Chart, several values from one button, and note buttons on a diff (used again on this Changes tab).',
      how: 'The Playground\'s results are one templated item (pg-item) drawn over two lists, /tries and /rows: the same component serves your values and the lesson\'s cases.',
      file: 'recap.json',
      snippet: `{ "id": "pg-tries", "component": "Column", "children": { "path": "/tries", "componentId": "pg-item" } },
{ "id": "pg-rows",  "component": "Column", "children": { "path": "/rows",  "componentId": "pg-item" } }`,
      tryIt: 'Run a value in the Playground and see it appear above the lesson\'s cases, drawn by the same pg-item.',
    },
    {
      title: 'Showing work in progress: EmptyState loading',
      where: 'Playground: Run it',
      summary: 'A button press cannot change the panel by itself, so the agent answers in two messages: first one that switches on a loading state, then one with the result that switches it off.',
      how: 'pg-running is an EmptyState with variant "loading" (a spinner, a text and a detail) and visible bound to /running. When your roundtrip click arrives, my first message is updateDataModel { path: "/running", value: true }: the spinner appears within a second. Then I run your value, and the second message sets /tries to the new results and /running back to false. This is the general answer to "nothing happened after I clicked": acknowledge first, then do the slow part. EmptyState also has "empty" and "error" variants, and a footer for a Retry button.',
      file: 'tab-pg.json',
      snippet: `{ "id": "pg-running", "component": "EmptyState", "variant": "loading",
  "text": "Running in Neo4j…", "visible": { "path": "/running" } }

// my two replies to one click:
{ "updateDataModel": { "surfaceId": "neo4j-step-04", "path": "/running", "value": true } }
{ "updateDataModel": { "surfaceId": "neo4j-step-04", "path": "/running", "value": false } }   // after /tries`,
      tryIt: 'Pick "big integer", enter 9007199254740993 and press Run it. Watch the spinner, then the A2UI Inspector\'s Message log: two updateDataModel messages answer one click.',
    },
  ],

  dataModel: {
    checks: { tests: '72 tests pass with it (67 + 5 mapper tests)' },
    layers: 'flowchart LR\n  D(["Driver · one per process · a connection pool"]) -->|"opens per request"| S(["Session · short, never shared"])\n  S -->|"executeRead / executeWrite"| T(["Transaction function · retried on transient errors"])\n  T -->|"tx.run(cypher, params)"| Q(["Query · parameters as Neo4j types"])\n  Q -->|"records"| M(["Mappers · Integer → number, DATETIME → Date"])',
    points: [
      { title: 'Driver, session, transaction', text: 'The driver is a connection pool: one per process (driver.ts). A session is a short conversation, one per call and never shared between requests. A transaction is the unit of work inside it: all of it commits, or none.' },
      { title: 'Transaction functions retry', text: 'read() and write() use executeRead / executeWrite, which retry the whole function on transient errors (deadlocks, a cluster electing a new leader) for up to 30 seconds. So the function must be safe to run twice: no Telegram message or HTTP call inside it.' },
      { title: 'Integers are 64-bit', text: 'Neo4j stores integers in 64 bits; a JS number is exact only up to 2^53 - 1. The driver therefore returns Integer objects. Our ids are far below 2^53, so toNumber() is safe for them, and mappers.ts throws if it ever is not.' },
      { title: 'A JS number is a FLOAT', text: 'Sending { id: 7 } stores 7.0. Every integer parameter goes through int(). Equality still works (7 = 7.0 is true in Cypher), which is exactly why the mistake goes unnoticed until a value shows up as 7.0.' },
      { title: 'Store time in UTC', text: 'A Date sent with the driver\'s fromStandardDate() keeps the server\'s offset. fromDate() stores UTC instead, so the stored value does not depend on where the backend runs.' },
      { title: 'Bookmarks, in one sentence', text: 'Within a session, a read always sees the writes before it; across sessions on a cluster, the driver passes bookmarks to give the same guarantee. On our single server you will not notice them.' },
    ],
    rows: results.map(row),
    tries: tries.map(row),
    running: false,
    try: { kind: ['bigint'], value: '9007199254740993' },
    checklist: [
      { id: 'c0', text: 'Agent: write the module, check it on a real Neo4j, and turn it into this patch (done; 72 tests pass with it)', met: true },
      { id: 'c1', text: 'You: read the Concept tab', met: false },
      { id: 'c2', text: 'You: run at least one value of your own in the Playground', met: false },
      { id: 'c3', text: 'You: score 3 / 3 and ask for a review of your read() call', met: false },
      { id: 'c4', text: 'You: review the notes and apply the change; I run tsc and the tests', met: true },
    ],
    quiz1: [], quiz2: [], quiz3: [],
    exercise: { answer: '' },
    exerciseResult: {},
    changesResult: {"verdict": "Applied, and everything passes", "tone": "success", "text": "Changed 6 files: the new backend/src/neo4j/ module (driver.ts, tx.ts, mappers.ts, mappers.test.ts), index.ts (closes the driver on shutdown) and .env.example (NEO4J_* settings). Then: tsc passes; 72 / 72 tests pass (67 + the 5 mapper tests). Your Playground values were run again with the mappers in place, so their second line now shows what the mappers do. Nothing is committed."},
    diff: patch,
    notes,
  },
};
