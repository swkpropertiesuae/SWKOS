#!/bin/bash
# Builds the site from the main website's code. Needs LAUNCH_DIR (work folder) and WEBSITE (checkout of swkpropertiesuae.com).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; export SITE_BUILD="$LAUNCH_DIR/site"
rm -rf "$SITE_BUILD/src" "$SITE_BUILD/out"; mkdir -p "$SITE_BUILD"
git -C "$WEBSITE" archive HEAD src public next.config.ts tsconfig.json package.json | tar -x -C "$SITE_BUILD"
[ -d "$SITE_BUILD/node_modules" ] || cp -al "$WEBSITE/node_modules" "$SITE_BUILD/node_modules"
git -C "$WEBSITE" ls-tree -r --name-only HEAD src/app > "$SITE_BUILD/app-files.txt"
python3 "$here/prepare.py"; python3 "$here/data.py"
cd "$SITE_BUILD" && NEXT_TELEMETRY_DISABLED=1 npx next build
# pub/ is what goes online: the new pages over the films, papers and pictures of out/
P="$LAUNCH_DIR/pub"; rm -rf "$P"; cp -al "$LAUNCH_DIR/out" "$P"; rm -rf "$P/_a" "$P"/404.html "$P"/index.html "$P"/*/index.html "$P"/*/t-*.jpg
(cd "$SITE_BUILD/out" && rm -f _headers _redirects robots.txt; cp -r --remove-destination . "$P/")
find "$P" -type f | wc -l; du -sh "$P"
