// Step 2 lesson: relationship or node? The source of truth for the "neo4j-step-02" view.
// Queries and their measured results live in step-02/ (queries.json, results.json, written by step-02/run.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'step-02');
const read = (f, d) => (fs.existsSync(path.join(DIR, f)) ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : d);
const ADR_PATH = 'docs/adr/0002-registration-is-a-node.md';
const adr = fs.readFileSync(path.join(DIR, '0002-registration-is-a-node.md'), 'utf8');
const queries = read('queries.json', []);
const results = read('results.json', {});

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
const hitsLabel = (shape, r) => (r?.hits == null ? `${shape}: not run` : `${shape}: ${r.hits} db hits`);

export default {
  surfaceId: 'neo4j-step-02',
  userKeys: ['quiz1', 'quiz2', 'quiz3', 'exercise', 'checklist', 'queries'],
  livePaths: [
    { path: '/quiz1/0', from: 'quiz1 (ChoicePicker)' },
    { path: '/quiz2/0', from: 'quiz2 (ChoicePicker)' },
    { path: '/quiz3/0', from: 'quiz3 (ChoicePicker)' },
    { path: '/queries/0/cypherA', from: 'q-a in card 1 (TextField)' },
    { path: '/queries/0/cypherB', from: 'q-b in card 1 (TextField)' },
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
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 2 · Relationship or node?' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-kind'] },
    { id: 'b-step', component: 'Badge', text: 'Step 2 / 16', tone: 'accent' },
    { id: 'b-kind', component: 'Badge', text: 'Docs + sample data: every query runs on throwaway data, rolled back', tone: 'neutral' },

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-shapes', 'c-signs-h', 'c-signs', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'A registration links a user to a game, so the obvious graph shape is a relationship with properties (shape A). ADR 1 made it a node instead (shape B). This step builds both on the same sample data and runs the same four questions against each, so the choice rests on what you can see, not on a rule.' },
    {
      id: 'c-shapes', component: 'Mermaid', title: 'Bram\'s registration for game 7, in both shapes (click a node to comment or ask)',
      source: { path: '/shapes' }, notes: { path: '/shapeNotes' }, commentEvent: 'shapesComment',
    },
    { id: 'c-signs-h', component: 'Text', variant: 'h2', text: 'Signs that a link wants to be a node' },
    { id: 'c-signs', component: 'Column', align: 'stretch', children: { path: '/signs', componentId: 'c-sign' } },
    { id: 'c-sign', component: 'Column', align: 'stretch', children: ['c-sign-d', 'c-sign-top', 'c-sign-t'] },
    { id: 'c-sign-d', component: 'Divider' },
    { id: 'c-sign-top', component: 'Row', align: 'center', children: ['c-sign-h', 'c-sign-b'] },
    { id: 'c-sign-h', component: 'Text', variant: 'h4', text: { path: 'sign' } },
    { id: 'c-sign-b', component: 'Badge', tone: { path: 'tone' }, text: { path: 'verdict' } },
    { id: 'c-sign-t', component: 'Text', text: { path: 'here' } },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Compare ──
    { id: 'tab-compare', component: 'Column', align: 'stretch', children: ['q-intro', 'q-list', 'q-chart'] },
    { id: 'q-intro', component: 'Text', text: 'The same question in both shapes. Edit either query and press Run on both shapes: I load the sample data for each shape in a transaction, run your query under PROFILE, show the rows and the work it took, and roll everything back.' },
    { id: 'q-list', component: 'Column', align: 'stretch', children: { path: '/queries', componentId: 'q-card' } },
    { id: 'q-card', component: 'Column', align: 'stretch', children: ['q-div', 'q-title', 'q-question', 'q-a-h', 'q-a', 'q-a-hits', 'q-a-res', 'q-b-h', 'q-b', 'q-b-hits', 'q-b-res', 'q-run-row'] },
    { id: 'q-div', component: 'Divider' },
    { id: 'q-title', component: 'Text', variant: 'h3', text: { path: 'title' } },
    { id: 'q-question', component: 'Text', text: { path: 'question' } },
    { id: 'q-a-h', component: 'Text', variant: 'h5', text: 'Shape A · relationship (:User)-[:PLAYS_IN]->(:Game)' },
    { id: 'q-a', component: 'TextField', variant: 'longText', label: 'Cypher for shape A', value: { path: 'cypherA' } },
    { id: 'q-a-hits', component: 'Badge', tone: 'accent', text: { path: 'hitsA' } },
    { id: 'q-a-res', component: 'Text', text: { path: 'resultA' } },
    { id: 'q-b-h', component: 'Text', variant: 'h5', text: 'Shape B · node (:Registration) (ADR 1)' },
    { id: 'q-b', component: 'TextField', variant: 'longText', label: 'Cypher for shape B', value: { path: 'cypherB' } },
    { id: 'q-b-hits', component: 'Badge', tone: 'success', text: { path: 'hitsB' } },
    { id: 'q-b-res', component: 'Text', text: { path: 'resultB' } },
    { id: 'q-run-row', component: 'Row', justify: 'end', children: ['q-run'] },
    {
      id: 'q-run', component: 'Button', variant: 'primary', child: 'q-run-l',
      action: { event: { name: 'runShapes', context: { id: { path: 'id' }, cypherA: { path: 'cypherA' }, cypherB: { path: 'cypherB' } } } },
    },
    { id: 'q-run-l', component: 'Text', text: 'Run on both shapes' },
    {
      id: 'q-chart', component: 'Chart', variant: 'bar', title: 'Work per question (db hits; lower is less work)',
      rows: { path: '/hits' }, x: 'question', series: [{ key: 'a', title: 'A: relationship' }, { key: 'b', title: 'B: node' }],
      source: { path: '/hitsSource' },
    },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Quick check (graded instantly)' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 3', s: { call: 'add', args: { values: [point(1, 'value'), point(2, 'game'), point(3, 'recreate')] } } } },
    },
    ...quiz(1, '1. In shape A, how does a payment request find its registration?',
      [{ label: 'It follows a FOR relationship', value: 'rel' }, { label: 'It compares its registrationId with every PLAYS_IN\'s id', value: 'value' }, { label: 'Neo4j indexes relationships for it', value: 'index' }, { label: 'It cannot find it at all', value: 'cannot' }],
      'value',
      'Right. A relationship cannot be the end of another relationship, so the payment keeps the id as a plain value and the query compares values: a SQL-style join inside a graph.',
      'Not quite. Nothing can point at a relationship, so in shape A the payment request stores registrationId as a plain value, and the query compares it with each PLAYS_IN\'s id property.'),
    ...quiz(2, '2. Look at the chart on the Compare tab. Which questions are cheaper in shape A?',
      [{ label: 'Those that start from the game (roster, waitlist)', value: 'game' }, { label: 'Those where something points at the registration', value: 'pointed' }, { label: 'All of them', value: 'all' }, { label: 'None of them', value: 'none' }],
      'game',
      'Right. From the game, shape A reaches the user in one hop, shape B in two, so the roster and the waitlist cost about half. The numbers favour A; ADR 2 explains why we still choose B.',
      'Not quite. Shape A wins where the question starts at the game: one hop to the user instead of two. It loses where a payment or an offer must find the registration.'),
    ...quiz(3, '3. When Anna\'s spot moves to Dana in shape A, what happens to the PLAYS_IN relationship?',
      [{ label: 'Its start node is changed to Dana', value: 'move' }, { label: 'It is deleted and a new one is created', value: 'recreate' }, { label: 'Neo4j moves it automatically', value: 'auto' }, { label: 'It cannot change at all', value: 'never' }],
      'recreate',
      'Right. A relationship\'s ends are fixed. The transfer deletes it and creates a new one, and the offer still finds it only because the query copied id 101 across. In shape B only REGISTERED_BY changes; the registration keeps its identity.',
      'Not quite. A relationship cannot change its start or end node. Moving it means delete and re-create, so its identity is lost unless we copy the id ourselves.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Write it in shape B (I check it on the sample data)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'Return the players of game 7 who have not paid yet, guests by their guest name.' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your Cypher (shape B)', placeholder: 'MATCH (r:Registration …', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'Start from the registrations: their paid property says whether they are paid. Reach the game with FOR and the user with REGISTERED_BY, then use coalesce(r.guestName, u.displayName) as in query 1.' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 2, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Check my query' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-intro', component: 'Text', text: 'The planned change for step 2: ADR 2, which records the comparison and the decision. The notes explain the key lines.' },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 2 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch to the checked-out branch with git apply (checked first, so nothing changes if it does not fit). Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    { id: 'ch-diff', component: 'DiffView', title: 'Step 2: ADR 2, a registration is a node', diff: { path: '/diff' }, notes: { path: '/notes' } },
  ],

  a2uiLessons: [
    {
      title: 'Recap: steps 0 and 1',
      where: 'Earlier steps',
      summary: 'Step 0: UI as data, surfaces and messages, the flat component list, layout, bindings, templates, updates, two-way binding, computed values, actions, toggles. Step 1: threads on diagram nodes, and any prop (even a colour) bound to data.',
      how: 'This lesson reuses all of them: the Compare cards are a template over /queries, the sign pills take their tone from data, the quizzes compute their feedback in the panel. Open the A2UI Inspector and pick neo4j-step-02 to see the JSON.',
      file: 'recap.json',
      snippet: `{ "id": "q-list", "component": "Column", "children": { "path": "/queries", "componentId": "q-card" } }`,
      tryIt: 'Open the A2UI Inspector\'s Data model for neo4j-step-02 and find hitsA in /queries/0: it is the text of the blue pill on the first Compare card.',
    },
    {
      title: 'Chart: numbers from rows',
      where: 'Compare: the chart at the bottom',
      summary: 'A Chart draws numbers from a list of rows: x names the field along the bottom, and each series plots one numeric field. Here every question is a row with its db hits for shape A and shape B.',
      how: 'rows is bound to /hits, a list like [{ question: "1 · Roster", a: 22, b: 43 }, …]. x: "question" puts the questions along the bottom; series: [{ key: "a", … }, { key: "b", … }] draws two bars per question, coloured in a fixed order, with a legend because there are two. variant can be bar, stackedBar or line. Roer adds hover readouts and a button that shows the same rows as a table, so a Table of the same numbers would be redundant. A value that is not a number is drawn as a gap, not as zero. When I rerun a query, I only send new /hits rows: the chart redraws from the data, like the Mermaid diagrams.',
      file: 'tab-compare.json',
      snippet: `{ "id": "q-chart", "component": "Chart", "variant": "bar", "rows": { "path": "/hits" }, "x": "question",
  "series": [{ "key": "a", "title": "A: relationship" }, { "key": "b", "title": "B: node" }],
  "source": { "path": "/hitsSource" } }`,
      tryIt: 'Hover a bar for its exact value, then use the chart\'s own button to see the numbers as a table.',
    },
    {
      title: 'One click, several bound values',
      where: 'Compare: Run on both shapes',
      summary: 'A Button\'s action context can carry as many bindings as it needs. Run on both shapes sends this card\'s id and both of its Cypher texts, as they read at the moment of the click.',
      how: 'context: { id: { path: "id" }, cypherA: { path: "cypherA" }, cypherB: { path: "cypherB" } }. Inside the q-card template these relative paths point at this card\'s element of /queries, so the same button component sends different values on each card. Your edits in the two text fields go into the data model through two-way binding, and the click reads them from there: I receive exactly what you see, even though no message was sent while you typed. My reply updates the same element\'s resultA, resultB, hitsA and hitsB, and the /hits rows of the chart.',
      file: 'tab-compare.json',
      snippet: `{ "id": "q-run", "component": "Button", "action": { "event": { "name": "runShapes",
  "context": { "id": { "path": "id" }, "cypherA": { "path": "cypherA" }, "cypherB": { "path": "cypherB" } } } } }`,
      tryIt: 'Change shape B of query 1 (for example, drop the ORDER BY), press Run on both shapes, and find the runShapes action with both texts in the A2UI Inspector\'s Message log.',
    },
  ],

  dataModel: {
    shapes: 'flowchart TB\n  subgraph A["Shape A: a registration is a relationship"]\n    direction LR\n    AU(["User · Bram"]) -->|"PLAYS_IN {id: 102, paid, guestName, createdAt}"| AG(["Game 7"])\n    AP(["PaymentRequest · registrationId: 102 (a plain value)"]) -->|BILLED_TO| AU\n  end\n  subgraph B["Shape B: a registration is a node (ADR 1)"]\n    direction LR\n    BP(["PaymentRequest"]) -->|FOR| BR(["Registration 102 · paid, guestName, createdAt"]) -->|FOR| BG(["Game 7"])\n    BR -->|REGISTERED_BY| BU(["User · Bram"])\n    BO(["SpotOffer"]) -->|OFFERS| BR\n  end\n  A ~~~ B',
    shapeNotes: [{"id": "you-offers", "node": "L_BO_BR_0", "author": "You", "state": "open", "text": "What is it?", "replies": [{"author": "Agent", "text": "It is the link from a **spot offer** to the registration being given away.\n\nA spot offer comes from the app's \"Offer my spot\" feature: after a game's unregister deadline, a player can no longer simply leave. Instead they offer their spot, waitlisted players are invited one by one, and whoever accepts takes the spot over. `(:SpotOffer)-[:OFFERS]->(:Registration)` says which spot is on offer: here Anna offers registration 101, and Dana is invited (`INVITED`, not drawn here).\n\nIt matters for this step because the offer has to **point at a registration**. In shape B that is this arrow. In shape A it cannot be drawn at all: a relationship cannot be the end of another relationship, so the offer just stores `registrationId: 101` as a plain value. Compare query 3 shows what that costs when the spot changes hands."}]}],
    signs: [
      { sign: 'Something else must point at it', verdict: 'node', tone: 'success', here: 'Payment requests and spot offers point at a registration. A relationship cannot be the end of another relationship (Compare query 2).' },
      { sign: 'It must keep its identity when one end changes', verdict: 'node', tone: 'success', here: 'When a spot offer is taken, the registration passes from Anna to Dana. A relationship\'s ends are fixed, so it would be deleted and re-created (Compare query 3).' },
      { sign: 'It joins more than two things', verdict: 'node', tone: 'success', here: 'A registration ties together a user, a game, payment requests and spot offers. A relationship joins exactly two nodes.' },
      { sign: 'It has a life of its own', verdict: 'node', tone: 'success', here: 'It is unpaid, then paid; offered, then taken over. Turning such a link into a node is called reifying it.' },
      { sign: 'Nothing points at it and it never moves', verdict: 'relationship', tone: 'accent', here: 'PRIORITY_IN and INVITED: they carry a property or two, but nothing refers to them and their ends never change. They stay relationships (ADR 1).' },
    ],
    queries: queries.map((q) => ({
      ...q,
      hitsA: hitsLabel('A', results[q.id]?.a), resultA: results[q.id]?.a?.text ?? 'Not run yet.',
      hitsB: hitsLabel('B', results[q.id]?.b), resultB: results[q.id]?.b?.text ?? 'Not run yet.',
    })),
    hits: queries.map((q) => ({ question: q.title.split(' · ')[0] + ' · ' + q.id, a: results[q.id]?.a?.hits ?? null, b: results[q.id]?.b?.hits ?? null })),
    hitsSource: `Measured with PROFILE on the sample data in learn/lessons/step-02/, in transactions that were rolled back${Object.values(results).length ? `; last run ${new Date(Math.max(...Object.values(results).map((r) => Date.parse(r.at)))).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}.`,
    checklist: [
      { id: 'c0', text: 'Agent: write this lesson, the sample data for both shapes and the planned ADR 2 (done)', met: true },
      { id: 'c1', text: 'You: compare the two shapes and the signs on the Concept tab', met: false },
      { id: 'c2', text: 'You: run a Compare query, change it, and run it again', met: false },
      { id: 'c3', text: 'You: score 3 / 3 and pass the written exercise', met: false },
      { id: 'c4', text: 'You: apply ADR 2 with the Changes tab\'s button', met: true },
    ],
    quiz1: [], quiz2: [], quiz3: [],
    exercise: { answer: '' },
    exerciseResult: {},
    changesResult: {"verdict": "Applied", "tone": "success", "text": "Changed docs/adr/0002-registration-is-a-node.md on learn/neo4j-migration. Nothing is committed: review it in Roer's Changes tab."},
    diff: newFileDiff(ADR_PATH, adr),
    notes: [
      { path: ADR_PATH, line: adrLine('| Question | A: relationship'), text: 'The same numbers as the chart on the Compare tab, measured on the same sample data.' },
      { path: ADR_PATH, line: adrLine('The numbers alone would favour the relationship'), text: 'An honest trade-off: shape B costs one hop on the everyday questions. The decision is about what shape A cannot express, not about speed.' },
      { path: ADR_PATH, line: adrLine('**Nothing can point at a relationship.**'), text: 'Compare query 2: shape A has to compare registrationId values, like a SQL join, with nothing checking that the id exists.' },
      { path: ADR_PATH, line: adrLine('**A relationship cannot be moved.**'), text: 'Compare query 3: in shape A the offer still finds the registration only because the query copied id 101 to the new relationship.' },
    ],
  },
};
