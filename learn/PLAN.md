# Course plan: a brief for every step

`README.md` has the outline and the progress; this file has what each step should contain, so a new session can
write the next lesson without re-deriving it. A brief is a starting point, not a contract: when a step turns out
differently (as `REGISTERED_BY` did in step 1), change its brief and the briefs it affects, in the same commit.

Every brief names:
- **Goal**: what the person can do or understand afterwards.
- **Code**: the files the step's change touches (its Changes tab patch).
- **Cypher / Neo4j**: the concepts the lesson teaches.
- **A2UI**: the one or two new generative-UI ideas the lesson introduces (on its Learn sub-tab).
- **Lesson**: what Concept, Compare (or its equivalent) and Exercise contain, and the sample data.
- **Needs / promises**: what it relies on from earlier steps, and what it leaves for later ones.

## Decisions that shape the plan

- **D1. One storage switch, not one per area** (decided 2026-11-30 by the person). The old idea of a
  `STORAGE` switch per area of the data cannot work: `routes/games.ts`, `registrationService.ts`, `unpaidService.ts`
  and `telegramService.ts` join users, games, registrations, payments and admins in single queries, and a query cannot
  join Postgres rows to Neo4j nodes. So: one `STORAGE=postgres|neo4j` for the whole backend. Repositories are shaped by
  use case (`rosterForGame(gameId)`, not `getRegistration(id)` plus `getUser(id)`), so each implementation does its
  joins natively: SQL joins in Postgres, traversals in Neo4j. Each step proves its repository with a contract test
  suite run against both databases. The app runs end to end on Neo4j once the last repository exists (step 13), and
  for real after the data migration (step 14).
- **D2. The project's Postgres runs on host port 15432** (decided 2026-11-30 as 5433; moved 2026-12-06 because another
  project's containers took 5433 as well). Other servers hold `localhost:5432` and `5433`.
  `docker-compose.yml` maps Postgres to 15432; `backend/.env` (local, ignored) and `backend/.env.example` say
  `POSTGRES_PORT=15432`; `backend/scripts/run-unit-tests.sh` defaults to 15432. CI is unchanged: it sets 5432 itself, and the
  E2E script keeps its 5432 default. Run tests with `set -a; . backend/.env; set +a; npm test` (baseline: 67 passing).
- **D3. Lessons run on sample data first.** Exercises and Compare queries run with `learn/sandbox.mjs` on throwaway data
  in a transaction that is rolled back. The person's database only changes when a step's code (or the ETL) writes to it.

## Who touches what (backend/src, today)

| Area | Files that use it besides `db/schema.ts` |
|------|------------------------------------------|
| users | almost everything; owned by `routes/users.ts`, `routes/usersAdmin.ts`, `routes/playerLevels.ts`, `middleware/auth.ts`, `utils/userResponse.ts`, `utils/dbQueryUtils.ts` |
| auth_sessions | `routes/auth.ts` |
| games | `services/gameService.ts`, `routes/games.ts`, `routes/gamesAdmin.ts`, `middleware/adminOrAssignedAdmin.ts`, `domain/gamePolicy.ts` |
| game_registrations | `services/registrationService.ts`, `utils/registrationEligibility.ts`, `routes/games.ts`, `routes/gamesAdmin.ts`, `services/unpaidService.ts`, `services/telegramService.ts` |
| game_administrators, priority_players | `routes/gameAdministrators.ts`, `routes/gameAdministratorsMe.ts`, `routes/priorityPlayers.ts`, `middleware/adminOrAssignedAdmin.ts`, `routes/games.ts`, `index.ts` |
| bunq_credentials, payment_requests | `services/bunqCredentialsService.ts`, `services/bunq/bunqPaymentRequestService.ts`, `routes/bunqConfig.ts`, `routes/webhooks.ts`, `services/unpaidService.ts` |
| spot_offers, spot_offer_invites | `services/spotOfferService.ts`, `services/spotOfferJobs.ts`, `services/registrationService.ts` |

Tests that hit the database today: `services/registrationService.test.ts`, `services/spotOfferService.test.ts`,
`services/bunq/bunqPaymentRequestService.test.ts`, `middleware/auth.test.ts` (run by `backend/scripts/run-unit-tests.sh`).

---

## Step 0 · Hello, graph (done)
- **Goal**: Neo4j runs beside Postgres; read and write a first pattern.
- **Code**: `docker-compose.yml`, `backend/package.json` (+lock), `backend/scripts/neo4j-hello.ts`.
- **Cypher**: nodes, labels, properties, relationships; CREATE, MATCH, RETURN; parameters.
- **A2UI**: the whole basis (see its Learn tab: surfaces, flat list, bindings, templates, updates, actions, toggles).
- **Promises**: the Postgres side of "Run on both" waits for D2.

