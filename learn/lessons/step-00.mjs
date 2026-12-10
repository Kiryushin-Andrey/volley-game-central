// Step 0 lesson: the source of truth for the "neo4j-step-00" view.
// The Generative UI tab is added by ../a2ui.mjs; this file holds only the lesson itself.

const quiz = (n, label, options, correct, right, wrong) => [
  {
    id: `quiz${n}`, component: 'ChoicePicker', label, displayStyle: 'chips',
    value: { path: `/quiz${n}` }, options,
  },
  {
    id: `quiz${n}-fb`, component: 'Text',
    visible: { call: 'isSet', args: { value: { path: `/quiz${n}/0` } } },
    text: {
      call: 'if', args: {
        condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } },
        then: `✓ ${right}`, else: `✗ ${wrong}`,
      },
    },
  },
];

const point = (n, correct) => ({
  call: 'if', args: {
    condition: { call: 'eq', args: { a: { path: `/quiz${n}/0` }, b: correct } },
    then: 1, else: 0,
  },
});

export default {
  surfaceId: 'neo4j-step-00',
  // Data the person edits in the panel. A resync never resends these, so their input survives.
  userKeys: ['quiz1', 'quiz2', 'quiz3', 'exercise', 'queries', 'checklist'],
  livePaths: [
    { path: '/quiz1/0', from: 'quiz1 (ChoicePicker)' },
    { path: '/quiz2/0', from: 'quiz2 (ChoicePicker)' },
    { path: '/quiz3/0', from: 'quiz3 (ChoicePicker)' },
    { path: '/exercise/answer', from: 'e-answer (TextField)' },
    { path: '/queries/0/cypher', from: 'q-cy-f in card 1 (TextField)' },
    { path: '/queries/1/cypher', from: 'q-cy-f in card 2 (TextField)' },
    { path: '/queries/2/cypher', from: 'q-cy-f in card 3 (TextField)' },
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
    { id: 'title', component: 'Text', variant: 'h1', text: 'Step 0 · Hello, graph' },
    { id: 'meta', component: 'Row', align: 'center', children: ['b-step', 'b-preview'] },
    { id: 'b-step', component: 'Badge', text: 'Step 0 / 16', tone: 'accent' },
    { id: 'b-preview', component: 'Badge', text: 'Preview: sample data, Neo4j not running yet', tone: 'warning' },
    // 'tabs' is built by a2ui.mjs from `tabs` above plus the Generative UI tab.

    // ── Concept ──
    { id: 'tab-concept', component: 'Column', align: 'stretch', children: ['c-intro', 'c-diagram', 'c-anatomy-h', 'c-anatomy', 'c-why', 'c-check-h', 'c-checklist'] },
    { id: 'c-intro', component: 'Text', text: 'Postgres stores rows in tables and connects them at query time by matching keys. Neo4j stores nodes (things) and relationships (connections) directly, both carrying properties. This step runs Neo4j next to Postgres and gets you writing your first Cypher.' },
    { id: 'c-diagram', component: 'Mermaid', title: 'The same fact in two shapes: Anna plays in game #7', source: { path: '/concept' } },
    { id: 'c-anatomy-h', component: 'Text', variant: 'h2', text: 'Reading a Cypher pattern' },
    {
      id: 'c-anatomy', component: 'Table',
      columns: [{ key: 'syntax', title: 'Syntax', mono: true, width: 220 }, { key: 'meaning', title: 'Meaning' }, { key: 'sql', title: 'Closest SQL idea' }],
      rows: { path: '/anatomy' }, source: "(u:User {displayName: 'Anna'})-[:PLAYS_IN]->(g:Game {id: 7})",
    },
    { id: 'c-why', component: 'Expandable', title: 'Why is following a relationship fast?', child: 'c-why-t' },
    { id: 'c-why-t', component: 'Text', text: 'A SQL join looks up matching keys, usually through an index whose cost grows with table size. In Neo4j each node stores direct pointers to its relationships ("index-free adjacency"), so going from Anna to her games costs the same whether the database holds 10 games or 10 million. The flip side: queries that scan everything ("sum all payments") gain nothing from this.' },
    { id: 'c-check-h', component: 'Text', variant: 'h2', text: 'Your checklist for this step' },
    { id: 'c-checklist', component: 'Requirements', items: { path: '/checklist' } },

    // ── Compare ──
    { id: 'tab-compare', component: 'Column', align: 'stretch', children: ['q-intro', 'q-list', 'q-res-h', 'q-res-table', 'q-res-graph'] },
    { id: 'q-intro', component: 'Text', text: 'Edit the Cypher if you like, then press Run on both. I run the SQL on Postgres and the Cypher on Neo4j and show the results below.' },
    { id: 'q-list', component: 'List', align: 'stretch', children: { path: '/queries', componentId: 'q-card' } },
    { id: 'q-card', component: 'Column', align: 'stretch', children: ['q-div', 'q-body'] },
    { id: 'q-div', component: 'Divider' },
    { id: 'q-body', component: 'Column', align: 'stretch', children: ['q-title', 'q-row', 'q-run-row'] },
    { id: 'q-title', component: 'Text', variant: 'h3', text: { path: 'title' } },
    { id: 'q-row', component: 'Column', align: 'stretch', children: ['q-sql', 'q-cy'] },
    { id: 'q-sql', component: 'Column', align: 'stretch', children: ['q-sql-l', 'q-sql-t'] },
    { id: 'q-sql-l', component: 'Text', variant: 'h5', text: 'SQL (PostgreSQL)' },
    { id: 'q-sql-t', component: 'Text', text: { path: 'sql' } },
    { id: 'q-cy', component: 'Column', align: 'stretch', children: ['q-cy-f'] },
    { id: 'q-cy-f', component: 'TextField', variant: 'longText', label: 'Cypher (Neo4j)', value: { path: 'cypher' } },
    { id: 'q-run-row', component: 'Row', justify: 'end', children: ['q-run'] },
    { id: 'q-run', component: 'Button', variant: 'primary', child: 'q-run-l', action: { event: { name: 'runBoth', context: { id: { path: 'id' }, cypher: { path: 'cypher' } } } } },
    { id: 'q-run-l', component: 'Text', text: 'Run on both' },
    { id: 'q-res-h', component: 'Text', variant: 'h2', text: { path: '/result/title' } },
    { id: 'q-res-table', component: 'Table', columns: [{ key: 'c1', title: 'Column 1' }, { key: 'c2', title: 'Column 2', mono: true }], rows: { path: '/result/rows' }, source: { path: '/result/source' } },
    { id: 'q-res-graph', component: 'Mermaid', title: 'Returned subgraph', source: { path: '/result/graph' }, comments: false },

    // ── Exercise ──
    { id: 'tab-ex', component: 'Column', align: 'stretch', children: ['e-h1', 'e-score', 'quiz1', 'quiz1-fb', 'quiz2', 'quiz2-fb', 'quiz3', 'quiz3-fb', 'e-div', 'e-h2', 'e-task', 'e-answer', 'e-hint', 'e-check-row', 'e-result'] },
    { id: 'e-h1', component: 'Text', variant: 'h2', text: 'Quick check (graded instantly)' },
    {
      id: 'e-score', component: 'Badge', tone: 'accent',
      text: { call: 'formatString', args: { value: 'Score: ${s} / 3', s: { call: 'add', args: { values: [point(1, 'label'), point(2, 'match'), point(3, 'either')] } } } },
    },
    ...quiz(1, "1. In (g:Game {tag: 'weekly'}), what is Game?",
      [{ label: 'A variable', value: 'variable' }, { label: 'A label', value: 'label' }, { label: 'A property', value: 'property' }, { label: 'A relationship type', value: 'reltype' }],
      'label',
      'Right. Game is the label (roughly the table), g is the variable, tag is a property.',
      'Not quite. The word after the colon inside ( ) is a label, like a table name. g is the variable you refer to later.'),
    ...quiz(2, '2. Which clause only reads existing data and never creates any?',
      [{ label: 'CREATE', value: 'create' }, { label: 'MERGE', value: 'merge' }, { label: 'MATCH', value: 'match' }, { label: 'SET', value: 'set' }],
      'match',
      'Right. MATCH finds patterns. MERGE means "match or create"; you\'ll meet it in step 7.',
      'Not quite. MERGE can create when nothing matches, and CREATE and SET write. Only MATCH is read-only.'),
    ...quiz(3, '3. Can a query follow a relationship against its arrow?',
      [{ label: 'No, only along the arrow', value: 'no' }, { label: 'Yes: use <- or a plain --', value: 'either' }, { label: 'Only if created as bidirectional', value: 'bidir' }],
      'either',
      'Right. Every relationship is stored with exactly one direction, but a query can follow it either way, e.g. (g)<-[:PLAYS_IN]-(u) or (u)-[:PLAYS_IN]-(g).',
      'Not quite. Neo4j has no bidirectional relationships, but a query can ignore direction with -- or reverse it with <-.'),
    { id: 'e-div', component: 'Divider' },
    { id: 'e-h2', component: 'Text', variant: 'h2', text: 'Write it yourself (I check it)' },
    { id: 'e-task', component: 'Text', variant: 'h4', text: 'Return the display names of everyone playing in game 7, sorted alphabetically.' },
    { id: 'e-answer', component: 'TextField', variant: 'longText', label: 'Your Cypher', placeholder: 'MATCH …', value: { path: '/exercise/answer' } },
    { id: 'e-hint', component: 'Expandable', title: 'Hint', child: 'e-hint-t' },
    { id: 'e-hint-t', component: 'Text', text: 'Start from query 3 on the Compare tab, then add ORDER BY u.displayName. Return only the property, not the whole node.' },
    { id: 'e-check-row', component: 'Row', justify: 'end', children: ['e-check'] },
    { id: 'e-check', component: 'Button', variant: 'primary', child: 'e-check-l', action: { event: { name: 'checkExercise', context: { step: 0, answer: { path: '/exercise/answer' } } } } },
    { id: 'e-check-l', component: 'Text', text: 'Check my query' },
    {
      id: 'e-result', component: 'Column', align: 'start', children: ['e-result-b', 'e-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/exerciseResult/verdict' } } },
    },
    { id: 'e-result-b', component: 'Badge', tone: { path: '/exerciseResult/tone' }, text: { path: '/exerciseResult/verdict' } },
    { id: 'e-result-t', component: 'Text', text: { path: '/exerciseResult/text' } },

    // ── Changes ──
    { id: 'tab-changes', component: 'Column', align: 'stretch', children: ['ch-intro', 'ch-apply-row', 'ch-apply-note', 'ch-result', 'ch-diff'] },
    { id: 'ch-apply-row', component: 'Row', justify: 'start', children: ['ch-apply'] },
    { id: 'ch-apply', component: 'Button', variant: 'primary', child: 'ch-apply-l', action: { event: { name: 'applyChanges', context: { step: 0 } } } },
    { id: 'ch-apply-l', component: 'Text', text: 'Apply to working directory' },
    { id: 'ch-apply-note', component: 'Text', variant: 'caption', text: 'Asks the agent to apply this patch to the checked-out branch with git apply (checked first, so nothing changes if it does not fit), then run npm install where a package.json changed. Nothing is committed.' },
    {
      id: 'ch-result', component: 'Column', align: 'start', children: ['ch-result-b', 'ch-result-t'],
      visible: { call: 'isSet', args: { value: { path: '/changesResult/verdict' } } },
    },
    { id: 'ch-result-b', component: 'Badge', tone: { path: '/changesResult/tone' }, text: { path: '/changesResult/verdict' } },
    { id: 'ch-result-t', component: 'Text', text: { path: '/changesResult/text' } },
    { id: 'ch-intro', component: 'Text', text: 'The planned commit for step 0 (not applied yet). The notes explain the key lines.' },
    { id: 'ch-diff', component: 'DiffView', title: 'Step 0: run Neo4j next to Postgres', diff: { path: '/diff' }, notes: { path: '/notes' } },
  ],

  // The Generative UI tab, in the order to learn it.
  a2uiLessons: [
    {
      title: 'The big idea: UI as data, not code',
      where: 'The whole panel',
      summary: 'Generative UI means the agent decides what interface to show, at the moment it is needed. A2UI does that by having the agent send a description of the UI as JSON, never code. The client draws it from components it already has and trusts.',
      how: 'There are three common ways for an agent to put UI on screen. 1) Write text or Markdown: safe but flat, with no inputs. 2) Send HTML or JavaScript to run in a sandbox (an iframe, as MCP Apps do): fully flexible, but the client runs code it did not write. 3) Send declarative data that names components from a fixed catalog: this is A2UI. The client (here, Roer) owns every component and how it looks, so the worst a bad message can do is draw a wrong but harmless view. The same JSON could be drawn by a web app, a phone app or a desktop app, each in its own native style. The price is less control: the agent can only use what the catalog offers. That is why we could not change the font size or the Card width.',
      file: 'a-message.json',
      snippet: `{
  "version": "v1.0",
  "createSurface": {
    "surfaceId": "neo4j-step-00",
    "catalogId": "roer:catalog/1",
    "components": [ … ],
    "dataModel": { … }
  }
}`,
      tryIt: 'Open the A2UI Inspector tab, pick neo4j-step-00, and look for any styling in its Component tree: a colour, a font, a size in pixels. You will find none. Every look you see comes from Roer.',
    },
    {
      title: 'Surfaces and the message envelope',
      where: 'The A2UI Inspector',
      summary: 'A surface is one view on screen, named by a surfaceId. Every message is an envelope: a version plus exactly one body, which says what to do to which surface.',
      how: 'The agent and the client talk in a stream of small JSON messages. The envelope is always { "version": "v1.0", <body> }, and the body is one of createSurface, updateComponents, updateDataModel or deleteSurface (agent → UI), or action (UI → agent). Each body names its surfaceId, so one agent can keep several views on screen and change each one separately. This lesson is the surface "neo4j-step-00"; the test view was a second surface, "ping". catalogId says which set of components this surface may use. A client that does not know the catalog can refuse the surface instead of drawing it wrong.',
      file: 'envelope.json',
      snippet: `{ "version": "v1.0", "deleteSurface": { "surfaceId": "ping" } }`,
      tryIt: 'Open the A2UI Inspector\'s Message types tab for this view: it counts how many of each kind of message the view has had.',
    },
    {
      title: 'A flat list of components, starting at "root"',
      where: 'Component tree',
      summary: 'Components are not nested inside each other. They are one flat list, each with an id, and parents point to their children by id. Drawing starts at the component whose id is "root".',
      how: 'HTML nests elements, so changing one deep element means resending or locating it inside the tree. A2UI uses an adjacency list instead: a Column says children: ["q-title", "q-row"], and those are separate entries in the same list. This has three benefits. A view can be streamed: send the first components now, the rest later. Any single component can be replaced by sending just that id again. And it is easy for a language model to write: no deep bracket matching across hundreds of lines. Each component has a "component" field naming its type from the catalog, plus that type\'s props.',
      file: 'tab-compare.json',
      snippet: `{ "id": "q-body", "component": "Column", "children": ["q-title", "q-row", "q-run-row"] },
{ "id": "q-title", "component": "Text", "variant": "h3", "text": { "path": "title" } },
{ "id": "q-run-row", "component": "Row", "justify": "end", "children": ["q-run"] }`,
      tryIt: 'In the A2UI Inspector\'s Component tree, open root › tabs › Compare and follow the nodes down to q-run-l, the "Run on both" label.',
    },
    {
      title: 'The catalog: the renderer decides the look',
      where: 'Card width, text size',
      summary: 'The catalog is the fixed set of component types a client offers, with their props. The agent picks components; the client decides how they look.',
      how: 'Roer\'s catalog (roer:catalog/1) has basic components (Text, Row, Column, Button, TextField…) and richer ones of its own (Mermaid, DiffView, Table, Requirements…). Props describe meaning, not appearance: Text has variant: "h2" (a section heading), not a font size, and a Badge has tone: "warning", not a colour. Roer\'s own CSS turns that into pixels, which is why a Card is capped at 460 px wide in the panel and no message can change it. We worked around it by choosing other components (a Column plus a Divider), not by styling. That is the A2UI way.',
      file: 'tab-concept.json',
      snippet: `{ "id": "c-anatomy-h", "component": "Text", "variant": "h2", "text": "Reading a Cypher pattern" },
{ "id": "b-preview", "component": "Badge", "tone": "warning", "text": "Preview: sample data…" }`,
      tryIt: 'Switch Roer between its light and dark themes, if you use both: the same JSON is drawn in each theme\'s colours.',
    },
    {
      title: 'Layout: Row, Column, align, justify, weight',
      where: 'Compare tab',
      summary: 'Row lays children out side by side, Column top to bottom. align and justify position them; weight shares out the leftover space. These work like CSS flexbox.',
      how: 'justify places children along the main axis (start, center, end, spaceBetween…). align places them across it, and "stretch" makes each child as wide (in a Column) or as tall (in a Row) as the container. weight is flex-grow: two children with weight 1 split the space equally, which is why SQL and Cypher were half-width each when they sat in a Row. Our fix for the narrow cards was align: "stretch" on the List and Columns. We also moved the Run button into a Row with justify: "end" so it sits on the right. Grid is the only layout that wraps onto several lines.',
      file: 'tab-compare.json',
      snippet: `{ "id": "q-list", "component": "List", "align": "stretch", "children": { … } },
{ "id": "q-run-row", "component": "Row", "justify": "end", "children": ["q-run"] }`,
      tryIt: 'Make the Roer panel narrower and wider: the stretched sections follow its width, the button stays on the right,.',
    },
    {
      title: 'The data model and bindings',
      where: 'Concept diagram, Compare results',
      summary: 'A surface holds a JSON data model next to its components. A prop can be a literal value or a binding, { "path": "/concept" }, that reads from the data model.',
      how: 'Paths are JSON Pointers: "/result/rows" means the key rows inside the key result, and "/quiz1/0" means the first element of the list quiz1. Bindings separate structure from content: the diagram component never changes, only the text at /concept does. That is why making the diagrams horizontal took two updateDataModel messages and no component changes. It also makes saved views reusable as templates: the same components with different data are a different lesson.',
      file: 'tab-concept.json',
      snippet: `{ "id": "c-diagram", "component": "Mermaid", "source": { "path": "/concept" } }

// in the data model:
"concept": "flowchart TB\\n  subgraph PG[…]"`,
      tryIt: 'In the A2UI Inspector\'s Data model, find concept and result: they are what the diagrams and the result table show.',
    },
    {
      title: 'Templated children and relative paths',
      where: 'Compare queries',
      summary: 'Instead of a list of ids, children can be a template: { "path": "/queries", "componentId": "q-card" } draws q-card once for every element of /queries.',
      how: 'Inside a template, a path without a leading slash is relative to the current element: q-title shows { "path": "title" }, which is /queries/0/title for the first card, /queries/1/title for the second, and so on. { "call": "@index" } gives the element\'s position; this tab numbers its own items that way. Templates can nest: an element\'s own list can be a template inside it, as each log entry\'s list of questions and answers is. Templates keep views short: three queries or thirty need the same components, and adding a query is a data change, not a UI change.',
      file: 'tab-compare.json',
      snippet: `{ "id": "q-list", "component": "List", "children": { "path": "/queries", "componentId": "q-card" } },
{ "id": "q-title", "component": "Text", "text": { "path": "title" } },
{ "id": "q-cy-f", "component": "TextField", "value": { "path": "cypher" } }`,
      tryIt: 'Ask me to add a 4th query to the Compare tab. Watch the Messages log: it should be a single updateDataModel at /queries.',
    },
    {
      title: 'Three ways to change a view',
      where: 'The A2UI Inspector',
      summary: 'createSurface replaces the whole view, updateComponents replaces components by id, and updateDataModel changes data at one path. Choosing the smallest one keeps your input and saves bytes.',
      how: 'Sending createSurface again for a surface already on screen redraws it from scratch, which resets everything you typed or picked. updateComponents adds or replaces just the components it carries; a component can even change type, as q-row did from Row to Column. updateDataModel sets one value at a path (or, with no path, replaces the whole data model) and leaves other values alone, including your answers. There is no message that removes one component: unused ones simply stop being reachable from "root". The tool that sends these lessons compares the new view with the last one sent and picks the smallest messages automatically.',
      file: 'messages.json',
      snippet: `{ "version": "v1.0", "updateComponents": { "surfaceId": "neo4j-step-00",
    "components": [ { "id": "q-row", "component": "Column", "align": "stretch", "children": ["q-sql", "q-cy"] } ] } }

{ "version": "v1.0", "updateDataModel": { "surfaceId": "neo4j-step-00",
    "path": "/concept", "value": "flowchart TB …" } }`,
      tryIt: 'Compare the sizes in the Messages log: the full createSurface (#8) is about 20 KB, while the diagram updates (#9, #10) are about 500 bytes each.',
    },
    {
      title: 'Two-way binding and client-only state',
      where: 'Compare and Exercise inputs',
      summary: 'Inputs such as TextField and ChoicePicker write what you type or pick straight into the data model. Nothing is sent to the agent; the panel keeps it.',
      how: 'Bind a TextField\'s value to { "path": "/exercise/answer" } and your typing goes to that path. Any other component bound to the same path updates at once. Some state is not in the data model at all: which tab is open, and whether an Expandable is open, live only in the client. The agent cannot see or set them. This split is deliberate. The agent hears only what you choose to send it (see Actions), and typing never waits for a round trip.',
      file: 'tab-ex.json',
      snippet: `{ "id": "e-answer", "component": "TextField", "variant": "longText",
  "value": { "path": "/exercise/answer" } }

{ "id": "quiz1", "component": "ChoicePicker", "value": { "path": "/quiz1" }, "options": [ … ] }`,
      tryIt: 'Type in the Exercise tab\'s Cypher box: the A2UI Inspector\'s Message log shows no new entry. Press Check my query, and the action that arrives carries exactly what you typed.',
    },
    {
      title: 'Computed values: functions and visible',
      where: 'Exercise tab: score and feedback',
      summary: 'A prop can be { "call": name, "args": { … } }, a pure function evaluated in the panel. With visible, it can show or hide a component. This makes small tools answer instantly.',
      how: 'The function set is closed and pure: arithmetic (add, subtract…), comparisons (eq, gt…), logic (and, or, not, if), isSet, length, formatNumber, formatString and pluralize. Arguments can be literals, bindings or other calls, so they nest. The quiz score is add of three if(eq(answer, correct), 1, 0) calls, wrapped in formatString. Quiz feedback uses visible: isSet(/quiz1/0) to appear only once you have picked, and if(eq(…)) to choose the ✓ or ✗ text. Because no code can be sent, this is the only logic a view can have. Anything more needs a Button and the agent.',
      file: 'tab-ex.json',
      snippet: `{ "id": "quiz1-fb", "component": "Text",
  "visible": { "call": "isSet", "args": { "value": { "path": "/quiz1/0" } } },
  "text": { "call": "if", "args": {
    "condition": { "call": "eq", "args": { "a": { "path": "/quiz1/0" }, "b": "label" } },
    "then": "✓ Right…", "else": "✗ Not quite…" } } }`,
      tryIt: 'Answer quiz 1 wrongly, then correctly: the feedback and the score change at once, and the Messages log stays the same.',
    },
    {
      title: 'Actions: from the UI back to the agent',
      where: 'Run on both, Check, Ask',
      summary: 'A Button\'s action sends an event to the agent, carrying a context. Bindings in the context are resolved at the moment of the click, so the agent receives your current input.',
      how: 'action: { event: { name: "runBoth", context: { id: { path: "id" }, cypher: { path: "cypher" } } } } means: when clicked, look up this card\'s id and its current Cypher text and send both. The message that reaches me also names the surface, the component clicked and a timestamp. Clicks arrive by themselves at my next tool call, or I read them with read_ui_actions. Then I decide what to do and answer with ordinary updates, for example updateDataModel at /exerciseResult. The UI never waits on a reply, and nothing happens until I act on it. Setting sendDataModel: true on createSurface would also attach the whole data model to every click.',
      file: 'tab-compare.json',
      snippet: `{ "id": "q-run", "component": "Button", "variant": "primary", "child": "q-run-l",
  "action": { "event": { "name": "runBoth",
    "context": { "id": { "path": "id" }, "cypher": { "path": "cypher" } } } } }`,
      tryIt: 'Edit query 2\'s Cypher, then press its Run on both. A green "UI → agent" entry with your edited text appears in the Messages log once the click reaches me.',
    },
    {
      title: 'A toggle without code: binding plus visible',
      where: '? pills on Messages and Components',
      summary: 'A2UI has no "on click, show that" action. But a toggle can be built from two things you already know: an input that writes to the data model, and a component whose visible reads from it.',
      how: 'Each "?" pill is a ChoicePicker with a single option, drawn as a chip (displayStyle: "chips", variant: "multipleSelection" so it can be unpicked). Its value is bound to askOpen, a field of that item\'s own data, so picking it writes ["open"] and unpicking writes []. The question area below has visible: gt(length(askOpen), 0), so it appears and disappears at once, in the panel, with no message to me. This is the general recipe for client-side interactivity in A2UI: state lives in the data model, inputs change it, and bindings and functions react to it. One catch: when I refresh this tab\'s data, askOpen is reset too. So I keep an item open while its question is waiting for an answer. Earlier versions used a Modal (capped at 480 px wide in Roer, too small) and then an Expandable (full width, but a whole row of its own instead of an inline pill).',
      file: 'a2-tab.json',
      snippet: `{ "id": "a2-log-q", "component": "ChoicePicker", "variant": "multipleSelection", "displayStyle": "chips",
  "options": [{ "label": "?", "value": "open" }], "value": { "path": "askOpen" } },
{ "id": "a2-log-ask", "component": "Column",
  "visible": { "call": "gt", "args": { "a": { "call": "length", "args": { "value": { "path": "askOpen" } } }, "b": 0 } },
  "children": ["a2-log-ask-prev", "a2-log-ask-f", "a2-log-ask-row"] }`,
      tryIt: 'This lesson has no toggle of its own any more (the "?" pills went with the old Messages sub-tab), but the recipe is general: an input writes state, visible reads it, and nothing reaches the agent until a Button is pressed.',
    },
    {
      title: 'Rich components from Roer\'s catalog',
      where: 'Concept, Changes, Generative UI tabs',
      summary: 'Besides basic layout and inputs, Roer offers bigger components (Mermaid, DiffView, Table, Requirements, Badge, Expandable). Each draws something complex from plain data.',
      how: 'A Mermaid component turns diagram text into a drawn graph, and lets you comment on a node. A DiffView turns git diff output into a file tree with highlighting and line notes; the Learn snippets use one as a code viewer. A Table lines up short values but cuts long ones, which is why the lists on this tab are templates instead. These are Roer\'s own additions: another A2UI client with a different catalog might not have them. That is the reason catalogId exists. In Roer, any Text is plain text: there is no Markdown anywhere.',
      file: 'tab-changes.json',
      snippet: `{ "id": "ch-diff", "component": "DiffView", "title": "Step 0: run Neo4j next to Postgres",
  "diff": { "path": "/diff" }, "notes": { "path": "/notes" } }`,
      tryIt: 'On the Concept tab, click a box in the diagram and leave a question on it. It arrives to me as a diagramComment event.',
    },
    {
      title: 'Lifecycle: delete, save and reuse a view',
      where: 'The A2UI Inspector',
      summary: 'deleteSurface removes a view. In Roer, a view you like can be saved and shown again later with new data, because components and data are separate.',
      how: 'Surfaces are meant to be short-lived: an answer, a form, a review. Roer adds save_ui, which stores a createSurface under .roer/plugin-ui/bundles/<name>, and load_ui, which shows it again, optionally with a new data model. Each step of this course will be saved that way (neo4j-step-00, neo4j-step-01…), so you can reopen a lesson later. For something that should stay open and fetch its own data, Roer has extension tabs instead, which run real code. That is a different trade-off from A2UI.',
      file: 'envelope.json',
      snippet: `{ "version": "v1.0", "deleteSurface": { "surfaceId": "ping" } }`,
      tryIt: 'Switch to another session and back: the panel is empty. Open the A2UI Inspector and press Redraw in panel to put this lesson back.',
    },
  ],

  dataModel: {
    concept: 'flowchart TB\n  subgraph PG["PostgreSQL: rows joined by keys at query time"]\n    direction LR\n    U["users · id=1 · Anna"] -.-|"users.id = user_id"| R["game_registrations · user_id=1 · game_id=7"] -.-|"game_id = games.id"| G["games · id=7 · Thu 19:30"]\n  end\n  subgraph NEO["Neo4j: nodes linked directly"]\n    direction LR\n    A(["User · Anna"]) -->|PLAYS_IN| B(["Game #7 · Thu 19:30"])\n  end\n  PG ~~~ NEO',
    anatomy: [
      { syntax: '( )', meaning: 'A node', sql: 'A row' },
      { syntax: ':User', meaning: 'A label; a node can have several', sql: 'Table name' },
      { syntax: "{displayName: 'Anna'}", meaning: 'Properties (each node can have different ones)', sql: 'Column values' },
      { syntax: '-[:PLAYS_IN]->', meaning: 'A directed relationship with a type, stored as data', sql: 'A foreign key / join-table row' },
      { syntax: 'u, g', meaning: 'Variables you refer to later in the query', sql: 'Table aliases' },
    ],
    checklist: [
      { id: 'c0', text: 'Agent: add Neo4j to docker-compose.yml, the neo4j-driver package and the hello script (applied with the Changes tab\'s button; not committed yet)', met: true },
      { id: 'c1', text: 'You: start Neo4j with docker compose up -d neo4j (after the agent has added it)', met: true },
      { id: 'c2', text: 'You: open Neo4j Browser at localhost:7474 and log in (neo4j / devpassword)', met: true },
      { id: 'c3', text: 'You: run one CREATE and one MATCH in the Compare tab', met: true },
      { id: 'c4', text: 'You: run npm run neo4j:hello in backend/ and read its output', met: true },
      { id: 'c5', text: 'You: score 3 / 3 and pass the written exercise', met: false },
    ],
    queries: [
      { id: 'create', title: '1 · Create', sql: "INSERT INTO users (display_name) VALUES ('Anna');", cypher: "CREATE (u:User {displayName: 'Anna'})\nRETURN u" },
      { id: 'filter', title: '2 · Filter', sql: 'SELECT display_name FROM users WHERE is_admin = true;', cypher: 'MATCH (u:User {isAdmin: true})\nRETURN u.displayName' },
      { id: 'join', title: '3 · Join vs. traverse', sql: 'SELECT u.display_name, g.date_time FROM users u JOIN game_registrations r ON r.user_id = u.id JOIN games g ON g.id = r.game_id WHERE g.id = 7;', cypher: 'MATCH (u:User)-[:PLAYS_IN]->(g:Game {id: 7})\nRETURN u.displayName, g.dateTime' },
      { id: 'duplicates', title: '4 · Find duplicates (aggregate, then filter)', sql: 'SELECT display_name, count(*) AS n FROM users GROUP BY display_name HAVING count(*) > 1;', cypher: 'MATCH (u:User)\nWITH u.displayName AS name, count(*) AS n\nWHERE n > 1\nRETURN name, n' },
    ],
    result: {
      title: 'Result · 2 · Filter (Neo4j ran for real; PostgreSQL could not)',
      rows: [
        { c1: 'Neo4j', c2: 'No rows. Your 2 User nodes (both Anna: one from npm run neo4j:hello, one from a CREATE) have only displayName, and a missing property is not false: {isAdmin: true} matches nothing.' },
        { c1: 'PostgreSQL', c2: 'Not run. The server on localhost:5432 is not this project\'s: it has no volley_game_central database. docker compose up -d postgres would clash with it on port 5432.' },
      ],
      source: 'Neo4j: run by the agent just now against your local Neo4j. PostgreSQL: not run (see above).',
      graph: 'flowchart LR\n  a1(["User · Anna"])\n  a2(["User · Anna"])\n  a1 ~~~ a2',
    },
    quiz1: [], quiz2: [], quiz3: [],
    exercise: { answer: '' },
    exerciseResult: {
      verdict: 'Correct', tone: 'success',
      text: 'Your query is right: MATCH the pattern from users to game 7, RETURN only the property, ORDER BY the name. I ran it for real on Neo4j, inside a transaction where I first created game 7 with Chen, Anna and Bram, then rolled it back so your database is unchanged. It returned Anna, Bram, Chen, in that order. On your database as it is, it returns no rows: there are no Game nodes or PLAYS_IN relationships yet; step 2 decides how a registration is stored.',
    },
    changesResult: {"verdict": "Applied", "tone": "success", "text": "Changed docker-compose.yml, backend/package.json, backend/scripts/neo4j-hello.ts on learn/neo4j-migration. npm install in backend/ updated its package-lock.json. Nothing is committed: review it in Roer's Changes tab."},
    diff: `diff --git a/docker-compose.yml b/docker-compose.yml
--- a/docker-compose.yml
+++ b/docker-compose.yml
@@ -14,6 +14,22 @@ services:
       interval: 5s
       timeout: 5s
       retries: 5
+
+  neo4j:
+    image: neo4j:5.26-community
+    environment:
+      NEO4J_AUTH: neo4j/devpassword
+    ports:
+      - "7474:7474"
+      - "7687:7687"
+    volumes:
+      - neo4j_data:/data
+    healthcheck:
+      test: ["CMD-SHELL", "cypher-shell -u neo4j -p devpassword 'RETURN 1'"]
+      interval: 5s
+      timeout: 10s
+      retries: 10

 volumes:
   postgres_data:
+  neo4j_data:
diff --git a/backend/package.json b/backend/package.json
--- a/backend/package.json
+++ b/backend/package.json
@@ -12,7 +12,8 @@
     "generate": "drizzle-kit generate:pg --config=drizzle.config.ts",
     "migrate": "node dist/db/migrate.js",
     "test": "bash scripts/run-unit-tests.sh",
-    "wait-for-db": "ts-node scripts/wait-for-db.ts"
+    "wait-for-db": "ts-node scripts/wait-for-db.ts",
+    "neo4j:hello": "ts-node scripts/neo4j-hello.ts"
   },
   "dependencies": {
     "@neondatabase/serverless": "0.6.1",
@@ -24,6 +25,7 @@
     "drizzle-orm": "0.29.5",
     "express": "4.21.2",
     "jsonwebtoken": "9.0.2",
+    "neo4j-driver": "5.28.1",
     "pg": "8.16.0",
     "telegraf": "4.16.3",
     "twilio": "4.23.0"
diff --git a/backend/scripts/neo4j-hello.ts b/backend/scripts/neo4j-hello.ts
new file mode 100644
--- /dev/null
+++ b/backend/scripts/neo4j-hello.ts
@@ -0,0 +1,18 @@
+import neo4j from 'neo4j-driver';
+
+const driver = neo4j.driver(
+  process.env.NEO4J_URI ?? 'bolt://localhost:7687',
+  neo4j.auth.basic(process.env.NEO4J_USER ?? 'neo4j', process.env.NEO4J_PASSWORD ?? 'devpassword'),
+);
+
+async function main() {
+  await driver.verifyConnectivity();
+  const { records, summary } = await driver.executeQuery(
+    'CREATE (u:User {displayName: $name}) RETURN u.displayName AS name',
+    { name: 'Anna' },
+    { database: 'neo4j' },
+  );
+  console.log(records[0].get('name'), '- nodes created:', summary.counters.updates().nodesCreated);
+}
+
+main().finally(() => driver.close());
`,
    notes: [
      { path: 'docker-compose.yml', line: 19, text: 'Community edition: free, a single user database. Enough for everything in this course.' },
      { path: 'docker-compose.yml', line: 23, text: '7474 serves Neo4j Browser over HTTP, the visual console for exploring on your own.' },
      { path: 'docker-compose.yml', line: 24, text: '7687 is Bolt, Neo4j\'s binary protocol. The driver speaks it, like pg speaks the Postgres wire protocol on 5432.' },
      { path: 'backend/scripts/neo4j-hello.ts', line: 10, text: 'executeQuery is the driver\'s shortcut: it opens a session, runs one auto-retried transaction and closes. Step 4 opens sessions explicitly.' },
      { path: 'backend/scripts/neo4j-hello.ts', line: 11, text: '$name is a parameter. Never build Cypher by joining strings: Cypher injection works exactly like SQL injection, and parameters also let Neo4j cache the query plan.' },
      { path: 'backend/scripts/neo4j-hello.ts', line: 15, text: 'The summary reports what the query changed (nodes and relationships created, properties set), like rowCount for an INSERT.' },
    ],
  },
};
