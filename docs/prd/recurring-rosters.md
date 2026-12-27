# Recurring rosters

**Domain glossary:** `CONTEXT.md` (repo root)
**Status:** Implemented (spec, schema/migration `0037`, synchronization service, roster API, roster UI, roster-linked game editing, cancellation flow, E2E coverage).

## Problem Statement

Games are created one by one, although most sessions repeat on the same weekday at the same time with the same format, location, and cost. Local (assigned) game administrators are currently keyed by weekday and format, so one assignment covers unrelated sessions and cannot express per-schedule ownership.

## Solution

Introduce a **Roster**: a recurring schedule template (weekday, time of day, inclusive date range, exception dates) plus the game properties inherited by every generated game (format, maximum players, unregister deadline, pricing mode/cost, location, title). Creating, updating, or deleting a roster synchronizes future games: missing occurrences are created, eligible existing occurrences are updated, and redundant eligible occurrences are removed. Generated games are explicitly linked to their roster.

Rosters are managed by **global administrators** only. Each roster may have multiple **assigned game administrators**, chosen in the roster create/edit form; authorization for a game is derived from its roster link, not from weekday/format.

Terminology note: “roster” here is a recurring schedule. The existing participant-list meaning (non-waitlist registrants) is unchanged.

## User Stories

### Roster management

1. As a global administrator, I want to create a roster with weekday, time of day, date range, exception dates, and game properties, so that recurring games are generated automatically.
2. As a global administrator, I want to edit a roster, so that schedule and game-property changes propagate to future generated games.
3. As a global administrator, I want to delete a roster, so that its future generated games are removed.
4. As a global administrator, I want the roster list to show only weekday + time, game format, and Edit/Delete buttons, so that the list stays scannable.
5. As a non-global-administrator, I want no access to roster management, so that only global administrators define schedules.
6. As a global administrator, I want no timezone field in the roster form, so that schedules always use the club timezone (`Europe/Amsterdam`, UTC+1/+2).
7. As a global administrator, I want no tag or readonly setting on a roster, so that those remain individual-game properties.

### Synchronization

8. As a global administrator, I want creating a roster to create future games for every occurrence in range, minus exception dates, so that the schedule fills itself.
9. As a global administrator, I want updating a roster to create missing future games, update eligible existing future games, and delete redundant linked future games, so that the schedule always matches the template.
10. As a global administrator, I want synchronization to never affect past games, so that history is immutable.
11. As a global administrator, I want synchronization to never affect games with registered participants (including waitlist and guest registrations), so that signed-up players are never silently displaced.
12. As a global administrator, I want generated games to record their roster explicitly, so that synchronization can match and update them reliably (a roster produces at most one game per date, so the UTC calendar date of `date_time` identifies the occurrence (no games near midnight, so UTC and Amsterdam dates coincide)).
13. As a global administrator, I want the synchronization summary to report only created / updated / deleted counts, with no count of protected or skipped games, so that it does not leak or confuse about protected history.
14. As a global administrator, I want a game with payment requests to be blocked from deletion (manually or by synchronization), so that money flows are never orphaned; payment requests are never cleaned up by deletion.
15. As a global administrator, I want deleting a game to also delete its spot offers and their invitations, so that no dangling offers remain.

### Assigned game administrators

16. As a global administrator, I want to assign multiple local administrators to a roster in its create/edit form, so that ownership follows the schedule rather than weekday/format.
17. As a global administrator, I want a Bunq integration settings button for each assigned administrator in the roster form, so that payment setup is reachable where administrators are managed.
18. As an assigned game administrator, I want authorization derived from the roster linked to a game, so that my permissions match the schedule I own.
19. As a global administrator, I want the old weekday/format administrator assignments discarded on migration, so that no stale assignments grant access after the switch.

### Roster-linked game editing and removal