## Step 1 · Modelling workshop (done)
- **Goal**: one agreed graph model and the rules behind it.
- **Code**: `docs/adr/0001-neo4j-graph-model.md`.
- **Cypher**: reading a model as patterns; direction as meaning.
- **A2UI**: threads on diagram nodes; any prop bound to data (pill tones).
- **Promises**: constraints (5), ids (6), cascades (12), partial uniqueness (13).

## Step 2 · Relationship or node? (in progress)
- **Goal**: see, with numbers, why a registration is a node.
- **Code**: `docs/adr/0002-registration-is-a-node.md`.
- **Cypher**: relationship properties, intermediate nodes (reification), `coalesce`, `collect` and list slices, PROFILE and db hits.
- **A2UI**: Chart; one button sending several bound values.
- **Lesson**: both shapes as sample data (`step-02/`), four questions run on each, a Chart of db hits.
- **Promises**: `Game.id` uniqueness constraint (5) makes "start from the game" fast.

## Step 3 · The repository seam
- **Goal**: the code reaches users only through a `UserRepository` interface, still backed by Postgres; nothing
  else changes. The person sees why a migration starts with a seam.
- **Code**: `backend/src/repositories/userRepository.ts` (interface: `findById`, `findByTelegramId`, `findByPhone`,
  `create`, `update`, `listForAdmin`, `setPlayerLevel`, `block`), `repositories/postgres/pgUserRepository.ts`,
  `repositories/index.ts` (picks the implementation from `STORAGE`, D1); rewire `middleware/auth.ts`, `routes/users.ts`,
  `routes/usersAdmin.ts`, `routes/playerLevels.ts`. Queries that join users with other tables stay where they are
  until their area moves.
- **Cypher / Neo4j**: none new; ports and adapters, why D1 needs use-case-shaped methods.
- **A2UI**: DiffView `noteActions`: each note on the refactor has "Makes sense" / "Ask about this" (with input), and
  answers arrive as `diffNote` events.
- **Lesson**: Concept: before/after call diagram (routes → db vs routes → repository → db); Mapping of every
  `db.select…users` call to its new method; Exercise: name the method for three code snippets; Changes: the refactor.
  Run the backend unit tests before and after (they must not change).
- **Needs / promises**: D2 resolved (tests need Postgres); confirm D1 with the person. Leaves the Neo4j side to step 7.

## Step 4 · Driver fundamentals
- **Goal**: a small `neo4j/` module the repositories will use, and an understanding of sessions and transactions.
- **Code**: `backend/src/neo4j/driver.ts` (one driver per process, closed on shutdown in `index.ts`),
  `neo4j/tx.ts` (`read(fn)` / `write(fn)` wrapping `executeRead` / `executeWrite`), `neo4j/mappers.ts`
  (`neo4j.Integer` ↔ number, `DateTime` ↔ `Date`, nulls), `neo4j/mappers.test.ts`; `NEO4J_*` in `backend/.env.example`.
- **Cypher / Neo4j**: driver vs session vs transaction; transaction functions retry on transient errors (so they must be
  idempotent); bookmarks and causal consistency in one sentence; why `Integer` exists (64-bit) and when `toNumber` is safe.
