#!/usr/bin/env bash
# Commit hub/data/alert-status.json (counts, priorities, times: no chat ids, symbols or amounts) when the bot changed it. Safe to call repeatedly.
f=hub/data/alert-status.json
[ -n "$(git status --porcelain "$f")" ] || exit 0
git config user.name "hub-alert-bot"; git config user.email "hub-alert-bot@users.noreply.github.com"
git add "$f"; git commit -qm "alerts: delivery status [skip ci]"
for i in 1 2 3 4; do git pull --rebase --autostash -q origin "$GITHUB_REF_NAME" && git push -q origin "HEAD:$GITHUB_REF_NAME" && exit 0; sleep 6; done
exit 0
