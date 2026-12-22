#!/usr/bin/env bash
# A cloud session of Claude Code commits as Claude by default. Give its commits the GitHub
# account that runs the session, and refuse to push the ones that still name Claude.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != true ]; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR"
# First, so that the push stays refused when the account cannot be read
git config core.hooksPath .githooks

account=$(gh api user --jq '[.name // .login, "\(.id)+\(.login)@users.noreply.github.com"] | @tsv')
git config user.name "${account%$'\t'*}"
git config user.email "${account#*$'\t'}"
