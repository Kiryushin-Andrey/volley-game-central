#!/usr/bin/env node
// Sends a lesson view to Roer's Generative UI panel and keeps its "Generative UI" tab
// (lessons, component JSON, live data, message log, Q&A) in sync with what was actually sent.
//
//   node learn/a2ui.mjs send <lesson> [--full | --resync] [-m "what changed"]
//       default: send only what changed since the last send (updateComponents / updateDataModel)
//       --full:   createSurface (redraws everything; the person's input resets)
//       --resync: every component + every non-user data key as updates (input survives);
//                 use when the last-sent state is lost
//   node learn/a2ui.mjs action <lesson> '<line from read_ui_actions>'   log a click; an "ask" also opens a Q&A entry
//   node learn/a2ui.mjs answer <lesson> <kind:ref> '<answer>'          answer the latest open question on that item
//   node learn/a2ui.mjs apply <lesson>       apply the lesson's Changes patch (dataModel.diff) to the working tree:
//       git apply --check, git apply, then npm install where a package.json changed. Never commits.
//       Prints a JSON verdict {verdict, tone, text} for the lesson's /changesResult.
//   node learn/a2ui.mjs backfill <lesson> '<json array of log entries>'
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CATALOG = 'roer:catalog/1';

const [cmd, lessonName, ...rest] = process.argv.slice(2);
if (!cmd || !lessonName) {
  console.error('usage: a2ui.mjs send|action|answer|backfill <lesson> …');
  process.exit(2);
}
const stateDir = path.join(ROOT, 'state', lessonName);
fs.mkdirSync(stateDir, { recursive: true });
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));
const files = {
  sent: path.join(stateDir, 'sent.json'),
  log: path.join(stateDir, 'log.json'),
  extra: path.join(stateDir, 'extra.json'),
  qa: path.join(stateDir, 'qa.json'),
};

const lesson = (await import(pathToFileURL(path.join(ROOT, 'lessons', `${lessonName}.mjs`)).href + `?t=${Date.now()}`)).default;
const log = readJson(files.log, []);
const extra = readJson(files.extra, { lastDiff: '', rawDiff: '' });
const qa = readJson(files.qa, {});

// ── building the view ──────────────────────────────────────────────────────

/**
 * Every diagram takes comments (the person asked for this). A Mermaid component that has no `notes` gets its own
 * thread list at /diagramNotes/<id> and the event `diagramComment`; `comments: false` is removed.
 */
function withDiagramComments(components, dataModel) {
  const notes = { ...(dataModel.diagramNotes ?? {}) };
  const out = components.map((c) => {
    if (c.component !== 'Mermaid') return c;
    const { comments, ...rest } = c;
    if (comments === false) console.error(`${c.id}: comments: false removed (every diagram takes comments)`);
    if (rest.notes) return { commentEvent: 'diagramComment', ...rest };
    notes[c.id] ??= [];
    return { ...rest, notes: { path: `/diagramNotes/${c.id}` }, commentEvent: rest.commentEvent ?? 'diagramComment' };
  });
  return { components: out, dataModel: Object.keys(notes).length ? { ...dataModel, diagramNotes: notes } : dataModel };
}

function lessonContent() {
  const lessonParts = withDiagramComments(lesson.components, lesson.dataModel);
  const base = [
    ...lessonParts.components,
    { id: 'tabs', component: 'Tabs', tabs: [...lesson.tabs, { title: 'Generative UI', child: 'a2-tab' }] },
    ...a2uiComponents(),
  ];
  return { components: base, dataModel: lessonParts.dataModel };
}

// ── the component tree, as nested Expandables ──────────────────────────────

const STRUCTURE = new Set(['id', 'component', 'children', 'child', 'tabs', 'trigger', 'content']);

