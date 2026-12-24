#!/bin/sh
# Makes our own copy of OpenFour's contracts (Bonding preset only) with their fork-deploy tool, about 0.0004 test BNB.
#   script/openfour-copy.sh          on the test network, once. Keeps the addresses in openfour/deployment.json
#   script/openfour-copy.sh RPC      on an anvil fork, for a rehearsal
set -e
cd "$(dirname "$0")/.."
[ -z "$1" ] && [ -e openfour/deployment.json ] && { echo "openfour/deployment.json exists, the copy is already there"; exit 1; }
[ -n "$1" ] && export NODE_OPTIONS="-r ./script/anvil-ethers.cjs"
DEPLOYER_PRIVATE_KEY=$(cat .testnet-key) RPC_URL=${1:-https://bsc-testnet-rpc.publicnode.com} DRY_RUN=0 \
  SOURCE_DEPLOYMENT=openfour/fork-deploy/source/bonding-only.json node openfour/fork-deploy/fork-from-chain.js | tail -2
[ -n "$1" ] || cp openfour/fork-deploy/out/fork-deployment.json openfour/deployment.json
