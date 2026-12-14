// Step 8 lesson: auth sessions. The source of truth for the "neo4j-step-08" view.
// step-08/: change.patch (the port, both implementations, the contract and its tests, the rewired route),
// purge.mjs (the same deletion on both databases, rolled back), review.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'step-08');
const read = (f, d) => (fs.existsSync(path.join(DIR, f)) ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : d);
const patch = fs.readFileSync(path.join(DIR, 'change.patch'), 'utf8');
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
    line += 1;
    if (l.slice(1).includes(needle)) return line;
  }
  throw new Error(`step-08: "${needle}" not found in ${file}`);
}

const R = 'backend/src/repositories';
const notes = [
  { id: 'n-port', path: `${R}/authSessionRepository.ts`, needle: 'export interface AuthSessionRepository {', text: 'The port: one method per thing routes/auth.ts asks of session storage. The types are storage-neutral like the users port, so no driver or Drizzle type leaks to callers.' },
  { id: 'n-standalone', path: `${R}/neo4j/neo4jAuthSessionRepository.ts`, needle: 'A session is a (:AuthSession) node and nothing else', text: 'The first repository whose node has no relationships: no BLOCKED_BY, no LEVEL_SET_BY, nothing to OPTIONAL MATCH. The UUID is a string property with the uniqueness constraint from step 5 — no integer sequence (step 6 is for the areas with integer ids).' },
  { id: 'n-delete', path: `${R}/neo4j/neo4jAuthSessionRepository.ts`, needle: 'DELETE s', text: 'DELETE, not DETACH DELETE: a session has no relationships, so there is nothing to detach and DELETE cannot leave orphans. DETACH DELETE first deletes the node\'s relationships and then the node — the habit to reach for when a node might have links (steps 10–12 have them).' },
  { id: 'n-age', path: `${R}/authSessionRepository.ts`, needle: 'deleteOlderThan(phoneNumber: string, before: Date): Promise<number>', text: 'The repository takes an absolute cutoff: the routes compute "two hours ago" themselves, as they always did. The Cypher alternative is to compute the age in the query — datetime() - duration({minutes: 10}) — which is what the Exercise tab\'s form demonstrates.' },
  { id: 'n-null', path: `${R}/neo4j/neo4jAuthSessionRepository.ts`, needle: 'SET s.authCode = null', text: 'Erasing the code is SET to null, which in Neo4j removes the property (step 7\'s rule): the session stays, the code is gone, and reading it back gives null because the codec turns an absent property into null.' },
  { id: 'n-contract', path: `${R}/authSessionRepository.contract.ts`, needle: 'export function authSessionRepositoryContract(h: ContractHarness) {', text: 'One suite, written once, run against both implementations — and the sessions are aged on purpose (create() takes a createdAt), because every interesting question here is about time: the rate-limit window, the resend cooldown, deleting by age.' },
  { id: 'n-count', path: `${R}/postgres/pgAuthSessionRepository.ts`, needle: 'Number(rows[0]?.cnt ?? 0)', text: 'The contract caught a real bug: node-postgres returns count(*) as a string (\'1\', not 1). The old route compared with >= and never noticed; strictEqual in the contract did. Same story as step 7\'s LIKE wildcards: comparing the two implementations finds what one alone hides.' },
].map(({ needle, ...n }) => ({ ...n, line: lineOf(n.path, needle), author: 'Agent', ...(review[n.id] ?? {}) }));

/** Ten minutes ago, in the shape a DateTimeInput holds: the exercise's "older than 10 minutes", as a cutoff. */
const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();