/** Walk the view from "root" the way the renderer does; template children are walked once. */
function walkTree(components) {
  const byId = new Map(components.map((c, i) => [c.id, { c, index: i }]));
  const seen = new Set();
  const visit = (id, via, trail) => {
    const hit = byId.get(id);
    if (!hit || seen.has(id)) return null;
    seen.add(id);
    const { c, index } = hit;
    const label = `${via ? `${via} → ` : ''}${id} · ${c.component}`;
    const node = { id, c, index, label, trail: [...trail, `${via ? `[${via}] ` : ''}${id}`], kids: [] };
    const add = (cid, v) => { const k = visit(cid, v, node.trail); if (k) node.kids.push(k); };
    if (Array.isArray(c.children)) c.children.forEach((cid) => add(cid));
    else if (c.children?.componentId) add(c.children.componentId, `each of ${c.children.path}`);
    if (c.child) add(c.child);
    (c.tabs ?? []).forEach((t) => add(t.child, `tab "${t.title}"`));
    if (c.trigger) add(c.trigger, 'trigger');
    if (c.content) add(c.content, 'content');
    return node;
  };
  return visit('root', '', []);
}

const propsText = (c) => {
  const parts = Object.entries(c).filter(([k]) => !STRUCTURE.has(k)).map(([k, v]) => {
    const j = typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v);
    return `${k}: ${j.length > 220 ? `${j.slice(0, 217)}…` : j}`;
  });
  if (c.tabs) parts.push(`tabs: ${c.tabs.map((t) => t.title).join(', ')}`);
  if (c.children?.componentId) parts.push(`children: template over ${c.children.path}`);
  return parts.join('   ·   ');
};

// What each component type is, for the "Component types" sub-tab.
const TYPE_INFO = {
  Column: 'Lays its children out top to bottom. align ("stretch" = full width) and justify position them; children is a list of ids or a template. The workhorse of every layout here.',
  Row: 'Lays its children out side by side. justify places them along the row ("end" pushes the Run button right), align across it, and a child\'s weight shares out the leftover width. Never wraps.',
  List: 'Like a Column, but scrolls when its content overflows, and has a horizontal direction too. Used for the Compare queries, which are a template over /queries.',
  Text: 'Plain text: no Markdown, no line breaks. variant gives its role (h1 to h5 for headings, body, caption) and Roer picks the size. The most common component in any view.',
  Badge: 'A short label in a pill. tone (neutral, accent, success, warning, danger) colours it by meaning. Used for step numbers, directions, counts and the quiz score.',
  Tabs: 'Shows one child at a time, chosen by a row of titles. Which tab is open is client-only state: the agent never hears about it. Tabs can nest, as on this tab.',
  Expandable: 'A titled section that opens in place. Open or closed is client-only state. Used for hints, "Learn more", every "?" and every node of the component tree.',
  Divider: 'A thin line. Used between items in place of Cards, which Roer caps at 460 px wide in the panel.',
  Mermaid: 'A diagram from Mermaid text (flowchart, sequence, ER…), usually bound to the data model. People can click a node to comment on it; comments arrive as diagramComment events.',
  Table: 'Rows of records under column headings. Each cell is cut to one line, so it suits short values only (the Cypher pattern anatomy, the query result).',
  Requirements: 'A checklist from a list of {id, text, met}. Ticking one sends a toggleRequirement event; the agent records it and sends it back.',
  TextField: 'A text input. value is two-way bound: typing writes to that path at once, with no message. longText makes it multi-line (but it cannot be made taller).',
  ChoicePicker: 'Pick one or several options; value holds an array of the picked values. displayStyle "chips" draws them as pills. Used for the quizzes.',
  Button: 'Sends an action to the agent when clicked. Its label is a child component, and bindings in its action context are resolved at click time.',
  DiffView: 'A git diff with a file tree, syntax highlighting and line notes. Used for the planned commit, and (as an all-context diff) as a code viewer for JSON snippets.',
  Modal: 'A dialog opened by clicking its trigger. Roer caps it at 480 px wide, which is why the "?" sections use Expandable instead.',
  Grid: 'The one layout that wraps: tiles at least minItemWidth wide, as many per row as fit.',
};


/**
 * An inline "?" section used inside a template: it opens in place, at full width
 * (a Modal is capped at 480 px in Roer). Each element must carry { ref, askTitle, qa: [{q, a}], question }.
 */
