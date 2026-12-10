// Step 1 lesson: the modelling workshop. The source of truth for the "neo4j-step-01" view.
// The Generative UI tab is added by ../a2ui.mjs. The Changes patch is built from step-01/ (the planned ADR).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ADR_PATH = 'docs/adr/0001-neo4j-graph-model.md';
const adr = fs.readFileSync(path.join(HERE, 'step-01', '0001-neo4j-graph-model.md'), 'utf8');

/** A git patch that adds `file` with `text`. */
function newFileDiff(file, text) {
  const lines = text.replace(/\n$/, '').split('\n');
  return `diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}\n`;
}
const adrLine = (needle) => adr.split('\n').findIndex((l) => l.includes(needle)) + 1;

const quiz = (n, label, options, correct, right, wrong) => [
  { id: `quiz${n}`, component: 'ChoicePicker', label, displayStyle: 'chips', value: { path: `/quiz${n}` }, options },
  {
    id: `quiz${n}-fb`, component: 'Text',
    visible: { call: 'isSet', args: { value: { path: `/quiz${n}/0` } } },
    text: { call: 'if', args: { condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } }, then: `✓ ${right}`, else: `✗ ${wrong}` } },
  },
];
const point = (n, correct) => ({ call: 'if', args: { condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } }, then: 1, else: 0 } });

