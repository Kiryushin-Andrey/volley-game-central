#!/usr/bin/env node
// Sends a lesson view to Roer's Generative UI panel. Each lesson (lessons/step-NN.mjs) gets a "Generative UI" tab with
// that step's A2UI ideas; how a view is built (component tree, types, data model, every message) is in the A2UI
// Inspector extension, which records what the panel receives.
//
//   node learn/a2ui.mjs send <lesson> [--full | --resync] [-m "what changed"]
//       default: send only what changed since the last send (updateComponents / updateDataModel)
//       --full:   createSurface (redraws everything; the person's input resets)
//       --resync: every component + every non-user data key as updates (input survives);
//                 use when the last-sent state is lost
//       A send also uses a full draw when the last one went to another session (a new session's panel is empty).
//   node learn/a2ui.mjs action <lesson> '<line from read_ui_actions>'
//       note which pane a click came from (the view is on screen there), so the next send can be an update
//   node learn/a2ui.mjs apply <lesson>
//       apply the lesson's Changes patch (dataModel.diff) to the working tree: git apply --check, git apply, then
//       npm install where a package.json changed. Never commits. Prints {verdict, tone, text} for /changesResult.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CATALOG = 'roer:catalog/1';

const [cmd, lessonName, ...rest] = process.argv.slice(2);
if (!cmd || !lessonName) {
  console.error('usage: a2ui.mjs send|action|apply <lesson> …');
  process.exit(2);
}
const stateDir = path.join(ROOT, 'state', lessonName);
fs.mkdirSync(stateDir, { recursive: true });
const sentFile = path.join(stateDir, 'sent.json');
const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));

/** Loaded only by the commands that need it, so an error in a lesson file cannot stop clicks from being noted. */
const loadLesson = async () => (await import(pathToFileURL(path.join(ROOT, 'lessons', `${lessonName}.mjs`)).href)).default;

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

/** A diff whose lines are all context: DiffView then works as a highlighted code viewer. */
const asCode = (name, text) => {
  const lines = text.split('\n');
  return `diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n@@ -1,${lines.length} +1,${lines.length} @@\n${lines.map((l) => ` ${l}`).join('\n')}\n`;
};

/** The "Generative UI" tab: this step's A2UI ideas, one templated item each. */
const learnComponents = [
  { id: 'a2-learn', component: 'Column', align: 'stretch', children: ['a2-learn-h', 'a2-learn-intro', 'a2-l'] },
  { id: 'a2-learn-h', component: 'Text', variant: 'h2', text: 'Generative UI on this step' },
  {
    id: 'a2-learn-intro', component: 'Text',
    text: 'The A2UI ideas this lesson uses, in the order to learn them. Open "Learn more" for how each works, the real JSON from this lesson, and something to try. To see the whole view as JSON (its component tree, component types, data model and every message), open the A2UI Inspector tab beside Terminal and Changes.',
  },
  { id: 'a2-l', component: 'Column', align: 'stretch', children: { path: '/a2uiLessons', componentId: 'a2-l-i' } },
  { id: 'a2-l-i', component: 'Column', align: 'stretch', children: ['a2-l-div', 'a2-l-top', 'a2-l-sum', 'a2-l-more'] },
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
];

function lessonContent(lesson) {
  const parts = withDiagramComments(lesson.components, lesson.dataModel);
  const components = [
    ...parts.components,
    { id: 'tabs', component: 'Tabs', tabs: [...lesson.tabs, { title: 'Generative UI', child: 'a2-learn' }] },
    ...learnComponents,
  ];
  const a2uiLessons = (lesson.a2uiLessons ?? []).map((l) => ({ ...l, snippetDiff: asCode(l.file ?? 'snippet.json', l.snippet) }));
  return { components, dataModel: { ...parts.dataModel, a2uiLessons } };
}

// ── sending ────────────────────────────────────────────────────────────────