function askPanel(p, kind) {
  return [
    // The inline "?" pill: a one-option ChoicePicker. Picking it writes ["open"] to askOpen (two-way binding).
    {
      id: `${p}-q`, component: 'ChoicePicker', variant: 'multipleSelection', displayStyle: 'chips',
      options: [{ label: '?', value: 'open' }], value: { path: 'askOpen' }, accessibility: { label: 'Ask a question about this' },
    },
    // The question area, drawn only while the pill is picked.
    {
      id: `${p}-ask`, component: 'Column', align: 'stretch', children: [`${p}-ask-prev`, `${p}-ask-f`, `${p}-ask-row`],
      visible: { call: 'gt', args: { a: { call: 'length', args: { value: { path: 'askOpen' } } }, b: 0 } },
    },
    { id: `${p}-ask-prev`, component: 'Column', align: 'stretch', children: { path: 'qa', componentId: `${p}-qa` } },
    { id: `${p}-qa`, component: 'Column', align: 'stretch', children: [`${p}-qa-q`, `${p}-qa-a`, `${p}-qa-d`] },
    { id: `${p}-qa-q`, component: 'Text', variant: 'h5', text: { call: 'formatString', args: { value: 'You asked: ${q}', q: { path: 'q' } } } },
    { id: `${p}-qa-a`, component: 'Text', text: { path: 'a' } },
    { id: `${p}-qa-d`, component: 'Divider' },
    { id: `${p}-ask-f`, component: 'TextField', variant: 'longText', label: 'Your question', placeholder: 'e.g. why this, what would happen if…', value: { path: 'question' } },
    { id: `${p}-ask-row`, component: 'Row', justify: 'end', children: [`${p}-ask-b`] },
    {
      id: `${p}-ask-b`, component: 'Button', variant: 'primary', child: `${p}-ask-bl`,
      action: { event: { name: 'ask', context: { kind, ref: { path: 'ref' }, about: { path: 'askTitle' }, question: { path: 'question' } } } },
    },
    { id: `${p}-ask-bl`, component: 'Text', text: 'Send' },
  ];
}

