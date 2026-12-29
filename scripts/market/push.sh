#!/usr/bin/env bash
# Pushes the data commit a market job has just made: the one way every job publishes market/data/forecast.json.
#
# Why (2026-12-29): the list of 1405/10/08 was out at 13:28 Tehran. market-ranges.yml had been queued since 13:15, so it worked on the
# repository as it was at 13:15, built forecast.json from the desk of 10/07 and pushed it with «-X theirs» at 13:35: the new list was gone
# from the page although the new desk was in the repository. forecast.json is only a view of other files (scripts/market/forecast.mjs), so
# a job's own copy of it is never merged. When the commit holds that file, it is built again here, on top of the newest branch, before each
# push. A job that started from old files can no longer bring an old list back, whichever job is last.
#
#   bash scripts/market/push.sh [branch]      0 pushed (or nothing left to push) · 1 not pushed, said as a warning
set -u
BR="${1:-${GITHUB_REF_NAME:?no branch}}" F=market/data/forecast.json
for i in 1 2 3 4 5; do
  if [ "$i" -gt 1 ]; then sleep "${PUSH_WAIT:-5}"; fi
  git fetch -q origin "$BR" || continue
  NEW=$(git rev-parse FETCH_HEAD); BASE=$(git merge-base HEAD "$NEW" 2>/dev/null || true)
  # a shallow clone may not hold the common commit yet
  if [ -z "$BASE" ]; then git fetch -q --deepen=200 origin "$BR" || true; BASE=$(git merge-base HEAD "$NEW" 2>/dev/null || true); fi
  if [ -n "$BASE" ] && ! git diff --quiet "$BASE" HEAD -- "$F"; then PAGE=1; else PAGE="${PAGE:-}"; fi
  if ! git rebase -q --autostash -X theirs "$NEW"; then git rebase --abort 2>/dev/null || true; continue; fi
  if [ -n "$PAGE" ]; then
    # in a clean copy of what is about to be published: files the job changed and does not publish must not reach the page either
    T=$(mktemp -d)
    if git worktree add -q --detach "$T/w" HEAD && git -C "$T/w" checkout -q "$NEW" -- "$F" && (cd "$T/w" && node scripts/market/forecast.mjs); then
      git -C "$T/w" add "$F"
      if ! git -C "$T/w" diff --cached --quiet; then
        # the job's own commit is amended; when nothing of it is left after the rebase, a commit of its own, never a change of a published one
        if [ "$(git rev-parse HEAD)" = "$NEW" ]; then git -C "$T/w" commit -q -m "data: forecast page rebuilt on the newest files [skip ci]"; else git -C "$T/w" commit -q --amend --no-edit --allow-empty; fi
        C=$(git -C "$T/w" rev-parse HEAD)
        git show "$C:$F" > "$F"; git reset -q --soft "$C"; git add "$F"
      fi
      git worktree remove --force "$T/w"
    else
      git worktree remove --force "$T/w" 2>/dev/null || true
      echo "::warning::forecast.json could not be rebuilt on the newest files; the published one stays"
      git show "$NEW:$F" > "$F"; git add "$F"; if [ "$(git rev-parse HEAD)" != "$NEW" ]; then git commit -q --amend --no-edit --allow-empty; fi
    fi
  fi
  if [ "$(git rev-parse HEAD)" = "$NEW" ]; then echo "nothing left to push"; exit 0; fi
  if git push -q origin "HEAD:$BR"; then echo "pushed $(git rev-parse --short HEAD)"; exit 0; fi
done
echo "::warning::the data commit was not pushed"
exit 1