export default {
  surfaceId: 'neo4j-step-01',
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
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 1 · Modelling workshop' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-kind'] },
    { id: 'b-step', component: 'Badge', text: 'Step 1 / 16', tone: 'accent' },
    { id: 'b-kind', component: 'Badge', text: 'Docs only: no code changes', tone: 'neutral' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-rules-h', 'c-rules', 'c-model', 'c-model-note', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'Before any Cypher, we agree on one shape for the data. The 11 Postgres tables become 8 kinds of node and 15 kinds of relationship. Six rules of thumb decide almost everything; the Mapping tab applies them table by table.' },
    { id: 'c-rules-h', component: 'Text', variant: 'h2', text: 'Six rules of thumb' },
    { id: 'c-rules', component: 'Column', align: 'stretch', children: { path: '/rules', componentId: 'c-rule' } },
    { id: 'c-rule', component: 'Column', align: 'stretch', children: ['c-rule-d', 'c-rule-h', 'c-rule-t'] },
    { id: 'c-rule-d', component: 'Divider' },
    { id: 'c-rule-h', component: 'Text', variant: 'h4', text: { call: 'formatString', args: { value: '${n}. ${t}', n: { call: '@index', args: { offset: 1 } }, t: { path: 'rule' } } } },
    { id: 'c-rule-t', component: 'Text', text: { path: 'example' } },
    {
      id: 'c-model', component: 'Mermaid', title: 'The graph model (click a node to comment or ask)',
      source: { path: '/model' }, notes: { path: '/modelNotes' }, commentEvent: 'modelComment',
    },
    { id: 'c-model-note', component: 'Text', variant: 'caption', text: 'Nodes with a number have a thread. Start one on any node: it reaches the agent as a modelComment event, and the reply appears in the same thread.' },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Mapping ──
    { id: 'tab-map', component: 'Column', align: 'stretch', children: ['m-intro', 'm-list'] },
    { id: 'm-intro', component: 'Text', text: 'Every table, what it becomes, and why. The pill says what kind of graph element it turns into.' },
    { id: 'm-list', component: 'Column', align: 'stretch', children: { path: '/tables', componentId: 'm-item' } },
    { id: 'm-item', component: 'Column', align: 'stretch', children: ['m-div', 'm-top', 'm-pattern', 'm-why'] },
    { id: 'm-div', component: 'Divider' },
    { id: 'm-top', component: 'Row', align: 'center', children: ['m-table', 'm-becomes'] },
    { id: 'm-table', component: 'Text', variant: 'h3', text: { path: 'table' } },
    { id: 'm-becomes', component: 'Badge', tone: { path: 'tone' }, text: { path: 'becomes' } },
    { id: 'm-pattern', component: 'Text', variant: 'h5', text: { path: 'pattern' } },
    { id: 'm-why', component: 'Text', text: { path: 'why' } },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Quick check (graded instantly)' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 3', s: { call: 'add', args: { values: [point(1, 'rel'), point(2, 'path'), point(3, 'pointed')] } } } },
    },
    ...quiz(1, '1. priority_players has an id, game_administrator_id, user_id and created_at, and nothing references it. In the graph it becomes…',
      [{ label: 'A node :PriorityPlayer', value: 'node' }, { label: 'A relationship with a createdAt property', value: 'rel' }, { label: 'A property on User', value: 'prop' }, { label: 'Nothing: it is dropped', value: 'drop' }],
      'rel',
      'Right. A join table that nothing points at is just a link with a fact on it: (:User)-[:PRIORITY_IN {createdAt}]->(:AdminSlot). Its own id goes away.',
      'Not quite. Nothing points at a priority_players row, so it does not need to be a node: it is a link between a user and a slot, with createdAt as a property of that link.'),
    ...quiz(2, '2. spot_offers.game_id does not become a relationship. Why?',
      [{ label: 'Neo4j cannot link to games', value: 'cannot' }, { label: 'The game is reachable through the offered registration', value: 'path' }, { label: 'The app never reads it', value: 'unused' }, { label: 'Relationships cannot have properties', value: 'props' }],
      'path',
      'Right. (o:SpotOffer)-[:OFFERS]->(:Registration)-[:FOR]->(g:Game) already gives the game. Storing it twice only lets the two disagree.',
      'Not quite. The app does read it (to list a game\'s offers), but in the graph that is one hop away: (o)-[:OFFERS]->(:Registration)-[:FOR]->(g). Rule 5: drop what a path gives you.'),
    ...quiz(3, '3. Why does game_registrations stay a node instead of becoming (:User)-[:PLAYS_IN]->(:Game)?',
      [{ label: 'Relationships cannot have properties', value: 'props' }, { label: 'Payment requests and spot offers point at a registration', value: 'pointed' }, { label: 'Neo4j has no many-to-many', value: 'm2m' }, { label: 'Two users cannot register for one game', value: 'unique' }],
      'pointed',
      'Right. A relationship can carry properties, but it cannot be the end of another relationship. Payments and spot offers need something to point at, so the registration is a node. Step 2 tries both shapes.',
      'Not quite. Relationships can carry properties (paid, guestName would fit). The reason is rule 4: payment requests and spot offers point at a registration, and nothing can point at a relationship.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Read the model in Cypher (I check it)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'Using the model, return the display names of everyone invited to a spot offer for game 7 that is still open (nobody has taken it yet).' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your Cypher', placeholder: 'MATCH (o:SpotOffer)-[:OFFERS]->…', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'Reach the game through the offered registration (there is no direct link, rule 5). "Still open" means the offer has no FULFILLED_BY relationship: WHERE NOT (o)-[:FULFILLED_BY]->(). Then follow INVITED to the users.' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 1, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Check my query' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'The planned change for step 1: one decision record (ADR) with the model, the rules and their consequences. The notes explain the key lines.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 1 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch to the checked-out branch with git apply (checked first, so nothing changes if it does not fit). Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    { id: 'ch-diff', component: 'DiffView', title: 'Step 1: the graph model ADR', diff: { path: '/diff' }, notes: { path: '/notes' } },
  ],

  // The Generative UI tab: only what is new on this step, after a short recap.
  a2uiLessons: [
    {
      title: 'Recap: what step 0 covered',
      where: 'Step 0',
      summary: 'UI as data from a fixed catalog; surfaces and messages; a flat component list from "root"; layout; the data model and bindings; templates; the three update messages; two-way binding; computed values; actions; toggles from binding plus visible; Roer\'s rich components; lifecycle.',
      how: 'Everything in this lesson is built from those pieces. The Mapping tab is a templated list over /tables, exactly like the Compare queries were. The checklist, the quizzes and the Check button work as in step 0. To see any of it as JSON, open the A2UI Inspector tab and pick neo4j-step-01.',
      file: 'recap.json',
      snippet: `{ "id": "m-list", "component": "Column", "children": { "path": "/tables", "componentId": "m-item" } }`,
      tryIt: 'Open the A2UI Inspector, pick neo4j-step-01, and compare its Component tree with step 0\'s: same building blocks, different data.',
    },
    {
      title: 'Comments on a diagram',
      where: 'Concept: the model diagram',
      summary: 'A Mermaid component can carry discussion threads pinned to its nodes. Clicking a node opens its threads; what you write is sent to the agent as an event, and the agent answers by changing the threads in the data model.',
      how: 'The diagram has notes bound to /modelNotes: a list of threads, each { id, node, author, text, replies, state }. node is the node\'s id in the Mermaid source (R in R(["Registration"])), and a node with open threads shows their count. When you start a thread, reply, resolve or reopen one, the panel sends the event named by commentEvent (here modelComment) with { action, node, label, thread, text }. It shows your text at once, marked as sending, but it does not write it into the data model: that is the agent\'s job. I add your thread (author "You") with my reply under it and send /modelNotes back with updateDataModel. Until the notes change, your text stays on screen as sent. This is the same rule as the checklist: the panel reports, the agent records.',
      file: 'tab-concept.json',
      snippet: `{ "id": "c-model", "component": "Mermaid", "source": { "path": "/model" },
  "notes": { "path": "/modelNotes" }, "commentEvent": "modelComment" }

// in the data model:
"modelNotes": [ { "id": "t1", "node": "R", "author": "Agent", "text": "Why a node? …", "replies": [], "state": "open" } ]`,
      tryIt: 'On the Concept tab, click the SpotOffer node and ask why it has no link to Game. Watch the A2UI Inspector\'s Message log: a modelComment action goes out, and an updateDataModel at /modelNotes comes back.',
    },
    {
      title: 'Any prop can be data, not just text',
      where: 'Mapping: the coloured pills',
      summary: 'Bindings work for every prop, including ones that look like styling. Each Mapping item\'s pill takes its colour from the item\'s own data: tone: { "path": "tone" }.',
      how: 'A Badge\'s tone is one of neutral, accent, success, warning or danger. Bound to the element\'s tone field, the same m-becomes component draws green for a node, blue for a relationship and amber for something dropped, decided by the data in /tables. The agent still never sends a colour: it sends a meaning (success, accent), and Roer picks the colour for the current theme. Variants, visibility and even a Button\'s action context can be bound the same way.',
      file: 'tab-map.json',
      snippet: `{ "id": "m-becomes", "component": "Badge", "tone": { "path": "tone" }, "text": { "path": "becomes" } }

// one element of /tables:
{ "table": "priority_players", "becomes": "relationship", "tone": "accent", … }`,
      tryIt: 'Find the one amber pill on the Mapping tab, then look up the same item in the Inspector\'s Data model: its tone is "warning".',
    },
  ],

  dataModel: {
    rules: [
      { rule: 'A table becomes a label, a row a node, a column a property', example: 'users → (:User {displayName, isAdmin, playerLevel, …})' },
      { rule: 'A foreign key becomes a relationship, named as a verb, pointing the way it reads; every link to a user points at the user', example: 'games.created_by_id → (:Game)-[:CREATED_BY]->(:User), game_registrations.user_id → (:Registration)-[:REGISTERED_BY]->(:User)' },
      { rule: 'A join table that nothing points at becomes a relationship with properties', example: 'priority_players → (:User)-[:PRIORITY_IN {createdAt}]->(:AdminSlot)' },
      { rule: 'Anything other records point at stays a node', example: 'game_registrations → (:Registration), because payments and spot offers point at it' },
      { rule: 'A foreign key a path already gives you is dropped', example: 'spot_offers.game_id: (:SpotOffer)-[:OFFERS]->(:Registration)-[:FOR]->(:Game)' },
      { rule: 'A fact about a link is a property of the relationship', example: 'users.player_level_set_at → (:User)-[:LEVEL_SET_BY {at}]->(:User)' },
    ],
    model: 'flowchart LR\n  R(["Registration"]) -->|REGISTERED_BY| U(["User"])\n  R -->|FOR| G(["Game"])\n  G -->|"CREATED_BY · COLLECTED_BY"| U\n  U -->|HAS_CREDENTIALS| BC(["BunqCredentials"])\n  PR(["PaymentRequest"]) -->|FOR| R\n  PR -->|BILLED_TO| U\n  SL(["AdminSlot"]) -->|ADMINISTERED_BY| U\n  U -->|PRIORITY_IN| SL\n  SO(["SpotOffer"]) -->|OFFERS| R\n  SO -->|"OFFERED_BY · FULFILLED_BY · INVITED"| U\n  U -->|"BLOCKED_BY · LEVEL_SET_BY"| U\n  AS(["AuthSession"])',
    modelNotes: [
      {
        id: 'agent-r', node: 'R', author: 'Agent', state: 'open', replies: [],
        text: 'Why is Registration a node and not a relationship between User and Game? Because payment requests and spot offers point at it (rule 4). Step 2 builds both shapes and compares the queries.',
      },
      {
        id: 'you-so-offered', node: 'L_SO_U_0', author: 'You', state: 'open',
        text: 'Why do we need both OFFERS relation and OFFERED_BY relation for the SpotOffer node type? Why doesn’t registration point to the user, but vice versa?',
        replies: [
          {
            author: 'Agent',
            text: '**OFFERS and OFFERED_BY.** They point at different things that only coincide at first. OFFERS is the roster spot being given away (the registration); OFFERED_BY is the person who gave it. While the offer is open, the offerer is also reachable as `(o)-[:OFFERS]->(r)<-[:REGISTERED]-(u)`, so OFFERED_BY looks redundant (rule 5). But when someone takes the spot, the registration moves to them: in Postgres `game_registrations.user_id` becomes the replacer (see the comments on `spot_offers` in `schema.ts`). From then on, the path leads to the new player, and OFFERED_BY is the only record of who gave the spot away. Rule 5 drops a link only when a path *always* gives the same answer.\n\n**Why User → Registration and not Registration → User.** Direction in Neo4j is about meaning, not speed: a relationship is found just as fast from either end, and a query can follow it backwards with `<-[:REGISTERED]-`. We pick the direction that reads as a sentence (rule 2): "Anna REGISTERED registration 42", "registration 42 is FOR game 7". `(:Registration)-[:BY]->(:User)` would be equally valid. What matters is choosing one and using it everywhere. You have spotted an inconsistency, though: elsewhere the arrow points *to* the user (CREATED_BY, BILLED_TO, OFFERED_BY). Want me to flip it to `(:Registration)-[:BY]->(:User)`, so that every link to a user points at the user?',
          },
          { author: 'You', text: '> Want me to flip it to (:Registration)-[:BY]->(:User), so that every link to a user points at the user?\n\nYes, probably…' },
          {
            author: 'Agent',
            text: 'Done, with one change of name: `(:Registration)-[:REGISTERED_BY]->(:User)` rather than plain `BY`. It matches CREATED_BY and OFFERED_BY, and it fits guests better: a guest\'s registration is REGISTERED_BY the host. Rule 2 now says that every link to a user points at the user. The diagram, the Mapping tab and the ADR on the Changes tab are updated; the query I gave above now reads `(o)-[:OFFERS]->(r)-[:REGISTERED_BY]->(u)`.',
          },
        ],
      },
    ],
    tables: [
      { table: 'users', becomes: 'node :User', tone: 'success', pattern: '(:User)-[:BLOCKED_BY]->(:User), (:User)-[:LEVEL_SET_BY {at}]->(:User)', why: 'One row per person; its columns become properties. Its two self-references become relationships, and player_level_set_at moves onto LEVEL_SET_BY as at: it is a fact about the link, not about the user.' },
      { table: 'games', becomes: 'node :Game', tone: 'success', pattern: '(:Game)-[:CREATED_BY]->(:User), (:Game)-[:COLLECTED_BY]->(:User)', why: 'Each game is a node. created_by_id and collector_user_id become relationships. (In Postgres, created_by_id and max_players are declared serial by accident; the graph has no such column type.)' },
      { table: 'game_registrations', becomes: 'node :Registration', tone: 'success', pattern: '(:User)<-[:REGISTERED_BY]-(:Registration)-[:FOR]->(:Game)', why: 'A join table would normally become a relationship, but payment requests and spot offers point at registrations, and nothing can point at a relationship (rule 4). A guest is a registration with guestName, REGISTERED_BY the host user.' },
      { table: 'bunq_credentials', becomes: 'node :BunqCredentials', tone: 'success', pattern: '(:User)-[:HAS_CREDENTIALS]->(:BunqCredentials)', why: 'One per user at most, so it could be properties on User. It stays a separate node so encrypted secrets are not read every time a user is.' },
      { table: 'payment_requests', becomes: 'node :PaymentRequest', tone: 'success', pattern: '(:PaymentRequest)-[:FOR]->(:Registration), (:PaymentRequest)-[:BILLED_TO]->(:User)', why: 'Its game_registration_id becomes FOR. Its user_id was never declared a foreign key in Postgres; in the graph the link is explicit.' },
      { table: 'auth_sessions', becomes: 'node :AuthSession', tone: 'success', pattern: '(:AuthSession {id, phoneNumber, authCode})', why: 'A login in progress, keyed by a UUID. It holds a phone number, not a link to a user, because the user may not exist yet. A node with no relationships is fine.' },
      { table: 'game_administrators', becomes: 'node :AdminSlot', tone: 'success', pattern: '(:AdminSlot {dayOfWeek, withPositions})-[:ADMINISTERED_BY]->(:User)', why: 'A weekday-and-format slot with its administrator. It stays a node because priority players hang off it.' },
      { table: 'priority_players', becomes: 'relationship', tone: 'accent', pattern: '(:User)-[:PRIORITY_IN {createdAt}]->(:AdminSlot)', why: 'A pure join table: nothing points at its rows. Its id disappears and created_at moves onto the relationship (rules 3 and 6).' },
      { table: 'spot_offers', becomes: 'node :SpotOffer', tone: 'success', pattern: '(:SpotOffer)-[:OFFERS]->(:Registration), -[:OFFERED_BY]->(:User), -[:FULFILLED_BY]->(:User)', why: 'Its timestamps and Telegram message id become properties, its three user and registration links become relationships.' },
      { table: 'spot_offers.game_id', becomes: 'dropped', tone: 'warning', pattern: '(:SpotOffer)-[:OFFERS]->(:Registration)-[:FOR]->(:Game)', why: 'The game is one hop away through the offered registration. Keeping a second link would only let the two disagree (rule 5).' },
      { table: 'spot_offer_invites', becomes: 'relationship', tone: 'accent', pattern: '(:SpotOffer)-[:INVITED {at, telegramChatId, telegramMessageId}]->(:User)', why: 'One row per invitation DM; nothing points at it, so it is a relationship carrying when it was sent and which message to delete later.' },
    ],
    checklist: [
      { id: 'c0', text: 'Agent: write this lesson and the planned ADR (done)', met: true },
      { id: 'c1', text: 'You: read the six rules and the Mapping tab', met: true },
      { id: 'c2', text: 'You: comment on, or ask about, at least one node of the model diagram', met: true },
      { id: 'c3', text: 'You: score 3 / 3 and pass the written exercise', met: true },
      { id: 'c4', text: 'You: apply the ADR with the Changes tab\'s button and read it in Roer\'s Changes tab', met: true },
    ],
    quiz1: [], quiz2: [], quiz3: [],
    exercise: { answer: '' },
    exerciseResult: {"verdict": "Correct", "tone": "success", "text": "Correct, with every arrow's direction written out. Checked on Neo4j with sample data (rolled back afterwards): it returns Anna and Bram, and leaves out Chen (offer taken) and Dana (another game). If the order matters, add ORDER BY u.displayName: Neo4j returns rows in no guaranteed order."},
    changesResult: {"verdict": "Applied", "tone": "success", "text": "Changed docs/adr/0001-neo4j-graph-model.md on learn/neo4j-migration.  Nothing is committed: review it in Roer's Changes tab."},
    diff: newFileDiff(ADR_PATH, adr),
    notes: [
      { path: ADR_PATH, line: adrLine('### Rules we follow'), text: 'The six rules from the Concept tab, plus naming. Every later step follows them, so a new kind of data has an obvious shape.' },
      { path: ADR_PATH, line: adrLine('| `Registration` |'), text: 'The one decision that is not obvious. ADR 2 (step 2) will record the comparison of the two shapes.' },
      { path: ADR_PATH, line: adrLine('Dropped: `spot_offers.game_id`'), text: 'In Postgres this column also makes "offers for a game" a cheap indexed lookup. In the graph the same question is a one-hop traversal, which is cheap too.' },
      { path: ADR_PATH, line: adrLine('`serial` ids are gone'), text: 'Neo4j element ids can be reused after a node is deleted, so they cannot be the app\'s ids. Step 6 builds integer ids with counter nodes.' },
    ],
  },
};