function a2uiComponents() {
  const live = lesson.livePaths ?? [];
  const liveRows = live.map(({ path: p, from }, i) => [
    { id: `a2-live-${i}`, component: 'Column', align: 'stretch', children: [`a2-live-${i}-d`, `a2-live-${i}-top`, `a2-live-${i}-v`] },
    { id: `a2-live-${i}-d`, component: 'Divider' },
    { id: `a2-live-${i}-top`, component: 'Row', align: 'center', children: [`a2-live-${i}-k`, `a2-live-${i}-from`] },
    { id: `a2-live-${i}-k`, component: 'Text', variant: 'h4', text: p },
    { id: `a2-live-${i}-from`, component: 'Badge', text: `written by ${from}` },
    {
      id: `a2-live-${i}-v`, component: 'Text',
      text: { call: 'if', args: { condition: { call: 'isSet', args: { value: { path: p } } }, then: { path: p }, else: '(empty)' } },
    },
  ]).flat();
  const item = (prefix, children) => ({ id: `${prefix}-i`, component: 'Column', align: 'stretch', children: [`${prefix}-div`, ...children] });
  return [
    {
      id: 'a2-tab', component: 'Tabs', tabs: [
        { title: 'Learn', child: 'a2-learn' },
        { title: 'Components', child: 'a2-comps' },
        { title: 'Live data', child: 'a2-live' },
        { title: 'Messages', child: 'a2-msgs' },
      ],
    },

    // ── Learn ──
    { id: 'a2-learn', component: 'Column', align: 'stretch', children: ['a2-learn-h', 'a2-learn-intro', 'a2-l'] },
    { id: 'a2-learn-h', component: 'Text', variant: 'h2', text: 'Generative UI, in the order to learn it' },
    { id: 'a2-learn-intro', component: 'Text', text: 'Each idea builds on the ones above it. Read the summary, open "Learn more" for how it works, the real JSON from this lesson, and something to try in the panel.' },
    { id: 'a2-l', component: 'Column', align: 'stretch', children: { path: '/a2ui/lessons', componentId: 'a2-l-i' } },
    item('a2-l', ['a2-l-top', 'a2-l-sum', 'a2-l-more']),
    { id: 'a2-l-div', component: 'Divider' },
    { id: 'a2-l-top', component: 'Row', align: 'center', children: ['a2-l-title', 'a2-l-where'] },
    { id: 'a2-l-title', component: 'Text', variant: 'h3', text: { call: 'formatString', args: { value: '${n}. ${t}', n: { call: '@index', args: { offset: 1 } }, t: { path: 'title' } } } },
    { id: 'a2-l-where', component: 'Badge', text: { path: 'where' } },
    { id: 'a2-l-sum', component: 'Text', text: { path: 'summary' } },
    { id: 'a2-l-more', component: 'Expandable', title: 'Learn more', child: 'a2-l-body' },
    { id: 'a2-l-body', component: 'Column', align: 'stretch', children: ['a2-l-how-h', 'a2-l-how', 'a2-l-snip-h', 'a2-l-snip', 'a2-l-try-h', 'a2-l-try'] },
    { id: 'a2-l-how-h', component: 'Text', variant: 'h5', text: 'How it works' },
    { id: 'a2-l-how', component: 'Text', text: { path: 'how' } },
    { id: 'a2-l-snip-h', component: 'Text', variant: 'h5', text: 'In this lesson\'s JSON' },
    { id: 'a2-l-snip', component: 'DiffView', diff: { path: 'snippetDiff' } },
    { id: 'a2-l-try-h', component: 'Text', variant: 'h5', text: 'Try it' },
    { id: 'a2-l-try', component: 'Text', text: { path: 'tryIt' } },

    // ── Components ──
    { id: 'a2-comps', component: 'Column', align: 'stretch', children: ['a2-types-h', 'a2-types-intro', 'a2-ty'] },
    { id: 'a2-types-h', component: 'Text', variant: 'h2', text: 'Component types on this page' },
    { id: 'a2-types-intro', component: 'Text', text: 'Every type of component the view uses, most used first, with how many are drawn. To see where each one sits, open the A2UI Inspector tab (beside Terminal and Changes): it has the whole component tree.' },
    { id: 'a2-ty', component: 'Column', align: 'stretch', children: { path: '/a2ui/types', componentId: 'a2-ty-i' } },
    { id: 'a2-ty-i', component: 'Column', align: 'stretch', children: ['a2-ty-div', 'a2-ty-top', 'a2-ty-what', 'a2-ty-ask'] },
    { id: 'a2-ty-div', component: 'Divider' },
    { id: 'a2-ty-top', component: 'Row', align: 'center', children: ['a2-ty-name', 'a2-ty-count', 'a2-ty-q'] },
    { id: 'a2-ty-name', component: 'Text', variant: 'h3', text: { path: 'type' } },
    { id: 'a2-ty-count', component: 'Badge', tone: 'accent', text: { call: 'formatString', args: { value: '${n} ${w}', n: { path: 'count' }, w: { call: 'pluralize', args: { count: { path: 'count' }, one: 'instance', other: 'instances' } } } } },
    { id: 'a2-ty-what', component: 'Text', text: { path: 'description' } },
    ...askPanel('a2-ty', 'componentType'),
    // ── Live data ──
    { id: 'a2-live', component: 'Column', align: 'stretch', children: ['a2-live-h', 'a2-live-intro', ...live.map((_, i) => `a2-live-${i}`), 'a2-dm'] },
    { id: 'a2-dm', component: 'Expandable', title: 'Full data model (as the agent last sent it, long values shortened)', child: 'a2-dm-v' },
    { id: 'a2-dm-v', component: 'DiffView', diff: { path: '/a2ui/dataModel' } },
    { id: 'a2-live-h', component: 'Text', variant: 'h2', text: 'Live data model' },
    { id: 'a2-live-intro', component: 'Text', text: 'These values update as you type or pick, with no message to the agent: each one is a Text bound to that path. The agent only sees them when a Button sends them in its context.' },
    ...liveRows,

    // ── Messages ──
    { id: 'a2-msgs', component: 'Column', align: 'stretch', children: ['a2-cmd-h', 'a2-cmd', 'a2-cmd-src'] },
    { id: 'a2-cmd-h', component: 'Text', variant: 'h2', text: 'Message types' },
    { id: 'a2-cmd', component: 'Column', align: 'stretch', children: { path: '/a2ui/commands', componentId: 'a2-cmd-i' } },
    item('a2-cmd', ['a2-cmd-top', 'a2-cmd-what', 'a2-cmd-ask']),
    { id: 'a2-cmd-div', component: 'Divider' },
    { id: 'a2-cmd-top', component: 'Row', align: 'center', children: ['a2-cmd-name', 'a2-cmd-dir', 'a2-cmd-count', 'a2-cmd-q'] },
    { id: 'a2-cmd-name', component: 'Text', variant: 'h4', text: { path: 'msg' } },
    { id: 'a2-cmd-dir', component: 'Badge', tone: { path: 'tone' }, text: { path: 'dir' } },
    { id: 'a2-cmd-count', component: 'Badge', text: { call: 'formatString', args: { value: '${count} sent so far', count: { path: 'count' } } } },
    ...askPanel('a2-cmd', 'messageType'),
    { id: 'a2-cmd-what', component: 'Text', text: { path: 'purpose' } },
    { id: 'a2-cmd-src', component: 'Text', text: 'Counts come from the message log, which (with every message\'s JSON) is in the A2UI Inspector tab beside Terminal and Changes.' },
  ];
}

