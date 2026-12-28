#!/usr/bin/env bash
# Puts the new main street's trial (scribble-city/street: the street rebuilt from the owner's reference picture), as it is
# committed now (HEAD), on the repository's site at lab/scribble-city/street/ - beside the game's trial, touching nothing else
# there (the game itself, scribble-city/ on the site, and the game's trial in lab/ stay as they are).
#   bash scribble-city/tools/publish-street.sh
# The street is then at https://amity100.github.io/Test-1-/lab/scribble-city/street/ a minute or two later.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
src="$(git rev-parse --short HEAD)"
tmp="$(mktemp -d)"
trap 'cd "$root"; git worktree remove --force "$tmp" >/dev/null 2>&1 || true' EXIT
git fetch -q origin gh-pages
git worktree add -q --detach "$tmp" origin/gh-pages
git -C "$tmp" rm -r -q --ignore-unmatch lab/scribble-city/street >/dev/null
mkdir -p "$tmp/lab"
# (the street's own folder, and the three.js it shares with the game, beside it as the page expects)
git archive HEAD scribble-city/street scribble-city/js/vendor/three.module.min.js | tar -x -C "$tmp/lab"
# (the page's own code asked for under the commit's name, so a browser that kept an older visit's files takes these)
page="$tmp/lab/scribble-city/street/index.html"
sed -i "s#src=\"js/main.js\"#src=\"js/main.js?v=$src\"#" "$page"
cd "$tmp"
git add -A lab
if git diff --cached --quiet; then
  echo "the site already has this version of the street"
  exit 0
fi
git commit -q -m "The new main street's trial on the site (lab/scribble-city/street), from $src" ${PUBLISH_MSG:+-m "$PUBLISH_MSG"}
git push -q origin HEAD:gh-pages
echo "published $src - https://amity100.github.io/Test-1-/lab/scribble-city/street/"
