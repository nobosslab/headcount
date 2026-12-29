#!/bin/sh
# Builds the page into dist/ (or $OUT). Run forge build first when a contract changed.
set -e
cd "$(dirname "$0")/.."
node script/artifacts.ts
OUT=${OUT:-dist}
rm -rf "$OUT" && mkdir "$OUT"
# Circuit files of the proofs, for lists of 9 to 1024 people. The same files the library downloads.
mkdir -p site/snark
for d in 4 5 6 7 8 9 10; do for e in wasm zkey; do
  [ -s site/snark/semaphore-$d.$e ] || curl -sf -m 60 -o site/snark/semaphore-$d.$e https://snark-artifacts.pse.dev/semaphore/4.13.0/semaphore-$d.$e
done; done
bun build site/app.ts site/routing.ts site/unprotected.ts site/live-page.ts site/flap-page.ts site/create-page.ts site/create-worker.ts site/seat-page.ts site/buyer-page.ts --target browser --entry-naming '[name].[ext]' --minify --splitting --outdir "$OUT"
bun build site/refunds.ts --target browser --minify --outfile "$OUT/refunds.js"
# This entry loads Nym only on a public launch read. The build reuses the site's mix-fetch chunk.
bun build site/seat-code-page.ts --target browser --minify --entry-naming '[name].[ext]' --splitting --outdir "$OUT"
cp site/seat-code.html "$OUT"/
cp site/index.html site/routing.html site/unprotected.html site/live.html site/flap.html site/create.html site/seat.html site/buyer.html site/style.css site/card.png site/flap-last.json "$OUT"/
bun --no-env-file script/build-signer.ts "$OUT"
cp -R site/snark "$OUT"/
[ -e site/place.json ] && cp site/place.json "$OUT"/ || true
# The pages link to the film for visitors whose network does not let the mixnet through.
[ -e film/cut/headcount-4.mp4 ] && cp film/cut/headcount-4.mp4 "$OUT"/film.mp4 && cp film/cut/headcount-4.vtt "$OUT"/film.vtt || echo "no film, the links to film.mp4 lead nowhere"
