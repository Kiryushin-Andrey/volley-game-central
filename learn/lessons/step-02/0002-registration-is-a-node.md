# 2. A registration is a node, not a relationship

Status: accepted (learning branch `learn/neo4j-migration`)
Date: 2026-11-16

## Context

ADR 1 models `game_registrations` as a node, `(:Registration)`, linked to its user
and its game. The obvious alternative is a relationship with properties,
`(:User)-[:PLAYS_IN {paid, guestName, createdAt}]->(:Game)`: one hop less, and the
classic way a graph models a many-to-many link. We built both on the same sample
data (game 7 with room for 3; Anna, Bram, Bram's guest Erik, then Chen on the
waitlist; two unpaid payment requests; Anna offering her spot to Dana) and ran the
same four questions against each.

## What we measured

Each query ran under `PROFILE` in a transaction that was rolled back. "db hits" is
Neo4j's count of the work its operators did. Both shapes return the same rows for
every question.

| Question | A: relationship | B: node | Why |
|----------|-----------------|---------|-----|
| The roster of game 7, in sign-up order | 22 | 43 | A is one hop shorter |
| Open payment requests for game 7 | 50 | 42 | A finds the registration by comparing an id value, like a SQL join |
| Anna's spot moves to Dana | 50 | 35 | A deletes the relationship and creates a new one |
| Who plays and who waits | 23 | 44 | A is one hop shorter |

## Decision

A registration is a node: `(:Registration)-[:REGISTERED_BY]->(:User)` and
`(:Registration)-[:FOR]->(:Game)`, as in ADR 1.

The numbers alone would favour the relationship: the everyday questions (roster,
waitlist) start from the game and cost half as much in shape A. What decides it is
what shape A cannot express:

- **Nothing can point at a relationship.** Payment requests and spot offers have to
  keep `registrationId` as a plain value and find the registration by comparing it.
  That is a join by value: the graph's links are not used, nothing checks that the id
  exists, and the cost grows with the number of registrations, not with the answer.
- **A relationship cannot be moved.** Its start and end are fixed, so a transfer
  deletes it and creates another. Its identity is gone; anything that pointed at it
  only survives if we copied its id ourselves. A node keeps its identity: only its
  `REGISTERED_BY` link changes, and the offer, the payments and the history stay
  attached.
- **A registration is a thing with a life of its own.** It is paid, offered, taken
  over and billed. When a link gathers that much, it is a node in disguise
  (this is called reifying the relationship).

## Consequences

- Questions that start from the game take one extra hop. On real data this is still a
  short walk from one node, and step 5 adds a uniqueness constraint (and with it an index) on `Game.id`, so the walk starts fast.
- Every registration query names three things (user, registration, game). Repositories
  hide that from the rest of the code (step 3).
- If a future link has properties but nothing ever points at it and it never moves
  (like `PRIORITY_IN` or `INVITED`), it stays a relationship, as ADR 1 says.
