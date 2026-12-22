#!/usr/bin/env bash
# Fails when Claude is the author, the committer or a co-author of a commit.
# Usage: scripts/check-authorship.sh <revision>...   (the arguments of git rev-list)
set -euo pipefail

# Addresses only: Claude is also a first name
CLAUDE='@anthropic\.com>|[<+]claude(\[bot\])?@users\.noreply\.github\.com>'

commits=$(git rev-list "$@")
failed=0

for commit in $commits; do
  message=$(git log -1 --format=%B "$commit")
  people=$(
    git log -1 --format='Author: %an <%ae>%nCommitter: %cn <%ce>' "$commit"
    grep -i '^co-authored-by:' <<< "$message" || true
  )
  if found=$(grep -iE "$CLAUDE" <<< "$people"); then
    git log -1 --format='%h %s' "$commit"
    echo "$found"
    failed=1
  fi
done >&2

if [ "$failed" = 1 ]; then
  echo 'Commits carry the person who runs Claude, not Claude: set user.name and user.email, then use git commit --amend --reset-author without the Co-Authored-By line.' >&2
  exit 1
fi
