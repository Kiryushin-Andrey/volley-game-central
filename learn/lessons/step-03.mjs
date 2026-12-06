// Step 3 lesson: the repository seam. The source of truth for the "neo4j-step-03" view.
// The Changes patch is step-03/change.patch (made by doing the refactor, testing it, and taking git diff).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const patch = fs.readFileSync(path.join(HERE, 'step-03', 'change.patch'), 'utf8');
const state = fs.existsSync(path.join(HERE, 'step-03', 'review.json')) ? JSON.parse(fs.readFileSync(path.join(HERE, 'step-03', 'review.json'), 'utf8')) : {};

/** The new-file line number of the first added or context line containing `needle`, in `file`'s part of the patch. */
function lineOf(file, needle) {
  let inFile = false;
  let line = 0;
  for (const l of patch.split('\n')) {
    if (l.startsWith('diff --git ')) { inFile = l.endsWith(` b/${file}`); continue; }
    if (!inFile) continue;
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
    if (h) { line = Number(h[1]) - 1; continue; }
    if (l.startsWith('-') || l.startsWith('---') || l.startsWith('+++')) continue;
    if (l.startsWith('+') || l.startsWith(' ')) {
      line++;
      if (l.includes(needle)) return line;
    }
  }
  throw new Error(`step-03: "${needle}" not found in ${file}`);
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
const reviewNotes = [
  { id: 'n-user', path: `${B}/repositories/userRepository.ts`, needle: 'export interface User {', text: 'A **storage-neutral** `User`: plain fields, no Drizzle `InferSelectModel`. The Neo4j repository (step 7) has to produce a `User` without knowing anything about Postgres, so the port cannot be defined in terms of a Postgres table.' },
  { id: 'n-port', path: `${B}/repositories/userRepository.ts`, needle: 'export interface UserRepository {', text: 'One method per **use case**, grouped by the file that needs it, not generic `get` / `update`. That is D1: each implementation answers a whole question natively (SQL joins here, traversals in Neo4j), so nothing above it has to join across stores.' },
  { id: 'n-guard', path: `${B}/repositories/postgres/pgUserRepository.ts`, needle: 'const userMatchesRow', text: 'A **compile-time guard**: if someone adds a column to `users` (or a field to `User`) and forgets the other, this line stops compiling. It costs nothing at run time.' },
  { id: 'n-search', path: `${B}/repositories/postgres/pgUserRepository.ts`, needle: 'const searchTerm', text: '`%…%` and `ILIKE` are Postgres syntax, so they moved **into the adapter**. The route now passes the plain text; the Neo4j version will do `toLower(u.displayName) CONTAINS toLower($q)`.' },
  { id: 'n-switch', path: `${B}/repositories/index.ts`, needle: "if (storage !== 'postgres')", text: 'The **one switch** (D1). Until a Neo4j implementation exists, `STORAGE=neo4j` stops the backend at startup with a clear message, instead of half-working.' },
  { id: 'n-auth', path: `${B}/middleware/auth.ts`, needle: 'export type AuthUserStore = Pick<UserRepository', text: 'The seam **already existed** here: `AuthUserStore` was a port and `dbAuthUserStore` its Postgres adapter, which is why `auth.test.ts` can sign users in with a fake store. It is now simply the sign-in part of `UserRepository`, and the test did not change.' },
  { id: 'n-rename', path: `${B}/routes/users.ts`, needle: 'userRepository.updateDisplayName', text: 'One `UPDATE … RETURNING` instead of an update followed by a second `SELECT`. The response is the same; the route lost a round trip and its `as any`.' },
  { id: 'n-levels', path: `${B}/routes/playerLevels.ts`, needle: 'userRepository.listWithPlayerLevels', text: 'The self-join (`alias(users, \'levelSetter\')`, to get the name of whoever set the level) moved into the adapter. In Neo4j it becomes a `LEVEL_SET_BY` relationship: `OPTIONAL MATCH (u)-[:LEVEL_SET_BY]->(setter)`.' },
].map(({ needle, ...n }) => ({ ...n, line: lineOf(n.path, needle), author: 'Agent', ...(state[n.id] ?? {}) }));

export default {
  surfaceId: 'neo4j-step-03',
  userKeys: ['quiz1', 'quiz2', 'quiz3', 'exercise', 'checklist'],
  livePaths: [
    { path: '/quiz1/0', from: 'quiz1 (ChoicePicker)' },
    { path: '/quiz2/0', from: 'quiz2 (ChoicePicker)' },
    { path: '/quiz3/0', from: 'quiz3 (ChoicePicker)' },
    { path: '/exercise/answer', from: 'e-answer (TextField)' },
  ],
  tabs: [
    { title: 'Concept', child: 'tab-concept' },
    { title: 'Mapping', child: 'tab-map' },
    { title: 'Exercise', child: 'tab-ex' },
    { title: 'Changes', child: 'tab-changes' },
  ],
  components: [
    { id: 'root', component: 'Column', children: ['header', 'tabs'] },
    { id: 'header', component: 'Column', children: ['title', 'meta'] },
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 3 · The repository seam' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-kind', 'b-tsc', 'b-tests'] },
    { id: 'b-step', component: 'Badge', text: 'Step 3 / 16', tone: 'accent' },
    { id: 'b-kind', component: 'Badge', text: 'Refactor: no behaviour change', tone: 'neutral' },
    { id: 'b-tsc', component: 'Badge', text: { path: '/checks/tsc' }, tone: 'success' },
    { id: 'b-tests', component: 'Badge', text: { path: '/checks/tests' }, tone: 'success' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-flow', 'c-points-h', 'c-points', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'A migration starts with a seam: one place where the code asks for data, so that what answers can be swapped. This step makes every users query in four files go through a UserRepository interface, still answered by Postgres. Nothing the app does changes: the same 67 tests pass before and after. Step 7 adds the Neo4j answer behind the same interface.' },
    { id: 'c-flow', component: 'Mermaid', title: 'Who talks to the database, before and after (click a node to ask)', source: { path: '/flow' }, notes: { path: '/flowNotes' }, commentEvent: 'flowComment' },
    { id: 'c-points-h', component: 'Text', variant: 'h2', text: 'What to notice' },
    { id: 'c-points', component: 'Column', align: 'stretch', children: { path: '/points', componentId: 'c-point' } },
    { id: 'c-point', component: 'Column', align: 'stretch', children: ['c-point-d', 'c-point-h', 'c-point-t'] },
    { id: 'c-point-d', component: 'Divider' },
    { id: 'c-point-h', component: 'Text', variant: 'h4', text: { path: 'title' } },
    { id: 'c-point-t', component: 'Text', text: { path: 'text' } },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Mapping ──
    { id: 'tab-map', component: 'Column', align: 'stretch', children: ['m-intro', 'm-list'] },
    { id: 'm-intro', component: 'Text', text: 'Every query the four files ran themselves, and the repository method that runs it now.' },
    { id: 'm-list', component: 'Column', align: 'stretch', children: { path: '/calls', componentId: 'm-item' } },
    { id: 'm-item', component: 'Column', align: 'stretch', children: ['m-div', 'm-top', 'm-before', 'm-why'] },
    { id: 'm-div', component: 'Divider' },
    { id: 'm-top', component: 'Row', align: 'center', children: ['m-method', 'm-file'] },
    { id: 'm-method', component: 'Text', variant: 'h3', text: { path: 'method' } },
    { id: 'm-file', component: 'Badge', text: { path: 'file' } },
    { id: 'm-before', component: 'Text', variant: 'h5', text: { path: 'before' } },
    { id: 'm-why', component: 'Text', text: { path: 'why' } },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Quick check (graded instantly)' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 3', s: { call: 'add', args: { values: [point(1, 'syntax'), point(2, 'nothing'), point(3, 'later')] } } } },
    },
    ...quiz(1, '1. Why does search(query) take the plain text, instead of the route building \'%anna%\'?',
      [{ label: '% and ILIKE are Postgres syntax', value: 'syntax' }, { label: 'It is faster', value: 'faster' }, { label: 'To prevent SQL injection', value: 'injection' }, { label: 'No real reason', value: 'none' }],
      'syntax',
      'Right. How to match a substring is the storage\'s business: Postgres uses ILIKE with %, Neo4j will use toLower(…) CONTAINS. The port speaks in the app\'s terms.',
      'Not quite. Drizzle already passes the value as a parameter, so injection was never the issue. The point is that % and ILIKE are Postgres syntax, which must not leak into a route that will also run on Neo4j.'),
    ...quiz(2, '2. middleware/auth.test.ts signs users in with a fake store. What did this step change in it?',
      [{ label: 'Nothing: it already used the port', value: 'nothing' }, { label: 'It now needs a database', value: 'db' }, { label: 'It was rewritten for the repository', value: 'rewritten' }, { label: 'It now tests Neo4j', value: 'neo4j' }],
      'nothing',
      'Right. AuthUserStore was already a port with a fake in the test. It became the sign-in part of UserRepository (a Pick of four methods), so the fake still fits it exactly.',
      'Not quite. The test did not change at all: it already depended on the AuthUserStore port, which is now Pick<UserRepository, …> with the same four methods. That is the payoff of a seam.'),
    ...quiz(3, '3. routes/games.ts still joins users with registrations in one SQL query. When does that move?',
      [{ label: 'Now, in this step', value: 'now' }, { label: 'When registrations move (step 10), as one use-case method', value: 'later' }, { label: 'In step 7, with the users', value: 'step7' }, { label: 'Never', value: 'never' }],
      'later',
      'Right. A join belongs to the use case it serves. The roster query moves in step 10 as one method (rosterForGame) that returns registrations with names; the Neo4j version walks REGISTERED_BY.',
      'Not quite. Moving it now would mean either a cross-store join or loading users one by one. By D1 it moves with its use case, registrations, in step 10.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Design a method (I review it)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'The admin page wants every user blocked by a given admin, most recently blocked first. Write the UserRepository method signature you would add (name, parameters, return type), and say which route would call it.' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your method signature and caller', placeholder: 'listBlockedBy(…): Promise<…>', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'Name it after the question, not the table. Think about what the page shows (a full User, or a smaller shape like UserSearchResult?) and what "most recently blocked" needs that the users table does not record yet.' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 3, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Ask for a review' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'The refactor: 3 new files (the port, the Postgres adapter, the switch) and 4 rewired ones. Each note has buttons: say a line makes sense, or ask about it, and I answer under the note. Apply it when you are happy; I then run the type check and the tests.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 3 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch with git apply (checked first, so nothing changes if it does not fit), then run tsc and the unit tests. Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    {
      id: 'ch-diff', component: 'DiffView', title: 'Step 3: UserRepository, a Postgres adapter, and four rewired files',
      diff: { path: '/diff' }, notes: { path: '/notes' }, noteEvent: 'reviewNote',
      noteActions: [
        { label: 'Makes sense', value: 'ok', done: '✓ Makes sense' },
        { label: 'Ask about this', value: 'ask', input: 'Your question about this line', done: 'Asked' },
      ],
    },
  ],

  a2uiLessons: [
    {
      title: 'Recap: steps 0 to 2',
      where: 'Earlier steps',
      summary: 'The basis (surfaces, flat list, bindings, templates, updates, actions, toggles), diagram threads, data-bound tones, Chart, and one button sending several values.',
      how: 'This lesson\'s Mapping list is a template like step 1\'s, the badges in the header read the measured checks from /checks, and the flow diagram takes comments like every diagram does.',
      file: 'recap.json',
      snippet: `{ "id": "b-tests", "component": "Badge", "text": { "path": "/checks/tests" }, "tone": "success" }`,
      tryIt: 'In the A2UI Inspector, open neo4j-step-03\'s Data model and find /checks: that is what the green header pills show.',
    },
    {
      title: 'Answers on a diff: note buttons',
      where: 'Changes: the notes on the refactor',
      summary: 'A DiffView can give each note buttons. Pressing one sends an event to the agent with the note\'s id and the chosen action; an action with input asks for words first. Your answer stays shown in place of the buttons once the agent records it.',
      how: 'noteActions: [{ label: "Makes sense", value: "ok", done: "✓ Makes sense" }, { label: "Ask about this", value: "ask", input: "Your question…" }] gives every note with an id those two buttons. A press arrives as the event named by noteEvent (here reviewNote) with { id, path, line, side, action, text }; action is the button\'s value, or "" when you take an answer back. As with checklists and diagram comments, the panel shows your answer at once but does not store it. I set the note\'s state (and answer, for a question) in /notes and send it back; a note with a state shows its done text instead of the buttons. For a question I also add my reply to the note\'s replies. A note can carry its own actions to override noteActions, so one diff can offer different buttons on different lines.',
      file: 'tab-changes.json',
      snippet: `{ "id": "ch-diff", "component": "DiffView", "diff": { "path": "/diff" }, "notes": { "path": "/notes" },
  "noteEvent": "reviewNote",
  "noteActions": [
    { "label": "Makes sense", "value": "ok", "done": "✓ Makes sense" },
    { "label": "Ask about this", "value": "ask", "input": "Your question about this line", "done": "Asked" } ] }`,
      tryIt: 'On the Changes tab, press Makes sense on one note and Ask about this on another. Watch both reviewNote events arrive in the A2UI Inspector\'s Message log, then the notes change state.',
    },
  ],

  dataModel: {
    checks: { tsc: 'tsc ✓ before and after', tests: '67 / 67 tests pass, before and after' },
    flow: 'flowchart TB\n  subgraph Before["Before: each route talks to Postgres itself"]\n    direction LR\n    R1(["routes/users.ts · usersAdmin.ts · playerLevels.ts"]) -->|"Drizzle queries"| PG1[("PostgreSQL")]\n    M1(["middleware/auth.ts"]) -->|"dbAuthUserStore"| PG1\n  end\n  subgraph After["After: one port, one adapter per storage"]\n    direction LR\n    R2(["routes + middleware/auth.ts"]) -->|"userRepository"| P(["UserRepository (port)"])\n    P -->|"STORAGE=postgres"| A1(["pgUserRepository"]) --> PG2[("PostgreSQL")]\n    P -.->|"STORAGE=neo4j · step 7"| A2(["neo4jUserRepository"]) -.-> N[("Neo4j")]\n  end\n  Before ~~~ After',
    flowNotes: [],
    points: [
      { title: 'The seam was already there for sign-in', text: 'middleware/auth.ts had a port (AuthUserStore) with a Postgres adapter (dbAuthUserStore), and its tests used a fake. This step generalises that pattern to all user storage, and the auth tests pass untouched.' },
      { title: 'Use cases, not CRUD', text: 'The interface has search, block, setPlayerLevel, listWithPlayerLevels: one method per thing the app needs. Each implementation can then answer it natively. A generic update(id, fields) would push storage details back into the routes.' },
      { title: 'Storage-neutral types', text: 'User is a plain interface, not the Drizzle row type; a compile-time check keeps it equal to the row while Postgres is the only store. The Express req.user type still uses the row type; it changes when Drizzle goes (step 15).' },
      { title: 'One switch, refusing what is missing', text: 'repositories/index.ts reads STORAGE. Only postgres works for now; neo4j stops the backend with a message pointing at step 7, rather than failing on the first users query.' },
      { title: 'What did not move', text: 'Queries that join users with games, registrations or admins (routes/games.ts, gamesAdmin.ts, gameAdministrators.ts, priorityPlayers.ts, telegramService.ts…) stay as they are. Each moves with its own area, as a use-case method (D1).' },
    ],
    calls: [
      { method: 'findById · findByTelegramId · updateTelegramProfile · insertTelegramUser', file: 'middleware/auth.ts', before: 'dbAuthUserStore: four Drizzle queries in the middleware file', why: 'The existing port, AuthUserStore, is now Pick<UserRepository, …> of these four. The middleware gets userRepository instead of dbAuthUserStore.' },
      { method: 'findById + updateDisplayName', file: 'routes/users.ts · PUT /me', before: 'select the user, update displayName and prevDisplayNames, select the user again', why: 'The history logic (keep 5 earlier names) stays in the route: it is a business rule. Storage is one UPDATE … RETURNING.' },
      { method: 'findByTelegramId', file: 'routes/users.ts · GET /:telegramId', before: 'select from users where telegram_id = …', why: 'The same query the sign-in uses.' },
      { method: 'findById', file: 'routes/users.ts · GET /id/:userId, usersAdmin.ts · GET /id/:userId and payment-reminder', before: 'select from users where id = … (three places)', why: 'Three copies of one query become one method.' },
      { method: 'search', file: 'routes/usersAdmin.ts · GET /search', before: 'ILIKE \'%q%\' on display_name or telegram_username', why: 'The route passes the plain text; % and ILIKE stay in the Postgres adapter.' },
      { method: 'block · unblock', file: 'routes/usersAdmin.ts · POST/DELETE /id/:userId/block', before: 'update users set block_reason, blocked_by_id … returning', why: 'In Neo4j, blocked_by_id becomes a BLOCKED_BY relationship (ADR 1); the route will not notice.' },
      { method: 'listWithPlayerLevels · findWithPlayerLevel', file: 'routes/playerLevels.ts · GET /users, GET /users/:userId', before: 'users left-joined to itself (alias levelSetter) for the setter\'s name', why: 'The self-join is storage detail. In Neo4j: OPTIONAL MATCH (u)-[:LEVEL_SET_BY]->(setter).' },
      { method: 'setPlayerLevel', file: 'routes/playerLevels.ts · PATCH /users/:userId', before: 'update users set player_level, player_level_set_by_id, player_level_set_at', why: 'Who set it and when become a LEVEL_SET_BY {at} relationship in Neo4j.' },
    ],
    checklist: [
      { id: 'c0', text: 'Agent: do the refactor, check that tsc and all 67 tests pass, and turn it into this patch (done)', met: true },
      { id: 'c1', text: 'You: read the Concept and Mapping tabs', met: true },
      { id: 'c2', text: 'You: review the notes on the Changes tab (Makes sense, or ask)', met: false },
      { id: 'c3', text: 'You: score 3 / 3 and ask for a review of your method design', met: false },
      { id: 'c4', text: 'You: apply the refactor; I run tsc and the tests again', met: true },
    ],
    quiz1: [], quiz2: [], quiz3: [],
    exercise: { answer: '' },
    exerciseResult: {"verdict": "Good start: four things to sharpen", "tone": "warning", "text": "A good start: listBlockedBy is named after the question, not the table, and it returns a list. Four things to sharpen. 1) Types: TypeScript's string type is lowercase (String is the wrapper object), and ids in this codebase are numbers (users.id, blocked_by_id), so: adminId: number. Calling the parameter adminId also says whose id it is. 2) \"Most recently blocked first\" cannot be done yet: the users table records who blocked someone (blocked_by_id) but not when. The method needs a blockedAt to sort by, so this feature means a new column in Postgres; in Neo4j it is a property of the link, (:User)-[:BLOCKED_BY {at}]->(:User), as ADR 1 rule 6 says (a fact about a link lives on the relationship). 3) Return shape: a full User carries phone numbers and player levels; a list page usually needs less, e.g. UserSearchResult plus blockReason and blockedAt. A narrower type keeps both implementations honest about what they must fetch. 4) The caller: routes/usersAdmin.ts, the admin user routes, e.g. GET /users/admin/blocked-by/:adminId. Put together: listBlockedBy(adminId: number): Promise<Array<UserSearchResult & { blockedAt: Date }>>, called from routes/usersAdmin.ts."},
    changesResult: {"verdict": "Applied, and everything still passes", "tone": "success", "text": "Changed 7 files on learn/neo4j-migration: 3 new (repositories/userRepository.ts, postgres/pgUserRepository.ts, repositories/index.ts) and 4 rewired. Then: tsc passes; 67 / 67 tests pass, the same as before the refactor; STORAGE=neo4j stops startup with \"only postgres is implemented so far … from step 7\". On the way, the project's Postgres moved to port 15432: another project's container took 5433, so the first test run reached the wrong database. Nothing is committed."},
    diff: patch,
    notes: reviewNotes,
  },
};
