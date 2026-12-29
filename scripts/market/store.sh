#!/usr/bin/env bash
# The engine's private store: files that hold a price history row by row (panel.npz, hist.json.gz, medium-flows.npz, shares.json.gz).
#
# Since 2026-12-26 the sessions come from BrsApi, whose rules forbid passing its service on, and this repository is public. A file of the public
# release "market-state" can be downloaded by anyone, so these files live in the DRAFT release "engine-private": only an account or a job with
# write access to the repository sees a draft or its files. What is computed (scores, calibration, codes) stays in "market-state".
# Never publish that draft.
#   store.sh get <dir> <file>...   from the private store; a file it does not hold yet, from market-state. Exit 4: in neither. Any other failure stops
#                                  the job: an older public copy is never taken silently in place of a newer private one
#   store.sh put <path>...
set -euo pipefail
T=${STORE:-engine-private}     # codal-list.yml keeps its list in a draft of its own (codal-private)
case "${1:-}" in
  get) D=$2; shift 2; mkdir -p "$D"
    names() { gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" --jq ".[] | select(.tag_name == \"$1\") | .assets[].name"; }
    P=$(names $T); M=$(names market-state)
    for f in "$@"; do
      if grep -qxF "$f" <<< "$P"; then R=$T; elif grep -qxF "$f" <<< "$M"; then R=market-state; else echo "$f is in no store" >&2; exit 4; fi
      for i in 1 2 3; do gh release download $R -p "$f" -D "$D" --clobber && break; [ $i = 3 ] && { echo "::error::$f could not be downloaded" >&2; exit 5; }; sleep 5; done
      echo "$f from $R" >&2
    done ;;
  put) shift
    gh release view $T >/dev/null 2>&1 || gh release create $T --draft --target "${GITHUB_REF_NAME:-HEAD}" --title "$T" --notes "Private files of Altis. Keep this release a draft: its files must not be public (scripts/market/store.sh)."
    [ "$(gh release view $T --json isDraft --jq .isDraft)" = true ] || { echo "::error::the release $T is not a draft any more; nothing is stored in it"; exit 5; }
    gh release upload $T "$@" --clobber ;;
  *) echo "usage: store.sh get <dir> <file>... | put <path>..." >&2; exit 2 ;;
esac
