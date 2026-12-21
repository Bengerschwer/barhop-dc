#!/usr/bin/env bash
# Applies a bot's plan on top of the latest main, commits and pushes. If a teammate published from
# the editor in between, the push is refused: start again from their commit, up to four times.
#   scripts/bots/commit.sh plan.json
set -euo pipefail
plan="$1"
msg="${RUNNER_TEMP:-/tmp}/commit-message.txt"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
for attempt in 1 2 3 4; do
  git fetch --quiet origin main
  git reset --quiet --hard origin/main
  node scripts/bots/apply.mjs "$plan" "$msg"
  git add data bot-log
  if git diff --cached --quiet; then echo "Nothing new to save."; exit 0; fi
  git commit --quiet -F "$msg"
  if git push --quiet origin HEAD:main; then
    echo "Saved to main."
    # A push made by a workflow doesn't start other workflows, so start "Publish app" here.
    # The editor reads GitHub directly and sees the new rows either way.
    gh workflow run publish.yml --ref main && echo "Started Publish app."
    exit 0
  fi
  echo "Someone published at the same moment; trying again."
  sleep $((attempt * 5))
done
echo "Couldn't save: main kept changing. Run the workflow again." >&2
exit 1