20. As an administrator editing a roster-linked game, I want roster-inherited properties to be read-only in the game edit form, so that the template stays the single source of truth.
21. As an administrator, I want a **Detach from roster** button that removes the roster link and enables editing all game properties, so that one-off changes are possible.
22. As a global administrator, I want a detached game to be recreated by the next roster synchronization (no tombstone or exception record), so that detachment is a simple un-link, not a permanent schedule change.
23. As an administrator removing a future game with registered participants, I want to choose **Keep game**, **Cancel due to insufficient players** (delete and notify all registered users), or **Delete without notifications** (delete silently), so that cancellation communication is my decision.
24. As an administrator removing a future game without registered participants, I want it deleted directly without notifications, so that empty games need no ceremony.
25. As a player, I want best-effort notification when my game is cancelled for insufficient players, including waitlist participants and guest hosts, so that nobody is left waiting.
26. As an administrator, I want both removal choices to hard-delete the game, so that cancelled games do not linger as zombie records.
27. As an administrator, I want past games to be removable only through the existing flows, not the future-game removal dialog, so that history is not accidentally erased.

## Implementation Decisions

### Data model

- `rosters`: `id`, `day_of_week` (0 = Monday … 6 = Sunday, matching `gamePolicy.mondayBasedDayOfWeek`), `time_of_day` (`HH:mm`), `start_date`, `end_date` (inclusive), `game_format` (`recreational` | `positions`), `max_players`, `unregister_deadline_hours` (default 5), `payment_amount` (cents), `pricing_mode` (default `per_participant`), `location_name`, `location_link`, `title`, `created_at`, `updated_at`, `created_by_id`.
- `roster_exception_dates`: `id`, `roster_id` (FK, cascade), `exception_date`; unique on `(roster_id, exception_date)`.
- `games`: nullable `roster_id` (FK, `ON DELETE SET NULL`) only. No occurrence-date column: the UTC calendar date of `date_time` identifies which occurrence a linked game belongs to. Existing games stay unlinked.
- `game_administrators` is recreated as `id`, `roster_id` (FK, cascade), `user_id` (FK, cascade), `created_at`; unique on `(roster_id, user_id)`. The migration drops the old table (clearing all weekday/format assignments) and recreates it empty — no backfill.
- Rosters are hard-deleted. Deletion first synchronizes (removing eligible future games), then deletes the roster row: past games keep their data with `roster_id` set to NULL, and `game_administrators` assignments cascade away.
- No DST gap/overlap handling: club games never fall in those windows.

### Synchronization

- `time_of_day` is stored exactly as entered (Amsterdam wall-clock `HH:mm`). Occurrences are expanded from weekday + inclusive date range, minus exception dates; each occurrence's `date_time` is that wall-clock time in `Europe/Amsterdam` converted to a UTC instant (offset via `Intl`, handling CET/CEST — no gap/overlap special cases).
- Games are matched by `roster_id` plus the UTC calendar date of `date_time`. Create missing, update eligible, delete redundant. Changing the roster time updates the existing game in place (same UTC date, new instant). “Eligible” means future-dated and with zero registrations; past games and games with any registrations are skipped unchanged.
- Synchronization runs inside a transaction on roster create/update/delete, and is idempotent.
- A game with payment requests is never deleted, by synchronization or manually.
- Detaching clears `roster_id`; the next synchronization treats the occurrence as missing and recreates it from the template.

### Authorization and APIs (future steps)

- Roster CRUD is global-admin-only; roster payloads carry exception dates and administrator user IDs.
- Assigned-admin checks resolve `games.roster_id → game_administrators.roster_id`.
- Roster-inherited fields are read-only in the game edit API while a game is roster-linked.
- Removal is two operations: plain delete (no notifications) and insufficient-player cancellation (best-effort notification to all distinct registered users, including waitlist and guest hosts; no automatic minimum-player threshold).

### UI (future steps)

- Roster list cards: weekday + time, game format, Edit, Delete only.
- Roster form: schedule, game defaults, exception dates, multi-administrator selection with per-administrator Bunq settings buttons. No timezone, tag, or readonly fields.
- The standalone Game Administrators list is removed from navigation.
- Game edit form: inherited fields read-only while linked, plus **Detach from roster**.
- Game details removal dialog appears only for future games with registered participants.

## Out of scope

- Timezone selection per roster.
- Tag or readonly/registration-closed settings on rosters.
- Automatic minimum-player thresholds or auto-cancellation.
- Migrating existing weekday/format administrator assignments.
- DST gap/overlap special cases.
- Detach tombstones/exceptions.
