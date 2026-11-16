# 1. Graph model for the Neo4j storage

Status: accepted (learning branch `learn/neo4j-migration`)
Date: 2026-11-15

## Context

The backend stores everything in PostgreSQL: 11 tables, defined with Drizzle in
`backend/src/db/schema.ts`. On this branch the storage moves to Neo4j, one area of the
data at a time. Before writing any Cypher we need one agreed shape for the data:
which tables become nodes, which foreign keys become relationships, and what we
drop because a graph makes it unnecessary.

## Decision

### Rules we follow

1. A table becomes a **label**, a row a **node**, a column a **property**.
2. A foreign key becomes a **relationship**, named as a verb and pointing the way
   it reads: `(:Game)-[:CREATED_BY]->(:User)`. Every link to a user points at the user.
3. A join table that nothing points at becomes a **relationship with properties**.
4. Anything other records point at stays a **node**: relationships cannot be the
   end of another relationship.
5. A foreign key that a path already gives us is **dropped**.
6. A fact about a link (when, by whom) is a **property of the relationship**.
7. Names: labels `PascalCase` and singular, relationship types `UPPER_SNAKE_CASE`,
   properties `camelCase` (as the TypeScript code already names them).

### Nodes

| Label | From table | Notes |
|-------|------------|-------|
| `User` | `users` | `blocked_by_id` and `player_level_set_by_id` become relationships |
| `Game` | `games` | |
| `Registration` | `game_registrations` | Stays a node: payment requests and spot offers point at it (see ADR 2) |
| `BunqCredentials` | `bunq_credentials` | Kept off `User` so encrypted secrets are not read with every user |
| `PaymentRequest` | `payment_requests` | |
| `AuthSession` | `auth_sessions` | No relationships: it holds a phone number before a user may exist |
| `AdminSlot` | `game_administrators` | A weekday and format slot; priority players hang off it |
| `SpotOffer` | `spot_offers` | |

### Relationships

| Pattern | From | Properties |
|---------|------|------------|
| `(:User)-[:BLOCKED_BY]->(:User)` | `users.blocked_by_id` | |
| `(:User)-[:LEVEL_SET_BY]->(:User)` | `users.player_level_set_by_id` | `at` (was `player_level_set_at`) |
| `(:Game)-[:CREATED_BY]->(:User)` | `games.created_by_id` | |
| `(:Game)-[:COLLECTED_BY]->(:User)` | `games.collector_user_id` | |
| `(:Registration)-[:REGISTERED_BY]->(:User)` | `game_registrations.user_id` | For a guest, the host who registered them |
| `(:Registration)-[:FOR]->(:Game)` | `game_registrations.game_id` | |
| `(:User)-[:HAS_CREDENTIALS]->(:BunqCredentials)` | `bunq_credentials.user_id` | |
| `(:PaymentRequest)-[:FOR]->(:Registration)` | `payment_requests.game_registration_id` | |
| `(:PaymentRequest)-[:BILLED_TO]->(:User)` | `payment_requests.user_id` | Not a foreign key in Postgres; explicit here |
| `(:AdminSlot)-[:ADMINISTERED_BY]->(:User)` | `game_administrators.user_id` | |
| `(:User)-[:PRIORITY_IN]->(:AdminSlot)` | table `priority_players` | `createdAt` |
| `(:SpotOffer)-[:OFFERS]->(:Registration)` | `spot_offers.registration_id` | |
| `(:SpotOffer)-[:OFFERED_BY]->(:User)` | `spot_offers.offerer_user_id` | |
| `(:SpotOffer)-[:FULFILLED_BY]->(:User)` | `spot_offers.fulfilled_by_user_id` | |
| `(:SpotOffer)-[:INVITED]->(:User)` | table `spot_offer_invites` | `at`, `telegramChatId`, `telegramMessageId` |

Dropped: `spot_offers.game_id`. The game is one hop away,
`(:SpotOffer)-[:OFFERS]->(:Registration)-[:FOR]->(:Game)`, so storing it twice would
only let the two disagree.

```mermaid
flowchart LR
  R(["Registration"]) -->|REGISTERED_BY| U(["User"])
  R -->|FOR| G(["Game"])
  G -->|CREATED_BY · COLLECTED_BY| U
  U -->|HAS_CREDENTIALS| BC(["BunqCredentials"])
  PR(["PaymentRequest"]) -->|FOR| R
  PR -->|BILLED_TO| U
  SL(["AdminSlot"]) -->|ADMINISTERED_BY| U
  U -->|PRIORITY_IN| SL
  SO(["SpotOffer"]) -->|OFFERS| R
  SO -->|OFFERED_BY · FULFILLED_BY · INVITED| U
  AS(["AuthSession"])
```

## Consequences

- Neo4j does not check any of this. Uniqueness and required properties come back as
  constraints (step 5); everything else is the repositories' job.
- `serial` ids are gone. Neo4j's own element ids are not stable, so we keep integer
  `id` properties and generate them ourselves (step 6). The Postgres schema also
  declares several plain columns as `serial` by accident (`games.max_players`,
  `games.unregister_deadline_hours`, `games.created_by_id`, `game_registrations.game_id`
  and `user_id`, `payment_requests.game_registration_id`); the graph model has no such column type.
- `ON DELETE CASCADE` and `SET NULL` have no equivalent: deleting a node with
  `DETACH DELETE` removes its relationships, and anything more is written by hand (step 12).
- Partial unique indexes (one open spot offer per registration) have no equivalent
  either (step 13).
