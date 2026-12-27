<!-- SPECKIT START -->
For additional context about technologies to be used, project structure,
shell commands, and other important information, read the current plan
<!-- SPECKIT END -->

## Cloud agents and Ralph

When the task says to **implement an epic with Ralph** (or to use the **ralph** skill), epic completion is **multi-session**. Read `.agents/skills/ralph/SKILL.md` and follow it before any feature work.

| Situation | What “done” means in **this** session |
|-----------|--------------------------------------|
| No task folder under `.ralph/tasks/` for this feature | **Bootstrap only:** derive slug, create `.ralph/tasks/<slug>/`, write Ralph config + progress + `.current-task`, publish, `ralph-chain-next.sh --bootstrap`, then **stop**. Success = `RALPH_CHAINED`, not shipped feature code. |
| `.ralph/.current-task` exists and `.ralph/tasks/<slug>/ralph.config.json` exists; `ralph-plan.sh` reports an issue or final | **One slice** (or final pass), update `progress.txt` under `tasks/<slug>/`, chain, then **stop**. |

This overrides generic “complete the full issue/PR in one session” guidance. Do **not** implement all child slices in the bootstrap session, even if the issue body is large or the parent issue asks for a full implementation.

**First actions:** read `.ralph/.current-task` for the active slug, then run `./.ralph/scripts/ralph-plan.sh`. If no task folder exists, you are bootstrap — do not edit `backend/src/`, `tg-mini-app/src/`, or feature tests until a worker session is chained.

## E2E screenshots

`screenshot: 'on'` in `playwright.config.ts` only captures the final page
state, which is not enough to review a flow. Every new or updated E2E test
must attach named **mid-test** screenshots with the shared `attachScreenshot`
helper (`e2e/support/fixtures.ts`), full-page, taken **after** the assertion
that proves the UI state is on screen and **before** the next action.

- Cover every distinct **mid-test** UI state the test goes through: empty/loading
  states, filled forms (including disabled/read-only states and banners),
  dialogs, and the state after each mutation that a later action will change.
- **Never take duplicate screenshots within one test.** Attach at most one
  screenshot per distinct UI state. Two `attachScreenshot` calls with no
  intervening navigation, user action, or dialog/mutation that changes the
  page capture the same state — keep only the first. Assertions and DB/API
  checks between them do not make a second screenshot distinct.
- **Do not attach a screenshot after the last UI action.** `screenshot: 'on'`
  already captures the final page state automatically when the test ends. A
  trailing `attachScreenshot` after the final navigation or action — followed
  only by DB/API assertions or by nothing — duplicates that automatic final
  screenshot, so omit it and rely on the automatic capture for the terminal
  state. A test with a single UI state therefore needs no `attachScreenshot`
  at all.
- Name them `<scenario-id>-<state>`, e.g. `005-game-edit-read-only`,
  `007-removal-choice-dialog`. Native browser dialogs (`window.confirm`)
  cannot be captured — screenshot the state before and after instead.
- Before declaring E2E work done, open the HTML report and confirm the
  attached screenshots actually show the intended states.
