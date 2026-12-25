#!/bin/sh
# Serves the live pages against a throwaway copy of the test network, for a test in a browser. Stays up until stopped.
#   script/page-check.sh PORT    then open http://127.0.0.1:PORT/flap.html or live.html
# Our contracts are on the test network, so they are on its copy too. TAP=0x1 before it empties the tap, the default is 0.01.
# Only Nym's library is replaced (script/fake-mix.ts): the mixnet cannot reach a copy on your own computer. The page's own network code runs.
#   EXITS=192.0.2.1,192.0.2.1,192.0.2.2 node script/visit.mjs http://127.0.0.1:PORT/live.html    gives each tunnel its exit
set -e
cd "$(dirname "$0")/.."
for p in $1 8647; do lsof -tnP -iTCP:$p -sTCP:LISTEN >/dev/null && { echo "port $p is taken, error"; exit 1; }; done
rpc=http://127.0.0.1:8647; dir=$(mktemp -d)
$(ls node_modules/@foundry-rs/anvil-*/bin/anvil | head -1) --fork-url ${BSC_TESTNET_RPC_URL:-https://bsc-testnet-rpc.publicnode.com} --port 8647 --hardfork cancun --silent &
trap "kill $! \$web 2>/dev/null; rm -rf $dir" EXIT
trap exit TERM INT
call() { curl -s -m 5 $rpc -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":$2}"; }
for i in $(seq 40); do call eth_chainId "[]" | grep -q result && break; sleep 0.3; done
call anvil_setBalance "[\"$(node -e 'import("./site/live.ts").then((m) => console.log(m.TAP.address))')\",\"${TAP:-0x2386f26fc10000}\"]" >/dev/null
call evm_setIntervalMining "[1]" >/dev/null
OUT=$dir/site script/site.sh >/dev/null
mkdir site/.check; trap "kill $! \$web 2>/dev/null; rm -rf $dir $PWD/site/.check" EXIT
cp site/*.ts site/*.json site/.check/
sed "s#RPC_OF_THE_COPY#$rpc#" script/fake-mix.ts > site/.check/fake-mix.ts
sed 's#import("@nymproject/mix-fetch")#import("./fake-mix.ts")#' site/net.ts > site/.check/net.ts
grep -q fake-mix site/.check/net.ts || { echo "the library was not replaced, error"; exit 1; }
bun build site/.check/live-page.ts site/.check/flap-page.ts --target browser --splitting --outdir $dir/site >/dev/null
for f in live flap; do sed "s#connect-src 'self'#connect-src 'self' $rpc#" site/$f.html > $dir/site/$f.html; done
cd $dir/site
python3 -m http.server $1 --bind 127.0.0.1 >/dev/null 2>&1 & web=$!
echo READY
wait $web
