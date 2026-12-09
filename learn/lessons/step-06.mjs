// Step 6 lesson: integer ids. The source of truth for the "neo4j-step-06" view.
// step-06/: change.patch (ids.ts, its tests, the sequence_name constraint), race.mjs (the race lab),
// runs.jsonl (one race per line, newest last), review.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'step-06');
const read = (f, d) => (fs.existsSync(path.join(DIR, f)) ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : d);
const patch = fs.readFileSync(path.join(DIR, 'change.patch'), 'utf8');
const runs = fs.existsSync(path.join(DIR, 'runs.jsonl'))
  ? fs.readFileSync(path.join(DIR, 'runs.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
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
  throw new Error(`step-06: "${needle}" not found in ${file}`);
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

const B = 'backend/src/neo4j';
const notes = [
  { id: 'n-stmt', path: `${B}/ids.ts`, needle: "'MERGE (s:Sequence {name: $name}) SET s.value = coalesce(s.value, 0) + 1 RETURN s.value AS value',", text: 'Read and write in **one** statement. The SET takes the node\'s write lock and holds it until the transaction ends, so the next writer waits and then sees the committed value. The race lab\'s safe mode is exactly this line.' },
  { id: 'n-elementid', path: `${B}/ids.ts`, needle: "own elementId() is not a stable public id", text: 'Neo4j\'s internal `elementId()` identifies a node only while it exists; ids of deleted nodes can be reused, and they change on export and import. The API and the frontend already use integer ids, so we keep generating those.' },
  { id: 'n-merge', path: `${B}/ids.ts`, needle: 'MERGE is only safe against two writers creating the same Sequence node', text: 'MERGE is "match, else create", and two writers can both miss and both create. The `sequence_name` uniqueness constraint makes the second wait on the constraint\'s index lock and then match the first one\'s node.' },
  { id: 'n-gaps', path: `${B}/ids.ts`, needle: 'a rollback undoes the', text: 'A Postgres sequence is deliberately outside transactions: fast, never blocks, but leaves gaps after rollbacks. Ours is inside the transaction: no gaps, but creators of the same label wait for each other. One of the tests checks the no-gaps part.' },
  { id: 'n-seed', path: `${B}/ids.ts`, needle: 'export async function ensureSequenceAtLeast(', text: 'For the data migration (step 14): after copying users with ids up to, say, 312 from Postgres, the User sequence must continue at 313. CASE never moves it backwards, so rerunning the migration is safe.' },
  { id: 'n-race', path: `${B}/ids.test.ts`, needle: "it('gives 50 concurrent writers 50 different ids, with no gaps'", text: 'The race, as a test: 50 writes started at once must get exactly 1 to 50. The read-then-write version fails it with duplicates, as the race lab shows.' },
  { id: 'n-schema', path: `${B}/schema.ts`, needle: "name: 'sequence_name'", text: 'One more line in step 5\'s list. Applying this step runs npm run neo4j:schema, which adds it to your Neo4j.' },
].map(({ needle, ...n }) => ({ ...n, line: lineOf(n.path, needle), author: 'Agent', ...(review[n.id] ?? {}) }));

const runItem = (r) => ({
  title: `${r.mode === 'safe' ? 'Safe' : 'Read, then write'} · ${r.writers} writers`,
  verdict: r.duplicates === 0 ? 'no duplicates' : `${r.duplicates} duplicates`,
  tone: r.duplicates === 0 ? 'success' : 'danger',
  text: `${r.distinct} distinct ids among ${r.writers} writers (${r.ids.slice(0, 12).join(', ')}${r.ids.length > 12 ? ', …' : ''}), in ${r.ms} ms.`,
});

export default {
  surfaceId: 'neo4j-step-06',
  userKeys: ['quiz1', 'quiz2', 'quiz3', 'exercise', 'checklist', 'race'],
  livePaths: [
    { path: '/race/writers', from: 'r-writers (Slider)' },
    { path: '/race/mode/0', from: 'r-mode (ChoicePicker)' },
    { path: '/exercise/answer', from: 'e-answer (TextField)' },
  ],
  tabs: [
    { title: 'Concept', child: 'tab-concept' },
    { title: 'Race lab', child: 'tab-race' },
    { title: 'Exercise', child: 'tab-ex' },
    { title: 'Changes', child: 'tab-changes' },
  ],
  components: [
    { id: 'root', component: 'Column', children: ['header', 'tabs'] },
    { id: 'header', component: 'Column', children: ['title', 'meta'] },
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 6 · Integer IDs' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-kind', 'b-tests'] },
    { id: 'b-step', component: 'Badge', text: 'Step 6 / 16', tone: 'accent' },
    { id: 'b-kind', component: 'Badge', text: 'New module, used from step 7', tone: 'neutral' },
    { id: 'b-tests', component: 'Badge', text: { path: '/checks/tests' }, tone: 'success' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-flow', 'c-points-h', 'c-points', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'Postgres hands out ids with serial columns. Neo4j has none, and its internal elementId() is not stable enough to show to the outside. So each label gets a counter node, (:Sequence {name: "User", value: 41}), and creating a node asks it for the next value inside the same write transaction. The interesting part is doing that safely when many requests create nodes at the same moment.' },
    { id: 'c-flow', component: 'Mermaid', title: 'Two writers asking for the next id (click a box to ask)', source: { path: '/flow' } },
    { id: 'c-points-h', component: 'Text', variant: 'h2', text: 'What to know' },
    { id: 'c-points', component: 'Column', align: 'stretch', children: { path: '/points', componentId: 'c-point' } },
    { id: 'c-point', component: 'Column', align: 'stretch', children: ['c-point-d', 'c-point-h', 'c-point-t'] },
    { id: 'c-point-d', component: 'Divider' },
    { id: 'c-point-h', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'c-point-t', component: 'Text', text: { path: 'text' } },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Race lab ──
    { id: 'tab-race', component: 'Column', align: 'stretch', children: ['r-intro', 'r-writers', 'r-mode', 'r-preview', 'r-run-row', 'r-running', 'r-chart', 'r-list'] },
    { id: 'r-intro', component: 'Text', text: 'Start many writers at the same moment, each in its own write transaction on your Neo4j, all asking one throwaway Sequence for the next id. Then count how many different ids they got. The sequence is deleted afterwards.' },
    { id: 'r-writers', component: 'Slider', label: 'Writers at once', min: 2, max: 100, steps: 98, value: { path: '/race/writers' } },
    {
      id: 'r-mode', component: 'ChoicePicker', label: 'How each writer takes its id', value: { path: '/race/mode' },
      options: [{ label: 'Safe: one statement (ids.ts)', value: 'safe' }, { label: 'Read, then write: two statements', value: 'naive' }],
    },
    {
      id: 'r-preview', component: 'Text', variant: 'h4',
      text: {
        call: 'formatString', args: {
          value: 'Starts ${n} ${w} at once. With no race, they get ids 1 to ${n}.',
          n: { call: 'round', args: { value: { path: '/race/writers' } } },
          w: { call: 'pluralize', args: { count: { call: 'round', args: { value: { path: '/race/writers' } } }, one: 'write transaction', other: 'write transactions' } },
        },
      },
    },
    { id: 'r-run-row', component: 'Row', justify: 'end', children: ['r-run'] },
    { id: 'r-run', component: 'Button', variant: 'primary', child: 'r-run-l', action: { event: { name: 'race', context: { writers: { path: '/race/writers' }, mode: { path: '/race/mode/0' } } } } },
    { id: 'r-run-l', component: 'Text', text: 'Start the race' },
    { id: 'r-running', component: 'EmptyState', variant: 'loading', text: 'Racing in Neo4j…', detail: 'All writers start at once; I count the ids they got.', visible: { path: '/running' } },
    {
      id: 'r-chart', component: 'Chart', variant: 'stackedBar', orientation: 'horizontal', title: 'Distinct ids and duplicates, per race (newest first)',
      rows: { path: '/chart' }, x: 'race', series: [{ key: 'distinct', title: 'distinct ids' }, { key: 'duplicates', title: 'duplicates' }],
      source: 'Measured on your Neo4j by learn/lessons/step-06/race.mjs.',
    },
    { id: 'r-list', component: 'Column', align: 'stretch', children: { path: '/runs', componentId: 'r-item' } },
    { id: 'r-item', component: 'Column', align: 'stretch', children: ['r-item-d', 'r-item-top', 'r-item-t'] },
    { id: 'r-item-d', component: 'Divider' },
    { id: 'r-item-top', component: 'Row', align: 'center', children: ['r-item-title', 'r-item-verdict'] },
    { id: 'r-item-title', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'r-item-verdict', component: 'Badge', tone: { path: 'tone' }, text: { path: 'verdict' } },
    { id: 'r-item-t', component: 'Text', text: { path: 'text' } },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Quick check (graded instantly)' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 3', s: { call: 'add', args: { values: [point(1, 'reused'), point(2, 'stale'), point(3, 'inside')] } } } },
    },
    ...quiz(1, '1. Why not use Neo4j\'s elementId(u) as the user\'s id in the API?',
      [{ label: 'It is too long', value: 'long' }, { label: 'It can be reused after a delete, and changes on export/import', value: 'reused' }, { label: 'It is a string', value: 'string' }, { label: 'It is slow to look up', value: 'slow' }],
      'reused',
      'Right. elementId() names a node only while it exists. An id that a deleted user had could later point at someone else, and the frontend already works with integer ids.',
      'Not quite. Length and type could be handled. The problem is stability: elementId() values can be reused after a node is deleted and change when data is exported and imported.'),
    ...quiz(2, '2. In the race lab\'s "read, then write" mode, all 10 writers got id 1. Why?',
      [{ label: 'Neo4j ran them one after another', value: 'serial' }, { label: 'Each read 0 before anyone wrote, then each wrote 0 + 1', value: 'stale' }, { label: 'The Sequence node was missing', value: 'missing' }, { label: 'The ids were cached', value: 'cache' }],
      'stale',
      'Right. Reading takes no lock, so all ten read 0. The writes did take turns on the lock, but each wrote the value it had read plus one: 1, ten times. A lost update.',
      'Not quite. The writes did queue on the node\'s lock, but each had already read 0 and wrote 0 + 1. Only a statement that reads and writes under the same lock (SET s.value = s.value + 1) avoids that.'),
    ...quiz(3, '3. A Postgres sequence leaves a gap when a transaction rolls back. Why does nextId() not?',
      [{ label: 'Neo4j retries the transaction', value: 'retry' }, { label: 'The increment is part of the caller\'s transaction', value: 'inside' }, { label: 'The test deletes the gaps', value: 'test' }, { label: 'It does leave gaps', value: 'gaps' }],
      'inside',
      'Right. The SET on the Sequence node commits or rolls back with the node being created. The price is that creators of the same label wait for each other; Postgres chose speed over gaplessness.',
      'Not quite. nextId() runs inside the caller\'s write transaction, so a rollback undoes the increment as well. Postgres sequences are deliberately non-transactional to avoid that waiting.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Use it (I review it)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'Write the TypeScript that creates a Game with the next Game id and a date, in one write() call, using nextId() and the mappers from step 4.' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your TypeScript', placeholder: 'await write(async (tx) => { … });', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'Take the id and create the node in the same transaction, so a failure undoes both. The id goes into Cypher through int(), the date through fromDate().' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 6, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Ask for a review' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'ids.ts (nextId and ensureSequenceAtLeast), its four tests, and the sequence_name constraint added to step 5\'s list. Apply it, and I also run npm run neo4j:schema.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 6 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch with git apply (checked first), run npm run neo4j:schema, then tsc and the unit tests. Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    {
      id: 'ch-diff', component: 'DiffView', title: 'Step 6: integer ids from Sequence nodes',
      diff: { path: '/diff' }, notes: { path: '/notes' }, noteEvent: 'reviewNote',
      noteActions: [
        { label: 'Makes sense', value: 'ok', done: '✓ Makes sense' },
        { label: 'Ask about this', value: 'ask', input: 'Your question about this line', done: 'Asked' },
      ],
    },
  ],

  a2uiLessons: [
    {
      title: 'Recap: steps 0 to 5',
      where: 'Earlier steps',
      summary: 'The basis, diagram threads, data-bound tones, Chart, several values from one button, note buttons, a loading state, and status cards in a Grid.',
      how: 'The race lab reuses the loading state from step 4 (r-running, visible while /running is true) and step 2\'s Chart, this time as a horizontal stacked bar: distinct ids plus duplicates always add up to the number of writers.',
      file: 'recap.json',
      snippet: `{ "id": "r-chart", "component": "Chart", "variant": "stackedBar", "orientation": "horizontal",
  "rows": { "path": "/chart" }, "x": "race", "series": [{ "key": "distinct" }, { "key": "duplicates" }] }`,
      tryIt: 'Run a safe and a naive race with the same number of writers and compare their bars.',
    },
    {
      title: 'A Slider and text computed from it',
      where: 'Race lab: Writers at once',
      summary: 'A Slider writes its number into the data model as you drag, and a Text computed from that number updates on every movement, with no message to the agent. Only the Start button sends anything.',
      how: 'r-writers has min 2, max 100 and value bound to /race/writers. r-preview\'s text is a formatString whose arguments are computed: round(/race/writers) for the number, and pluralize(count, one, other) to choose "write transaction" or "write transactions". steps: 98 (one per whole number between 2 and 100) makes it stop on whole numbers; without it, your first race arrived as 35.418 writers. The text still rounds, to be safe. The Start button\'s context reads /race/writers and /race/mode/0 at click time, so I receive exactly what you set. This is the "tool for the moment" pattern from Roer\'s catalog: inputs bound to the data model, computed text that answers as you move, and a Button only for the part that needs the agent.',
      file: 'tab-race.json',
      snippet: `{ "id": "r-writers", "component": "Slider", "min": 2, "max": 100, "value": { "path": "/race/writers" } },
{ "id": "r-preview", "component": "Text", "text": { "call": "formatString", "args": {
    "value": "Starts \${n} \${w} at once…",
    "n": { "call": "round", "args": { "value": { "path": "/race/writers" } } },
    "w": { "call": "pluralize", "args": { "count": …, "one": "write transaction", "other": "write transactions" } } } } }`,
      tryIt: 'Drag the slider and watch the line under it change, then check the A2UI Inspector: no message is logged until you press Start the race.',
    },
  ],

  dataModel: {
    checks: { tests: '82 tests pass with Neo4j (73 + 9 skipped without)' },
    flow: 'flowchart TB\n  subgraph S["Safe: read and write in one statement, under the node\'s lock"]\n    direction LR\n    S1(["A: SET value = value + 1 → 1, takes the lock"]) --> S2(["B waits for the lock"]) --> S3(["A commits"]) --> S4(["B: value + 1 → 2"])\n  end\n  subgraph N["Read, then write: no lock between the two statements"]\n    direction LR\n    N1(["A reads 0"]) --> N2(["B reads 0"]) --> N3(["A writes 0 + 1 = 1, commits"]) --> N4(["B writes 0 + 1 = 1: the same id"])\n  end\n  S ~~~ N',
    points: [
      { title: 'Why not elementId()', text: 'Neo4j\'s own elementId() identifies a node only while it exists: ids of deleted nodes can be reused, and they change on export and import. The API and the frontend already use integers, so we keep integers.' },
      { title: 'One Sequence node per label', text: '(:Sequence {name: "User", value: 41}). nextId(tx, "User") increments it and returns 42, inside the transaction that creates the user.' },
      { title: 'One statement, one lock', text: 'SET takes the node\'s write lock until commit. Concurrent writers queue on it and each sees the value the previous one committed. Reading first and writing value + 1 afterwards lets two writers read the same value.' },
      { title: 'MERGE needs the constraint', text: 'MERGE is "match, else create". Two writers can both miss a new sequence and both create it; the sequence_name uniqueness constraint makes the second wait and then match.' },
      { title: 'No gaps, at the cost of waiting', text: 'Because the increment is part of the transaction, a rollback undoes it. Postgres sequences are outside transactions: no waiting, but gaps. Here, everyone creating a User waits for the previous creator to commit; at this app\'s pace, a few milliseconds.' },
      { title: 'Continuing from Postgres', text: 'ensureSequenceAtLeast(tx, "User", 312) is for the data migration (step 14): new users after the move get 313 and up.' },
    ],
    race: { writers: 20, mode: ['naive'] },
    running: false,
    runs: [...runs].reverse().map(runItem),
    chart: [...runs].reverse().map((r, i) => ({ race: `#${runs.length - i} ${r.mode === 'safe' ? 'safe' : 'read+write'} ×${r.writers}`, distinct: r.distinct, duplicates: r.duplicates })),
    checklist: [
      { id: 'c0', text: 'Agent: write ids.ts and its tests, check them against your Neo4j, and turn them into this patch (done)', met: true },
      { id: 'c1', text: 'You: run a race in each mode, with the same number of writers', met: true },
      { id: 'c2', text: 'You: score 3 / 3 and ask for a review of your Game creation', met: false },
      { id: 'c3', text: 'You: review the notes and apply the change', met: true },
    ],
    quiz1: [], quiz2: [], quiz3: [],
    exercise: { answer: '' },
    exerciseResult: {},
    changesResult: {"verdict": "Applied, and everything passes", "tone": "success", "text": "Changed 3 files: the new ids.ts (nextId, ensureSequenceAtLeast), ids.test.ts (4 tests, including 50 concurrent writers) and schema.ts (the sequence_name constraint). Then: npm run neo4j:schema added sequence_name to your Neo4j (14 items now); tsc passes; 82 / 82 tests pass. Nothing is committed."},
    diff: patch,
    notes,
  },
};
