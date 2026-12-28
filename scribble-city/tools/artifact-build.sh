#!/usr/bin/env bash
# (R39) The game made ready to be a page on claude.ai (an "artifact"), where it has a store of its own: there the load's own
# report from the player's device (v5/js/core/loadlog.js) and the frames' numbers (game/telemetry.js) are kept, to be read by
# whoever works on the game - with no screenshot and nothing for the player to do but open the page.
#   bash scribble-city/tools/artifact-build.sh <folder>
# Builds, from the tree as it is now (what is changed and not yet committed too), into <folder>/site:
#   page.html                 the page as such a page is written - no <html>, <head> or <body> of its own (the site wraps it)
#   js/main.bundle.js         the game's code in one file (three.js in it)
#   js/render/heroworker.js   its helper thread, in one file too
#   css/ img/ audio/ comic/ js/world/mainland/far.json   as they are
# and <folder>/files.json: every file but the page, for the publishing call. <folder> must not hold an older build's files
# under other names: the same names are written over, nothing is removed.
set -euo pipefail
out="${1:?the folder to build into}"
root="$(git rev-parse --show-toplevel)"
src="$(git -C "$root" rev-parse --short HEAD)"
if ! git -C "$root" diff --quiet HEAD -- scribble-city/v5 scribble-city/js; then src="$src+"; fi
mkdir -p "$out/tree" "$out/site/js/render" "$out/site/js/world/mainland"
# the game's own files as they are now - tracked, and new ones not yet added
(cd "$root" && git ls-files -co --exclude-standard scribble-city/v5 scribble-city/js | tar -c -T - | tar -x -C "$out/tree")
v5="$out/tree/scribble-city/v5"
ESBUILD="${ESBUILD:-npx --yes esbuild@0.24.0}"
(cd "$out/tree/scribble-city" && $ESBUILD v5/js/main.js --bundle --format=esm --minify --target=es2020 --alias:three=./js/vendor/three.module.min.js --outfile="$out/site/js/main.bundle.js" --log-level=error)
(cd "$out/tree/scribble-city" && $ESBUILD v5/js/render/heroworker.js --bundle --format=esm --minify --target=es2020 --alias:three=./js/vendor/three.module.min.js --outfile="$out/site/js/render/heroworker.js" --log-level=error)
cp "$v5/js/world/mainland/far.json" "$out/site/js/world/mainland/far.json"
for d in css img audio comic; do
  (cd "$v5" && tar -c "$d") | tar -x -C "$out/site"
done
python3 - "$v5/index.html" "$out/site/page.html" "$src" <<'PYEOF'
import re, sys
index, page, src = sys.argv[1:4]
s = open(index, encoding='utf-8').read()
head = s[s.index('<head>') + 6 : s.index('</head>')]
body = s[s.index('<body>') + 6 : s.rindex('</body>')]
title = re.search(r'<title>.*?</title>', head, re.S).group(0)
head = head.replace(title, '')
# (the site's own wrapper has these; three.js is inside the one file)
head = re.sub(r'<meta charset[^>]*>\s*', '', head)
head = re.sub(r'<meta name="viewport"[^>]*>\s*', '', head)
head = re.sub(r'<script type="importmap">.*?</script>\s*', '', head, flags=re.S)
tag = '<script type="module" src="js/main.js"></script>'
assert tag in body, 'the game\'s own script tag not found'
body = body.replace(tag, '<script type="module" src="js/main.bundle.js"></script>')
flags = '<script>window.SC_ARTIFACT = 1; window.SC_BUILD = "%s"; document.documentElement.lang = "en"; document.documentElement.dir = "ltr";</script>' % src
open(page, 'w', encoding='utf-8').write(title + '\n' + flags + '\n' + head.strip() + '\n' + body.strip() + '\n')
PYEOF
(cd "$out/site" && find . -type f ! -name page.html | sed 's#^\./##' | sort | python3 -c 'import json,sys; print(json.dumps([{"path": l.strip()} for l in sys.stdin if l.strip()]))') > "$out/files.json"
echo "built $src: $(find "$out/site" -type f | wc -l) files, $(du -sh "$out/site" | cut -f1); the one file of code $(du -h "$out/site/js/main.bundle.js" | cut -f1)"