- **A2UI**: EmptyState `loading` while a long agent action runs, then replaced (the answer to step 2's "no running…" gap).
- **Lesson**: a type playground: pick a JS value, the agent writes it through the mapper and reads it back, showing
  what Neo4j stored. Exercise: predict what comes back for 2^53 + 1 and for a `Date` with milliseconds.
- **Promises**: every repository from step 7 uses `read` / `write`; tests use a separate database name or label prefix.

## Step 5 · Schema without migrations
- **Goal**: the constraints and indexes the model needs, applied idempotently on startup and in tests.
- **Code**: `backend/src/neo4j/schema.ts` (a list of `CREATE CONSTRAINT … IF NOT EXISTS` / `CREATE INDEX … IF NOT EXISTS`),
  run from `index.ts` and from the test setup; `neo4j/schema.test.ts` (each constraint rejects a violation).
- **Cypher / Neo4j**: uniqueness constraints (`User.id`, `User.telegramId`, `Game.id`, `Registration.id`, `AuthSession.id`, …),
  a composite uniqueness constraint for `AdminSlot` (`dayOfWeek` + `withPositions`; node keys turned out to be Enterprise-only),
  range indexes and a full-text index for search (text indexes do not serve `toLower(…) CONTAINS`), `SHOW CONSTRAINTS`; what Community edition
  cannot do (property existence and type constraints are Enterprise).
- **A2UI**: StatusCard per constraint in a Grid (applied / violated / missing), with a "Try to violate it" button each.
- **Lesson**: Exercise: write the constraint for one more rule; violate it in the sandbox and read the error.
- **Promises**: the `Game.id` index from ADR 2; partial uniqueness stays for step 13.

## Step 6 · Integer IDs
- **Goal**: integer ids for new nodes, unique under concurrency, so the API and the frontend keep their numeric ids.
- **Code**: `backend/src/neo4j/ids.ts` (`nextId(tx, label)`: `MERGE (s:Sequence {name: $label}) SET s.value = coalesce(s.value, 0) + 1 RETURN s.value`),
  `neo4j/ids.test.ts` (50 parallel writers, no duplicates).
- **Cypher / Neo4j**: `elementId` is not stable; write locks taken by `SET`, why the increment is atomic inside one
  transaction; MERGE races and why the uniqueness constraint from step 5 is the safety net.
- **A2UI**: Slider bound to the number of parallel writers, with computed text ("starts N transactions"), and a Run button.
- **Lesson**: Compare: with and without the lock-taking pattern (a read-then-write version that does produce duplicates).
- **Promises**: ETL (14) seeds each `Sequence` with the current Postgres maximum.

## Step 7 · Users on Neo4j
- **Goal**: `Neo4jUserRepository` passes the same contract tests as the Postgres one.
- **Code**: `repositories/neo4j/neo4jUserRepository.ts`; `repositories/userRepository.contract.ts` (one suite, run with each
  implementation); `BLOCKED_BY` and `LEVEL_SET_BY {at}` relationships.
- **Cypher / Neo4j**: MERGE vs CREATE (the two Annas from step 0), `SET n += $props`, `OPTIONAL MATCH`, `REMOVE`, returning maps.
  Search goes through the full-text index `user_search` (`db.index.fulltext.queryNodes`, wildcards); escape the person's
  text, which is Lucene syntax.
- **A2UI**: TextField with an `action` on Enter: search users by name, answered by the agent from Neo4j.
- **Lesson**: Compare each repository method's SQL with its Cypher; Exercise: implement `block(userId, byId, reason)` in Cypher.
- **Needs / promises**: steps 4–6. With `STORAGE=neo4j` the app still cannot run (D1) until step 13.

## Step 8 · Auth sessions
- **Goal**: `AuthSessionRepository` in both implementations; a node with no relationships.
- **Code**: `repositories/authSessionRepository.ts`, its Postgres and Neo4j implementations, contract tests; rewire `routes/auth.ts`.
- **Cypher / Neo4j**: UUID ids, `DELETE` vs `DETACH DELETE`, deleting by age with `datetime() - duration`.
- **A2UI**: DateTimeInput and CheckBox in a small form ("older than …", "only unused codes") whose Button sends both.
- **Lesson**: Exercise: delete sessions older than 10 minutes and count what went.

## Step 9 · Games
- **Goal**: `GameRepository` (list with filters, get, create, update) in both implementations.
- **Code**: `repositories/gameRepository.ts` + implementations + contract tests; rewire `services/gameService.ts`,
  `routes/gamesAdmin.ts` (game parts), `middleware/adminOrAssignedAdmin.ts`.
- **Cypher / Neo4j**: temporal types and functions (`datetime`, `date.truncate`, durations), range indexes on `dateTime`,
  `ORDER BY` / `SKIP` / `LIMIT`, `CREATED_BY` and `COLLECTED_BY`.
- **A2UI**: a date range picker (two DateTimeInputs) sent with a Button, results in a Table of short values.
- **Lesson**: Exercise: the next three games of a weekday at or after a date.

## Step 10 · Registrations and waitlist
- **Goal**: `RegistrationRepository` (roster with waitlist, register, unregister, guests, paid flag) in both implementations.
- **Code**: `repositories/registrationRepository.ts` + implementations + contract tests; rewire `services/registrationService.ts`,
  `utils/registrationEligibility.ts`, the registration parts of `routes/games.ts`; keep `registrationService.test.ts` passing on both.
- **Cypher / Neo4j**: `WITH` pipelines, `count` / `collect` and list slices for the waitlist (from step 2), ordering inside
  groups, pattern comprehension, `EXISTS { … }` subqueries.
- **A2UI**: a client-side what-if: a Slider for capacity and computed "playing / waiting" counts with `min` / `max`, no agent involved.
- **Lesson**: Compare the roster query against step 2's; Exercise: a player's position in the waitlist.

## Step 11 · Admin slots and priority players
- **Goal**: both repositories, and the traversal "which games may this user administer".
- **Code**: `repositories/adminSlotRepository.ts`, `repositories/priorityPlayerRepository.ts` + implementations + contract tests;
  rewire `routes/gameAdministrators*.ts`, `routes/priorityPlayers.ts`, the admin checks in `middleware/adminOrAssignedAdmin.ts`.
- **Cypher / Neo4j**: node keys in use (from step 5), `PRIORITY_IN {createdAt}`, multi-hop traversals, matching on computed values
  (a game's weekday against a slot's `dayOfWeek`).
- **A2UI**: Mermaid `classDef` to highlight the path a query took through the diagram.
- **Lesson**: Exercise: the priority players of the slot that administers game 7.

## Step 12 · Payments and Bunq credentials
- **Goal**: both repositories, and deletes that do by hand what `ON DELETE CASCADE` did.
- **Code**: `repositories/bunqCredentialsRepository.ts`, `repositories/paymentRequestRepository.ts` + implementations + contract
  tests; rewire `services/bunqCredentialsService.ts`, `services/bunq/bunqPaymentRequestService.ts`, `routes/webhooks.ts`, `services/unpaidService.ts`.
- **Cypher / Neo4j**: several writes in one transaction, `DETACH DELETE` and what it does not cascade, `FOREACH` for conditional
  writes, encrypted blobs as plain string properties.
- **A2UI**: a cascade simulator: StatTiles in a Grid with node counts before and after deleting a user, in each database.
- **Lesson**: Exercise: delete a registration and its payment requests, and nothing else.

## Step 13 · Spot offers
- **Goal**: `SpotOfferRepository` with "at most one open offer per registration" enforced without partial unique indexes,
  safe under concurrent accepts. After this step `STORAGE=neo4j` runs the whole backend (D1).
- **Code**: `repositories/spotOfferRepository.ts` + implementations + contract tests; rewire `services/spotOfferService.ts`,
  `services/spotOfferJobs.ts`; keep `spotOfferService.test.ts` passing on both.
- **Cypher / Neo4j**: emulating a partial unique index (a marker relationship or node with a uniqueness constraint, created
  and removed with the offer's state), locking with a write before reading, `INVITED {at, telegramChatId, telegramMessageId}`.
- **A2UI**: the Findings component for the race lab's outcomes (one finding per run: who won, any duplicates).
- **Lesson**: a race lab: two users accept the same offer N times in parallel; with and without the lock.

## Step 14 · Data migration (ETL)
- **Goal**: copy the person's Postgres data into Neo4j, repeatably, and prove the copy is complete.
- **Code**: `backend/scripts/migrateToNeo4j.ts` (read in batches from Postgres, write with `UNWIND $rows … MERGE`), seeds each
  `Sequence` (step 6), a verification pass (counts per table vs per label, and a sample compared field by field).
- **Cypher / Neo4j**: `UNWIND` batches, idempotent `MERGE` (rerunning changes nothing), relationships in a second pass,
  `CALL { … } IN TRANSACTIONS` for large writes.
- **A2UI**: a live dashboard: StatTiles and a line Chart updated by repeated `updateDataModel` while the script runs.
- **Needs**: D2; a copy of real data (or the local dev database).

## Step 15 · Cutover
- **Goal**: Neo4j is the default; Postgres, Drizzle and the migrations are gone; CI and E2E run on Neo4j.
- **Code**: default `STORAGE=neo4j`, remove the Postgres implementations, `drizzle-orm`, `drizzle-kit`, `pg`, `backend/drizzle/`,
  `db/`; Neo4j in CI (`.github/workflows`) and in the E2E setup; `docker-compose.yml` without Postgres; ADR 3 recording the cutover.
- **Cypher / Neo4j**: test isolation on Neo4j (clean database per suite), seeding for E2E.
- **A2UI**: a WorkItem in `detail` variant as the cutover checklist, with Requirements, Findings from the test runs, and Decisions.

## Step 16 · Bonus: graph-native features
- **Goal**: two features that are natural in a graph and awkward in SQL.
- **Code**: read-only endpoints, e.g. "players who often play together" and "how is this player connected to that one".
- **Cypher / Neo4j**: variable-length paths, `shortestPath`, co-occurrence counting, optionally the Graph Data Science library.
- **A2UI**: a larger Mermaid of a player's neighbourhood, with a Slider for the path length.
