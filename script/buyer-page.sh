#!/bin/bash
# Offline buyer and creator browser flows against a local copy. No signing keys are needed.
# Start an Anvil fork of BNB testnet on port 8647 first and populate site/snark as in script/site.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp" site/.buyer-check' EXIT
mkdir site/.buyer-check
cp site/*.ts site/place.json site/.buyer-check/
sed 's#RPC_OF_THE_COPY#http://127.0.0.1:8647#' script/fake-mix.ts > site/.buyer-check/fake-mix.ts
sed 's#import("@nymproject/mix-fetch")#import("./fake-mix.ts")#' site/net.ts > site/.buyer-check/net.ts
grep -q fake-mix site/.buyer-check/net.ts
bun build site/.buyer-check/buyer-page.ts site/.buyer-check/create-page.ts --target browser --minify --splitting --outdir "$tmp"
sed "s#connect-src 'self'#connect-src 'self' http://127.0.0.1:8647#" site/buyer.html > "$tmp/buyer.html"
sed "s#connect-src 'self'#connect-src 'self' http://127.0.0.1:8647#" site/create.html > "$tmp/create.html"
bun --no-env-file script/build-signer.ts "$tmp"
cp site/style.css "$tmp"
cp -R site/snark "$tmp"
node --input-type=module - "$tmp" <<'WEB' &
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const types = { html: "text/html", css: "text/css", js: "text/javascript", wasm: "application/wasm" };
createServer((q, r) => {
  if (!/^\/[a-zA-Z0-9._\/-]+$/.test(q.url) || q.url.includes("..")) return r.writeHead(400).end();
  try { const file = readFileSync(process.argv[2] + q.url); r.writeHead(200, { "content-type": types[q.url.split(".").pop()] ?? "application/octet-stream" }).end(file); }
  catch { r.writeHead(404).end(); }
}).listen(8651, "127.0.0.1");
WEB
web=$!
trap 'kill "$web" 2>/dev/null || true; rm -rf "$tmp" site/.buyer-check' EXIT
node script/buyer-browser.mjs "$tmp"