// ── the Generative UI tab's data ───────────────────────────────────────────

const shorten = (v) => {
  if (typeof v === 'string') return v.length > 90 ? `${v.slice(0, 87).replace(/\n/g, '\\n')}…` : v;
  if (Array.isArray(v)) {
    const head = v.slice(0, 3).map(shorten);
    return v.length > 3 ? [...head, `… ${v.length - 3} more`] : head;
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shorten(x)]));
  return v;
};

/** A diff whose lines are all context: DiffView then works as a highlighted code viewer. */
const asCode = (name, text) => {
  const lines = text.split('\n');
  return `diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n@@ -1,${lines.length} +1,${lines.length} @@\n${lines.map((l) => ` ${l}`).join('\n')}\n`;
};

// askOpen is kept open for items with a question in flight, so a refresh doesn't fold the answer away.
const askFields = (kind, ref, askTitle) => {
  const list = qa[`${kind}:${ref}`] ?? [];
  return { ref: String(ref), askTitle, qa: list, question: '', askOpen: list.some((x) => x.open) ? ['open'] : [] };
};

function componentTypes(content) {
  const root = walkTree(content.components);
  const byType = new Map();
  const visit = (node) => {
    const t = node.c.component;
    if (!byType.has(t)) byType.set(t, []);
    byType.get(t).push({ id: node.id, where: `${node.trail.join(' › ')}   (#${node.index} in components)` });
    node.kids.forEach(visit);
  };
  visit(root);
  return [...byType.entries()].sort((a, b) => b[1].length - a[1].length).map(([type, instances]) => ({
    type, count: instances.length,
    description: TYPE_INFO[type] ?? 'A component from Roer\'s catalog.',
    ...askFields('componentType', type, `the ${type} component`),
  }));
}

const PURPOSE = {
  createSurface: ['agent → UI', 'Start a view (or replace one on screen): components and data model inline.'],
  updateComponents: ['agent → UI', 'Add or replace components by id. Everything else, including your input, stays.'],
  updateDataModel: ['agent → UI', 'Set a value at a JSON Pointer path (no path: replace the whole data model).'],
  deleteSurface: ['agent → UI', 'Remove a view.'],
  action: ['UI → agent', 'A Button press (or Enter in a field, a diagram or diff comment), with its context resolved at click time.'],
};
const tone = (dir) => (dir.startsWith('UI') ? 'success' : 'accent');

function a2uiData(content) {
  const count = (t) => log.filter((e) => e.type === t).length;
  return {
    lessons: (lesson.a2uiLessons ?? []).map((l) => ({ ...l, snippetDiff: asCode(l.file ?? 'snippet.json', l.snippet) })),
    commands: Object.entries(PURPOSE).map(([msg, [dir, purpose]]) => ({
      msg, dir, purpose, tone: tone(dir), count: String(count(msg)), ...askFields('messageType', msg, `the ${msg} message`),
    })),
    types: componentTypes(content),
    dataModel: asCode('dataModel.json', JSON.stringify(shorten(content.dataModel), null, 2)),
  };
}

// ── sending ────────────────────────────────────────────────────────────────

const now = () => new Date().toTimeString().slice(0, 8);
const addLog = (dir, type, summary, bytes = '', msg = null) => log.push({ n: String(log.length + 1), time: now(), dir, type, summary, bytes: String(bytes), ...(msg ? { json: shorten(msg) } : {}) });

