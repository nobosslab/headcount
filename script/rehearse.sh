#!/bin/sh
# Rehearses a whole launch on a throwaway copy of the test network with 0.01 test BNB. Nothing is sent out.
#   script/rehearse.sh            Flap, then the page's Flap launch with cheating
#   script/rehearse.sh page       both launches of the page on the contracts that are there already, with cheating and an empty tap
#   script/rehearse.sh openfour   our own copy of OpenFour's contracts first, then a launch on it, then the page's live launch
cd "$(dirname "$0")/.."
port=8645; [ "$1" = openfour ] && port=8646
rpc=http://127.0.0.1:$port
$(ls node_modules/@foundry-rs/anvil-*/bin/anvil | head -1) --fork-url ${BSC_TESTNET_RPC_URL:-https://bsc-testnet-rpc.publicnode.com} --port $port --hardfork cancun --silent &
trap "kill $!" EXIT
address=$(node -e 'console.log(require("viem/accounts").privateKeyToAccount(require("fs").readFileSync(".testnet-key","utf8").trim()).address)')
for i in $(seq 40); do
  curl -s -m 2 $rpc -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"anvil_setBalance\",\"params\":[\"$address\",\"0x2386f26fc10000\"]}" | grep -q result && break
  sleep 0.3
done
if [ "$1" = page ]; then
  PLACE=site/place.json node script/live-check.ts $rpc && node script/flap-check.ts $rpc # in this order, the second one leaves payments of an empty tap behind
elif [ "$1" = openfour ]; then
  script/openfour-copy.sh $rpc
  export FORK_JSON=fork-deploy/out/fork-deployment.json PLACE=$(mktemp)
  node script/openfour.ts $rpc && node script/live-check.ts $rpc
else
  node script/testnet.ts $rpc && node script/flap-check.ts $rpc
fi
