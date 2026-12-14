# Neo4j course: migrating volley-game-central from PostgreSQL to Neo4j

A learning project, not for production. At the end, this branch (`learn/neo4j-migration`)
must be fully working on Neo4j. This folder, `learn/`, is the course's tooling and lessons; it exists only on this branch. Each step is one small change
that teaches one thing, with an interactive lesson in Roer's Generative UI panel. Each lesson
also teaches A2UI (generative UI) itself.

**One step per session is fine.** Start a new session in `~/volley-game-central`, on this branch, and run
`/neo4j-course` (the skill is `.agents/skills/neo4j-course`, also only on this branch). It reads this file, shows the current step's lesson in that session's panel,
and carries on. Update "Progress" below at the end of every step.

## Progress

| Step | Status | Notes |
|------|--------|-------|
| 0 · Hello, graph | **done** (2026-11-15) | Neo4j in docker-compose (7474/7687, neo4j/devpassword), neo4j-driver 5.28.1, `npm run neo4j:hello`. Open: the project's Postgres can't start, because another server holds localhost:5432 (no `volley_game_central` there), so "Run on both" runs Neo4j only. Decide: map Postgres to 5433, or stop the other server. |
| 1 · Modelling workshop | **done** (2026-11-16) | ADR 1 `docs/adr/0001-neo4j-graph-model.md`: 8 labels, 15 relationship types, 6 rules. From the person's question: every link to a user points at the user, so `(:Registration)-[:REGISTERED_BY]->(:User)`. |
| 2 · Relationship or node? | **done** (2026-11-30; moved on with the exercise open) | `docs/adr/0002-registration-is-a-node.md`: both shapes measured (db hits), a registration stays a node. |
| 3 · The repository seam | refactor applied and committed (2026-12-06); 3 review notes and the quizzes still open | `UserRepository` port, `pgUserRepository`, one `STORAGE` switch (D1); 4 files rewired; tsc ✓, 67/67 tests before and after. Postgres moved to 15432 (D2). |
| 4 · Driver fundamentals | **done** (2026-12-06) | `backend/src/neo4j/`: one lazy driver, `read`/`write` over transaction functions, mappers for the float, 64-bit integer and UTC traps (plus invalid dates, from the person's playground try); 72/72 tests. |
| 5 · Schema without migrations | **done** (2026-12-09) | `backend/src/neo4j/schema.ts`: 8 uniqueness constraints (composite for AdminSlot: node keys are Enterprise), 5 indexes incl. a full-text `user_search` (from the person's question: text indexes would not serve case-insensitive search); `npm run neo4j:schema`; 78/78 tests (Neo4j tests skip without it). |
| 6 · Integer IDs | **done** (2026-12-09) | `backend/src/neo4j/ids.ts`: `nextId` (one statement under the node's lock; no gaps) and `ensureSequenceAtLeast`; `sequence_name` constraint. Race lab: read-then-write gave 58 duplicates among 60 writers, the safe statement none. 82/82 tests. |
| 7 · Users on Neo4j | **done** (2026-12-14) | `Neo4jUserRepository` + one contract run on both databases (9/9 each), the Postgres LIKE-escaping fix, and the codec refactor from the person's question about `unknown` (per-field parsers + `recordMapper` in `mappers.ts`, `Same` guards in the readers): 101/101 tests. Open: the quiz (4/4) and the unblock exercise were never sent from the panel. |
| 8 · Auth sessions | **done** (2026-12-14) | `AuthSessionRepository` port + both implementations + contract (8/8 each); `routes/auth.ts` rewired to the port (its users-table queries stay on Drizzle until UserRepository grows those methods, D1). The contract caught node-postgres returning `count(*)` as a string. Lesson on the panel: the purge form (DateTimeInput + CheckBox + Button) and 7 review notes. Open: the person works through the lesson. |
| 9–16 | not started | |

Current step: **8**, lesson shown, code committed. Next action: the person works through the lesson. On `purgeSessions` {before, onlyUnused}: `running: true` and send, `node learn/lessons/step-08/purge.mjs '<before>' '<onlyUnused>'`, then the outcome at `/purgeResult` and `running: false` and send. On the notes: `action step-08`, record in `step-08/review.json` (a question gets the person's text and my reply under `replies`), and send. On Apply: it will say "Already applied" — the patch is in the tree and committed.

## The steps

| # | Step | Code change | Lesson focus |
|---|------|-------------|--------------|
| 0 | Hello, graph | Neo4j in docker-compose, neo4j-driver, hello script | Nodes, labels, properties, CREATE/MATCH/RETURN |
| 1 | Modelling workshop | Docs only: ADR + model diagram | Tables → labels, foreign keys → relationships |
| 2 | Relationship or node? | Docs + sample data | Relationships with properties vs intermediate nodes (Registration) |
| 3 | The repository seam | UserRepository interface + Postgres implementation, routes rewired | Ports and adapters |
| 4 | Driver fundamentals | neo4j/ module: driver, sessions, executeRead/Write, mappers | Sessions, retries, Integer and DateTime |
| 5 | Schema without migrations | Idempotent constraints/indexes runner | Constraints, node keys, indexes |
| 6 | Integer IDs | Sequence counter nodes | No serial; atomic increments, locks |
| 7 | Users on Neo4j | Neo4jUserRepository + shared contract tests | MERGE, SET, OPTIONAL MATCH |
| 8 | Auth sessions | AuthSessionRepository | Standalone nodes, DETACH DELETE |
| 9 | Games | GameRepository | Temporal functions, ORDER BY / SKIP / LIMIT |
| 10 | Registrations and waitlist | RegistrationRepository | count, collect, WITH, ordering in groups |
| 11 | Admin slots and priority players | Two repositories | Composite node keys, traversals |
| 12 | Payments and Bunq credentials | Two repositories | Multi-write transactions, cascades by hand |
| 13 | Spot offers | SpotOfferRepository | No partial unique indexes; concurrency |
| 14 | Data migration (ETL) | Postgres → Neo4j script | UNWIND batches, idempotent MERGE, verification |
| 15 | Cutover | STORAGE=neo4j default, CI/E2E on Neo4j, Drizzle removed | Test infrastructure |
| 16 | Bonus: graph-native features | Read-only endpoints | Variable-length paths, shortestPath |

**`learn/PLAN.md` has a brief for every step** (goal, files, Cypher concepts, the A2UI idea it introduces, the lesson,
and what it needs and promises) plus the decisions that shape the plan. Read the current step's brief before writing
its lesson, and update the briefs when a step turns out differently.

One `STORAGE=postgres|neo4j` switch for the whole backend (PLAN.md, D1); each repository has one contract test suite
that runs against both.

## How a step goes

0. Read the step's brief in `learn/PLAN.md`; write `learn/lessons/step-NN.mjs` from it if it does not exist yet.
1. Show the step's lesson: `node learn/a2ui.mjs send step-NN --full`.
2. Implement the step's small change on this branch, as its own commit.
3. Make the lesson live: Compare runs real queries, exercises are checked by running them.
4. Stop. The person reviews and plays with the lesson; answer their clicks and questions.
5. Update "Progress" above and commit. (No `save_ui`: the A2UI Inspector and `send --full` bring a view back.)

## The tooling

Run from the repository root.

- `learn/lessons/step-NN.mjs`: one lesson, the source of truth for its view (surface `neo4j-step-NN`).
- `learn/a2ui.mjs`: sends a lesson. Its "Generative UI" tab shows the step's A2UI ideas (`a2uiLessons` in the lesson file).
  - `send <lesson> [--full | --resync]` sends only what changed since the last send. It uses a full draw when the last
    send went to another session, or with `--full`. A full draw resets the person's input.
  - `action <lesson> '<click line>'` notes which pane a click came from, so the next send can be an update.
  - `apply <lesson>` applies the lesson's Changes patch (`dataModel.diff`) to the working tree when the person presses
    "Apply to working directory" (event `applyChanges`): `git apply --check`, `git apply`, then `npm install` where a
    `package.json` changed. It never commits. Put its JSON output in the lesson's `changesResult` and send.
- `learn/sandbox.mjs <sample.cypher | -> '<query>' [--profile]` runs a query on throwaway sample data in a transaction that
  is always rolled back, and prints `{columns, rows[, dbHits]}` or `{error}` as JSON. Use it to check exercises.
- `learn/playground.sh up|reset|down`: two extra Neo4j servers (compose profile `playground`) holding step 2's shapes,
  for the person to explore by hand. Shape A (relationship) at http://localhost:7475 (bolt 7688), shape B (node) at
  http://localhost:7476 (bolt 7689), neo4j / devpassword. `reset` reloads the sample data. Community edition has one user
  database per server, hence one server per shape.
- `learn/state/<lesson>/sent.json`: what was last sent, and to which pane. Ignored by git: it belongs to the sessions, not to the course.

The **A2UI Inspector** extension (installed in Roer, source `~/.roer/extension-drafts/a2ui-inspector`)
records every Generative UI message and click for any session. It shows each view's component tree, component types,
data model, message types and message log, and its "Redraw in panel" / "Show in this session" buttons put a view back
after Roer dropped it. How a view is built lives there, not in the lessons.

## Rules for the lessons (what the person asked for)

- Stop after each step; never batch steps.
- The panel's text is small: use heading variants rather than captions. Text is plain (no Markdown, no line breaks).
- No `Card` (capped at 460 px) or `Modal` (480 px): use a `Column` with `align: stretch` and `Divider`s.
- `Table` only for short values; it cuts cells to one line. For explanations, use templated item lists.
- No key/value rows made of two Texts in a Row; stack them.
- Every diagram takes comments. `a2ui.mjs` enforces it: a Mermaid without `notes` gets threads at `/diagramNotes/<its id>` and the
  event `diagramComment`, and `comments: false` is removed. On a comment, add the person's thread (author "You") with your reply
  to the lesson's notes for that diagram (`sourceComponentId` in the click says which), and send.
- Mermaid diagrams wide and short: LR chains, subgraphs stacked with TB plus `~~~`, one-line labels, stadium shapes.
- Minimal controls: an inline "?" pill (a one-option ChoicePicker chip toggling a `visible` area), with no title inside it.
- In extensions: dropdowns (`Select`) to pick one item, plain-language labels rather than raw ids.