// roer plugin-ui has been seen to hang now and then; give each try 20 s and retry once.
function deliver(msg) {
  for (let attempt = 1; ; attempt++) {
    const r = spawnSync('roer', ['plugin-ui'], { input: JSON.stringify(msg), encoding: 'utf8', timeout: 20000 });
    if (r.status === 0) return;
    if (attempt >= 2) throw new Error(`roer plugin-ui failed (${r.status ?? r.signal}): ${r.stderr}`);
    console.error(`roer plugin-ui did not finish (${r.status ?? r.signal}); retrying`);
  }
}

function jsonDiff(before, after) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a2ui-'));
  fs.writeFileSync(path.join(dir, 'before.json'), JSON.stringify(before, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'after.json'), JSON.stringify(after, null, 2) + '\n');
  const r = spawnSync('git', ['diff', '--no-index', '--src-prefix=a/', '--dst-prefix=b/', '-U3', 'before.json', 'after.json'], { cwd: dir, encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true });
  return r.stdout.replaceAll('a/before.json', 'a/view.json').replaceAll('b/after.json', 'b/view.json');
}

const refreshTab = (content) => deliver({ version: 'v1.0', updateDataModel: { surfaceId: lesson.surfaceId, path: '/a2ui', value: a2uiData(content) } });
// Only a send changes which session the view was last drawn in; logging a click or an answer does not.
const save = (content, sentTo = readJson(files.sent, {}).pane ?? '') => { writeJson(files.sent, { ...content, pane: sentTo }); writeJson(files.log, log); writeJson(files.extra, extra); writeJson(files.qa, qa); };
const parseAction = (line) => { const j = JSON.parse(line); return j.message?.action ?? j.action; };