export default {
  surfaceId: 'neo4j-step-08',
  userKeys: ['purge', 'checklist'],
  livePaths: [
    { path: '/purge/before', from: 'p-before (DateTimeInput)' },
    { path: '/purge/onlyUnused', from: 'p-only (CheckBox)' },
  ],
  tabs: [
    { title: 'Concept', child: 'tab-concept' },
    { title: 'Exercise', child: 'tab-ex' },
    { title: 'Changes', child: 'tab-changes' },
  ],
  components: [
    { id: 'root', component: 'Column', children: ['header', 'tabs'] },
    { id: 'header', component: 'Column', children: ['title', 'meta'] },
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 8 · Auth sessions' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-contract', 'b-tests'] },
    { id: 'b-step', component: 'Badge', text: 'Step 8 / 16', tone: 'accent' },
    { id: 'b-contract', component: 'Badge', text: 'Same contract, both databases: 8 / 8 each', tone: 'success' },
    { id: 'b-tests', component: 'Badge', text: { path: '/checks/tests' }, tone: 'success' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-shape-h', 'c-neo', 'c-neo-note', 'c-div', 'c-points-h', 'c-points', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'A phone login in progress: a session node from /auth/start to /auth/create-user. The first repository whose node has no relationships — and the first whose interesting questions are all about time: the rate-limit window, the resend cooldown, deleting by age. One contract suite, aged on purpose, runs against both databases.' },
    { id: 'c-shape-h', component: 'Text', variant: 'h2', text: 'One session, in each database' },
    { id: 'c-neo', component: 'Mermaid', title: 'The session node (click it to ask)', source: { path: '/neoShape' }, notes: { path: '/neoNotes' }, commentEvent: 'sessionComment' },
    { id: 'c-neo-note', component: 'Text', variant: 'caption', text: 'In Postgres: one row in auth_sessions. In Neo4j: one node, no links. The two columns that were integers in other areas (user ids) are a UUID string here — no sequence needed.' },
    { id: 'c-div', component: 'Divider' },
    { id: 'c-points-h', component: 'Text', variant: 'h2', text: 'What to know' },
    { id: 'c-points', component: 'Column', align: 'stretch', children: { path: '/points', componentId: 'c-point' } },
    { id: 'c-point', component: 'Column', align: 'stretch', children: ['c-point-d', 'c-point-h', 'c-point-t'] },
    { id: 'c-point-d', component: 'Divider' },
    { id: 'c-point-h', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'c-point-t', component: 'Text', text: { path: 'text' } },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-intro', 'p-before', 'p-only', 'p-row', 'p-running', 'p-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Delete old sessions (I run it)' },
    { id: 'e-intro', component: 'Text', text: 'Set a cutoff and whether to delete only sessions whose code is already used, then press the button. I run the deletion on both databases over the same six sample sessions (ages 2 minutes to 2 hours, two with the code erased), each in a transaction that is rolled back, and report what went on each. The default cutoff is ten minutes ago: the exercise from the plan.' },
    { id: 'p-before', component: 'DateTimeInput', label: 'Delete sessions created before', value: { path: '/purge/before' } },
    { id: 'p-only', component: 'CheckBox', label: 'Only sessions whose code is already used', checked: { path: '/purge/onlyUnused' } },
    { id: 'p-row', component: 'Row', justify: 'end', children: ['p-run'] },
    { id: 'p-run', component: 'Button', variant: 'primary', child: 'p-run-l', action: { event: { name: 'purgeSessions', context: { before: { path: '/purge/before' }, onlyUnused: { path: '/purge/onlyUnused' } } } } },
    { id: 'p-run-l', component: 'Text', text: 'Delete and count' },
    { id: 'p-running', component: 'EmptyState', variant: 'loading', text: 'Deleting on both databases…', visible: { path: '/running' } },
    {
      id: 'p-result', component: 'Column', align: 'start', children: ['p-result-b', 'p-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/purgeResult/verdict' } } },
    },
    { id: 'p-result-b', component: 'Badge', tone: { path: '/purgeResult/tone' }, text: { path: '/purgeResult/verdict' } },
    { id: 'p-result-t', component: 'Text', text: { path: '/purgeResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'The port, its Postgres and Neo4j implementations, the contract and the test file that runs it twice, and routes/auth.ts rewired to the port (the users-table queries in that file stay on Drizzle until UserRepository grows those methods — D1). The patch is already in the working tree: Apply will say so. tsc is clean and 117/117 tests pass, the contract 8/8 on each database.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 8 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch with git apply (checked first), then run tsc and the unit tests. Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    {
      id: 'ch-diff', component: 'DiffView', title: 'Step 8: AuthSessionRepository on both databases',
      diff: { path: '/diff' }, notes: { path: '/notes' }, noteEvent: 'reviewNote',
      noteActions: [
        { label: 'Makes sense', value: 'ok', done: '✓ Makes sense' },
        { label: 'Ask about this', value: 'ask', input: 'Your question about this line', done: 'Asked' },
      ],
    },
  ],

  a2uiLessons: [
    {
      title: 'A form that sends two values',
      where: 'Exercise tab',
      summary: 'DateTimeInput and CheckBox bound to the data model; one Button whose context reads both at click time.',
      how: 'p-before is a DateTimeInput with value bound to /purge/before and p-only a CheckBox with checked bound to /purge/onlyUnused: your edits go into the data model through two-way binding, and the Button\'s context reads both paths at click time, so I receive exactly what you set — no message is sent while you move the controls. The reply follows the step 4 pattern: /running on (the spinner), then the outcome at /purgeResult, /running off. This is the "tool for the moment" pattern: inputs bound to the data model, a Button only for the part that needs the agent.',
      file: 'tab-ex.json',
      snippet: `{ "id": "p-run", "component": "Button", "variant": "primary", "child": "p-run-l",
  "action": { "event": { "name": "purgeSessions",
    "context": { "before": { "path": "/purge/before" }, "onlyUnused": { "path": "/purge/onlyUnused" } } } } }`,
      tryIt: 'Move the cutoff to an hour ago, tick "only sessions whose code is already used", press the button, and watch the A2UI Inspector\'s Message log: one purgeSessions action with both values, then an updateDataModel at /purgeResult.',
    },
  ],

  dataModel: {
    checks: { tests: '117 tests pass with Neo4j (91 + 26 skipped without)' },
    neoShape: 'flowchart LR\n  S(["AuthSession · a UUID · a phone · a code · no relationships"])',
    neoNotes: [],
    points: [
      { title: 'A node with no relationships', text: 'The first repository whose node stands alone: nothing points at a session and a session points at nothing. No OPTIONAL MATCH, no traversals — and DELETE can never leave orphans.' },
      { title: 'UUIDs need no sequence', text: 'Step 6\'s Sequence counter exists because Neo4j has no serial. A session\'s id is a UUID from the app (randomUUID), stored as a string property under the uniqueness constraint from step 5 — no counter node at all.' },
      { title: 'DELETE is enough; DETACH DELETE is the habit', text: 'With no relationships, DELETE cannot orphan anything. DETACH DELETE first deletes the node\'s relationships, then the node — the thing to reach for when a node might have links (registrations and payments do, steps 10–12).' },
      { title: 'Age: a cutoff, computed either side', text: '"Older than 10 minutes" is a point in time: the routes (and the repository) compute it in code, Cypher computes it in the query with datetime() - duration({minutes: 10}). Same instant, either way; the Exercise tab shows the query side.' },
      { title: 'Erasing a code: SET x = null', text: 'Neo4j stores no nulls: setting authCode to null removes the property. The session stays, the code is gone, and reading it back gives null because the codec turns an absent property into null.' },
      { title: 'The contract caught a string', text: 'node-postgres returns count(*) as a string (\'1\', not 1); the old route compared with >= and never noticed. strictEqual in the contract caught it — the same story as step 7\'s LIKE wildcards.' },
    ],
    checklist: [
      { id: 'c0', text: 'Agent: the port, both implementations, the contract on both databases, and routes/auth.ts rewired (done)', met: true },
      { id: 'c1', text: 'You: play with the purge form on the Exercise tab', met: false },
      { id: 'c2', text: 'You: review the notes on the Changes tab', met: false },
    ],
    purge: { before: tenMinutesAgo, onlyUnused: false },
    running: false,
    purgeResult: {},
    diff: patch,
    notes,
  },
};