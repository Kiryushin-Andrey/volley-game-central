#!/usr/bin/env bash
# Publish (or remove) a Playwright HTML report on GitHub Pages.
#
# The Pages site is deployed from the `gh-pages` branch (Settings > Pages >
# deploy from branch). PRs get their own directory, `pr/<number>/`, so
# concurrent PRs never overwrite each other. Pushes to main publish to the
# branch root, which is always the latest main report. The manual
# scripts/publish-e2e-report-to-gh-pages.sh also writes the root.
#
#   publish-pr-report-to-pages.sh publish      <pr-number> [report-dir]
#   publish-pr-report-to-pages.sh publish-root [report-dir]
#   publish-pr-report-to-pages.sh remove       <pr-number>
#
# Assumes a git checkout with push access to origin (GitHub Actions with
# `contents: write`, or a local clone). Pushes are retried with a rebase
# because several runs can publish to gh-pages at the same time.
set -euo pipefail

BRANCH="gh-pages"
WORKTREE=".gh-pages-pr-worktree"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cleanup() {
  git -C "$REPO_ROOT" worktree remove --force "$WORKTREE" 2>/dev/null || true
  git -C "$REPO_ROOT" worktree prune 2>/dev/null || true
}
trap cleanup EXIT

usage() {
  echo "usage: $0 publish <pr-number> [report-dir] | $0 publish-root [report-dir] | $0 remove <pr-number>" >&2
  exit 2
}

[[ $# -ge 1 ]] || usage
MODE="$1"
PR_NUMBER=""
REPORT_DIR="playwright-report"

case "$MODE" in
  publish)
    [[ $# -ge 2 ]] || usage
    PR_NUMBER="$2"
    REPORT_DIR="${3:-playwright-report}"
    ;;
  publish-root)
    REPORT_DIR="${2:-playwright-report}"
    ;;
  remove)
    [[ $# -ge 2 ]] || usage
    PR_NUMBER="$2"
    ;;
  *)
    usage
    ;;
esac
if [[ -n "$PR_NUMBER" && ! "$PR_NUMBER" =~ ^[0-9]+$ ]]; then
  echo "Error: PR number must be numeric: $PR_NUMBER" >&2
  exit 2
fi

cd "$REPO_ROOT"
cleanup
git fetch origin "$BRANCH" 2>/dev/null || true

if git show-ref --verify --quiet "refs/remotes/origin/$BRANCH"; then
  git worktree add -B "$BRANCH" "$WORKTREE" "origin/$BRANCH"
else
  # Orphan branch so gh-pages never inherits main's tree.
  git worktree add --detach "$WORKTREE"
  git -C "$WORKTREE" checkout --orphan "$BRANCH"
  git -C "$WORKTREE" rm -rf . 2>/dev/null || true
fi

if [[ "$MODE" == "publish-root" ]]; then
  [[ -f "$REPORT_DIR/index.html" ]] || { echo "Error: no Playwright report at $REPORT_DIR/index.html" >&2; exit 1; }
  # Replace the root report only; keep pr/<number>/ reports published for PRs.
  find "$WORKTREE" -mindepth 1 -maxdepth 1 ! -name '.git' ! -name 'pr' -exec rm -rf {} +
  cp -a "$REPORT_DIR"/. "$WORKTREE"/
  cat > "$WORKTREE/run-info.json" <<EOF
{
  "publishedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "sourceCommit": "${GITHUB_SHA:-$(git rev-parse HEAD)}",
  "sourceBranch": "${GITHUB_REF_NAME:-$(git rev-parse --abbrev-ref HEAD)}",
  "workflowRun": "${GITHUB_RUN_ID:-}",
  "workflowRunUrl": "${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}"
}
EOF
  git -C "$WORKTREE" add -A
  COMMIT_MSG="Publish E2E report for main ($(date -u +%Y-%m-%dT%H:%M:%SZ))"
else
  TARGET="$WORKTREE/pr/$PR_NUMBER"
  case "$MODE" in
    publish)
      [[ -f "$REPORT_DIR/index.html" ]] || { echo "Error: no Playwright report at $REPORT_DIR/index.html" >&2; exit 1; }
      rm -rf "$TARGET"
      mkdir -p "$TARGET"
      cp -a "$REPORT_DIR"/. "$TARGET"/
      cat > "$TARGET/run-info.json" <<EOF
{
  "publishedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "pullRequest": $PR_NUMBER,
  "sourceCommit": "${GITHUB_SHA:-$(git rev-parse HEAD)}",
  "workflowRun": "${GITHUB_RUN_ID:-}",
  "workflowRunUrl": "${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}"
}
EOF
      ;;
    remove)
      [[ -d "$TARGET" ]] || { echo "No report for PR #$PR_NUMBER on $BRANCH; nothing to do."; exit 0; }
      rm -rf "$TARGET"
      ;;
  esac
  git -C "$WORKTREE" add -A -- "pr/$PR_NUMBER"
  COMMIT_MSG="Publish E2E report for PR #$PR_NUMBER ($(date -u +%Y-%m-%dT%H:%M:%SZ))"
fi

if git -C "$WORKTREE" diff --staged --quiet; then
  echo "No changes on $BRANCH."
  exit 0
fi
git -C "$WORKTREE" \
  -c user.name="${GIT_AUTHOR_NAME:-github-actions[bot]}" \
  -c user.email="${GIT_AUTHOR_EMAIL:-41898282+github-actions[bot]@users.noreply.github.com}" \
  commit -m "$COMMIT_MSG"

for attempt in 1 2 3 4 5; do
  if git -C "$WORKTREE" push origin "$BRANCH"; then
    if [[ "$MODE" == "publish-root" ]]; then
      echo "Published main E2E report to $BRANCH root."
    else
      echo "Published PR #$PR_NUMBER report to $BRANCH/pr/$PR_NUMBER."
    fi
    exit 0
  fi
  echo "Push rejected (concurrent publish?); rebasing and retrying ($attempt/5)..."
  git -C "$WORKTREE" pull --rebase origin "$BRANCH"
done
echo "Error: could not push $BRANCH after 5 attempts." >&2
exit 1
