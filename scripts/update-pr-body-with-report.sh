#!/usr/bin/env bash
# Add (or refresh) the E2E report link in a PR description.
#
# The link lives between <!-- e2e-report:start --> and
# <!-- e2e-report:end --> markers, so re-running replaces the old link
# instead of appending a duplicate. The rest of the description is
# left untouched.
#
#   update-pr-body-with-report.sh <pr-number> <pages-report-url> <actions-run-url>
set -euo pipefail

[[ $# -eq 3 ]] || { echo "usage: $0 <pr-number> <pages-report-url> <actions-run-url>" >&2; exit 2; }
PR_NUMBER="$1"
PAGES_URL="$2"
RUN_URL="$3"
[[ "$PR_NUMBER" =~ ^[0-9]+$ ]] || { echo "Error: PR number must be numeric: $PR_NUMBER" >&2; exit 2; }

CURRENT_BODY="$(gh pr view "$PR_NUMBER" --json body --jq '.body // ""')"
NEW_BODY="$(python3 - "$CURRENT_BODY" "$PAGES_URL" "$RUN_URL" <<'PY'
import re, sys

body, pages_url, run_url = sys.argv[1], sys.argv[2], sys.argv[3]
section = (
    "<!-- e2e-report:start -->\n"
    "## E2E report\n"
    "\n"
    f"Full interactive Playwright report (all screenshots): [GitHub Pages]({pages_url})\n"
    "\n"
    f"[Actions run]({run_url})\n"
    "<!-- e2e-report:end -->"
)
pattern = re.compile(r"<!-- e2e-report:start -->.*?<!-- e2e-report:end -->", re.DOTALL)
if pattern.search(body):
    print(pattern.sub(section, body, count=1))
elif body.strip():
    print(body.rstrip() + "\n\n" + section)
else:
    print(section)
PY
)"

if [[ "$NEW_BODY" == "$CURRENT_BODY" ]]; then
  echo "PR #$PR_NUMBER description already has this E2E report link."
  exit 0
fi

printf '%s\n' "$NEW_BODY" > /tmp/pr-$PR_NUMBER-body.md
gh pr edit "$PR_NUMBER" --body-file /tmp/pr-$PR_NUMBER-body.md
echo "Updated PR #$PR_NUMBER description with the E2E report link."