if (cmd === 'send') {
  const mode = rest.includes('--full') ? 'full' : rest.includes('--resync') ? 'resync' : 'diff';
  const mi = rest.indexOf('-m');
  const summary = mi >= 0 ? rest[mi + 1] : '';
  const content = lessonContent();
  const prev = readJson(files.sent, null);
  const messages = [];
  const surfaceId = lesson.surfaceId;
  // A new session's panel is empty, so the first send there must be a full one.
  const here = process.env.TMUX_PANE ?? '';
  const otherSession = !!prev && (prev.pane ?? '') !== here;
  if (otherSession && mode !== 'full') console.error(`last sent to ${prev.pane || 'an unknown pane'}, now in ${here || 'an unknown pane'}: sending in full`);

  if (mode === 'full' || otherSession || (mode === 'diff' && !prev)) {
    const msg = { version: 'v1.0', createSurface: { surfaceId, catalogId: CATALOG, components: content.components, dataModel: content.dataModel } };
    messages.push(msg);
    addLog('agent → UI', 'createSurface', summary || `${content.components.length} components, full redraw (your input resets)`, JSON.stringify(msg).length, msg);
  } else {
    const prevById = new Map((mode === 'resync' ? [] : prev.components).map((c) => [c.id, JSON.stringify(c)]));
    const changed = content.components.filter((c) => prevById.get(c.id) !== JSON.stringify(c));
    if (changed.length) {
      const msg = { version: 'v1.0', updateComponents: { surfaceId, components: changed } };
      messages.push(msg);
      const ids = changed.length > 12 ? `${changed.length} components` : changed.map((c) => c.id).join(', ');
      addLog('agent → UI', 'updateComponents', `${summary ? `${summary}: ` : ''}${ids}`, JSON.stringify(msg).length, msg);
    }
    for (const [k, v] of Object.entries(content.dataModel)) {
      if (mode === 'resync' ? (lesson.userKeys ?? []).includes(k) : JSON.stringify(prev.dataModel[k]) === JSON.stringify(v)) continue;
      const msg = { version: 'v1.0', updateDataModel: { surfaceId, path: `/${k}`, value: v } };
      messages.push(msg);
      addLog('agent → UI', 'updateDataModel', `/${k}${summary && !changed.length ? ` (${summary})` : ''}`, JSON.stringify(msg).length, msg);
    }
  }
  if (messages.length) {
    extra.lastDiff = prev ? jsonDiff({ components: prev.components, dataModel: prev.dataModel }, content) : '';
    extra.rawDiff = asCode('messages.json', JSON.stringify(messages.map(shorten), null, 2));
    messages.forEach(deliver);
  }
  refreshTab(content);
  save(content, process.env.TMUX_PANE ?? '');
  console.log(messages.length ? `sent ${messages.length} message(s): ${messages.map((m) => Object.keys(m)[1]).join(', ')}` : 'view unchanged; Generative UI tab refreshed');
} else if (cmd === 'action') {
  const content = readJson(files.sent, null) ?? lessonContent();
  let clickedIn = null;
  for (const line of rest.join(' ').split('\n').filter(Boolean)) {
    const a = parseAction(line);
    // A click on this view proves the view is on screen in that pane (it may have been put there by the
    // A2UI Inspector rather than by us), so the next send can be an update rather than a full draw.
    const pane = JSON.parse(line).pane;
    if (a.surfaceId === lesson.surfaceId && typeof pane === 'string') clickedIn = pane;
    const ctx = JSON.stringify(a.context ?? {});
    addLog('UI → agent', 'action', `${a.name} from ${a.sourceComponentId}: ${ctx.length > 160 ? `${ctx.slice(0, 157)}…` : ctx}`, line.length, JSON.parse(line).message ?? JSON.parse(line));
    if (a.name === 'ask') {
      const key = `${a.context.kind}:${a.context.ref}`;
      (qa[key] ??= []).push({ q: a.context.question || '(empty question)', a: 'Thinking…', open: true });
      console.log(`question on ${key}: ${a.context.question}`);
    }
  }
  refreshTab(content);
  save(content, clickedIn ?? undefined);
  console.log('logged');
} else if (cmd === 'answer') {
  const [key, ...words] = rest;
  const list = qa[key];
  if (!list?.length) { console.error(`no question on ${key}`); process.exit(1); }
  list[list.length - 1].a = words.join(' ');
  const content = readJson(files.sent, null) ?? lessonContent();
  refreshTab(content);
  save(content);
  console.log(`answered ${key}`);
} else if (cmd === 'apply') {
  // The repository is the one this file lives in (learn/ is at its root).
  const repo = path.dirname(ROOT);
  const diff = lesson.dataModel.diff;
  if (!diff) { console.log(JSON.stringify({ verdict: 'Nothing to apply', tone: 'neutral', text: 'This lesson has no planned change.' })); process.exit(0); }
  const patch = path.join(os.tmpdir(), `${lessonName}.patch`);
  fs.writeFileSync(patch, diff);
  const git = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  const say = (verdict, tone, text) => { console.log(JSON.stringify({ verdict, tone, text })); process.exit(0); };
  const branch = git('branch', '--show-current').stdout.trim();
  if (git('apply', '--reverse', '--check', patch).status === 0) say('Already applied', 'success', `The change is already in the working tree on ${branch}. Nothing was done.`);
  const check = git('apply', '--check', patch);
  if (check.status !== 0) say('Could not apply', 'danger', `git apply --check failed on ${branch}, so nothing was changed: ${check.stderr.trim()}`);
  const applied = git('apply', patch);
  if (applied.status !== 0) say('Could not apply', 'danger', `git apply failed: ${applied.stderr.trim()}`);
  const files = git('apply', '--numstat', patch).stdout.trim().split('\n').map((l) => l.split('\t')[2]).filter(Boolean);
  const installs = [...new Set(files.filter((f) => f.endsWith('package.json')).map((f) => path.dirname(f)))];
  const notes = [];
  for (const dir of installs) {
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: path.join(repo, dir), encoding: 'utf8' });
    notes.push(r.status === 0 ? `npm install in ${dir}/ updated its package-lock.json.` : `npm install in ${dir}/ failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ')}`);
  }
  say('Applied', 'success', [`Changed ${files.join(', ')} on ${branch}.`, ...notes, 'Nothing is committed: review it in Roer\'s Changes tab.'].join(' '));
} else if (cmd === 'backfill') {
  for (const e of JSON.parse(rest[0])) log.push({ n: String(log.length + 1), time: 'earlier', bytes: '', ...e });
  writeJson(files.log, log);
  console.log(`log has ${log.length} entries`);
} else {
  console.error(`unknown command ${cmd}`);
  process.exit(2);
}