// roer plugin-ui has been seen to hang now and then; give each try 20 s and retry once.
function deliver(msg) {
  for (let attempt = 1; ; attempt++) {
    const r = spawnSync('roer', ['plugin-ui'], { input: JSON.stringify(msg), encoding: 'utf8', timeout: 20000 });
    if (r.status === 0) return;
    if (attempt >= 2) throw new Error(`roer plugin-ui failed (${r.status ?? r.signal}): ${r.stderr}`);
    console.error(`roer plugin-ui did not finish (${r.status ?? r.signal}); retrying`);
  }
}

if (cmd === 'send') {
  const lesson = await loadLesson();
  const mode = rest.includes('--full') ? 'full' : rest.includes('--resync') ? 'resync' : 'diff';
  const content = lessonContent(lesson);
  const prev = readJson(sentFile, null);
  const surfaceId = lesson.surfaceId;
  const messages = [];
  const here = process.env.TMUX_PANE ?? '';
  const otherSession = !!prev && (prev.pane ?? '') !== here;
  if (otherSession && mode !== 'full') console.error(`last sent to ${prev.pane || 'an unknown pane'}, now in ${here || 'an unknown pane'}: sending in full`);

  if (mode === 'full' || otherSession || !prev) {
    messages.push({ version: 'v1.0', createSurface: { surfaceId, catalogId: CATALOG, components: content.components, dataModel: content.dataModel } });
  } else {
    const prevById = new Map((mode === 'resync' ? [] : prev.components).map((c) => [c.id, JSON.stringify(c)]));
    const changed = content.components.filter((c) => prevById.get(c.id) !== JSON.stringify(c));
    if (changed.length) messages.push({ version: 'v1.0', updateComponents: { surfaceId, components: changed } });
    for (const [k, v] of Object.entries(content.dataModel)) {
      const skip = mode === 'resync' ? (lesson.userKeys ?? []).includes(k) : JSON.stringify(prev.dataModel?.[k]) === JSON.stringify(v);
      if (!skip) messages.push({ version: 'v1.0', updateDataModel: { surfaceId, path: `/${k}`, value: v } });
    }
  }
  messages.forEach(deliver);
  writeJson(sentFile, { surfaceId, pane: here, ...content });
  console.log(messages.length ? `sent ${messages.length} message(s): ${messages.map((m) => Object.keys(m)[1]).join(', ')}` : 'view unchanged');
} else if (cmd === 'action') {
  // A click on this view proves the view is on screen in that pane (it may have been put there by the A2UI Inspector
  // rather than by us), so the next send can be an update rather than a full draw.
  const sent = readJson(sentFile, null);
  const surfaceId = sent?.surfaceId ?? (await loadLesson()).surfaceId;
  let clickedIn = null;
  for (const line of rest.join(' ').split('\n').filter(Boolean)) {
    const j = JSON.parse(line);
    const a = j.message?.action ?? j.action;
    if (a?.surfaceId === surfaceId && typeof j.pane === 'string') clickedIn = j.pane;
  }
  if (sent && clickedIn) writeJson(sentFile, { ...sent, pane: clickedIn });
  console.log(clickedIn ? `noted: on screen in ${clickedIn}` : 'noted');
} else if (cmd === 'apply') {
  const lesson = await loadLesson();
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
  const changedFiles = git('apply', '--numstat', patch).stdout.trim().split('\n').map((l) => l.split('\t')[2]).filter(Boolean);
  const installs = [...new Set(changedFiles.filter((f) => f.endsWith('package.json')).map((f) => path.dirname(f)))];
  const notes = [];
  for (const dir of installs) {
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: path.join(repo, dir), encoding: 'utf8' });
    notes.push(r.status === 0 ? `npm install in ${dir}/ updated its package-lock.json.` : `npm install in ${dir}/ failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ')}`);
  }
  say('Applied', 'success', [`Changed ${changedFiles.join(', ')} on ${branch}.`, ...notes, 'Nothing is committed: review it in Roer\'s Changes tab.'].join(' '));
} else {
  console.error(`unknown command ${cmd}`);
  process.exit(2);
}
