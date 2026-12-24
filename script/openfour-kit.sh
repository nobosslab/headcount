#!/bin/sh
# Fetches OpenFour's developer kit next to our files in openfour/. It is theirs, so this repository does not carry it.
# Pinned to the version our modules were written and tested against.
set -e
cd "$(dirname "$0")/../openfour"
commit=079a45e9c3358c9f357c84f336c7d915c9f0e9fc
dir=$(mktemp -d); trap "rm -rf $dir" EXIT
git -C "$dir" init -q
git -C "$dir" fetch -q --depth 1 https://github.com/four-meme-community/openfour-docs $commit
git -C "$dir" archive FETCH_HEAD developer | tar -x -C "$dir"
# Ours stay, theirs fill in around them.
(cd "$dir/developer" && tar -cf - .) | tar -xkf - 2>/dev/null || true
npm install --ignore-scripts --no-audit --no-fund --silent
echo "openfour/ is complete"
