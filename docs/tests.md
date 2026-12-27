# Running the tests

## Routing evidence and page protection

With Node 24.2 or newer, run `node script/routing-report.ts check` and `node --test script/routing-report.test.mjs script/page-policy.test.mjs`. These checks use only the saved data, Node built-ins and our own code. They need no wallet or network. The report's `write` mode contacts an address service for redaction. Its no-argument mode sends test transactions.

The December 24 Chrome run caught WebRTC in a new empty frame and a scripted `preconnect`. It remains in [the report](routing.md#3-bypass-check). The client now refuses dynamic frames and link elements before creation, including the markup and insertion calls our UI uses. Static stylesheets, the icon, ordinary links and the deliberate control frame on `routing.html` are separate. Browser policy alone did not stop the original examples. This guard cannot contain arbitrary code, extensions, browser services or direct links you choose to open.

On a reviewed build, `routing.html` tests the two local refusals without setting a destination. Its comparison also makes **direct** requests and exposes the visitor's IP. For an independent network log, the reviewer can run `node script/ways-out.mjs URL/routing.html candidate.json` in a clean profile. Keep the candidate separate. Accept only if the page reports both refusals, all seven negative controls work, the chain read still succeeds, and Chrome records no protected attempts, late STUN packets, speculative DNS lookup or early worker request. A missing control or a timeout is inconclusive. The log checks particular markers and time windows, not all browser traffic.

## Browser and receipt tests

Run `node --test script/receipts.test.ts` with Node 24 and `bun test script/seat.test.ts` after installing the dependencies. For the browser, serve the built site on localhost port 8080, install Playwright with Chromium, then run `node script/quick-check.mjs`. Only the practice launch and public reads run. Keep site data for real testnet tickets. Your share or refund needs the paying key saved by the same browser.

For [buyer-owned test wallets](buyer.md#repeat-the-checks), run `node --test script/orders.test.ts` and the separate local fork and offline signer checks. These tests are in addition to the contract suite below.

## What they run against
"Copy" means a fork: the test loads the state of a public network and goes on from there on your computer. Nothing is sent. All proofs are real Semaphore proofs. All 119 passed on December 24, 2026, and 117 of them again in a fresh clone on December 25.

| Tests | Against |
| --- | --- |
| Flap door, 16 and a review of 19 | A copy of BNB's test network with Flap's own Portal. Binance's card is a stand-in |
| Flap door, 14 | A copy of the main network with Flap's Portal there, the real BABT contract and addresses of real holders |
| The list and its deposit, 27 | 23 alone, 2 on a copy of the test network, 2 on a copy of the main network with the real BABT |
| OpenFour door, 17 and a review of 24 | A copy of the test network, inside OpenFour's own Core `0xd6DAC7815A3B007822E0829bcDB3f193041285Db` and Registry `0xE5014c0616e528B0ABF7CC120A58032c1FbE7060`, not our copy of them |
| OpenFour door, 2 | A copy of the main network, inside the official Core with the real BABT, see [MAINNET-FORK.md](../openfour/MAINNET-FORK.md) |

What they do not show: the 43 OpenFour tests act in place of OpenFour's owner to add our preset and to replace the key that signs launches. In earnest only OpenFour can do that. The holders on the main network took no part, the copy only acts from their addresses.

## How

You need Node 22.18 or later, which runs TypeScript as it is, Bun and git. The tests fork public nodes, so they need the network and take about a minute a group.

```bash
bun install
git clone --depth 1 --branch v1.9.7 https://github.com/foundry-rs/forge-std lib/forge-std
script/openfour-kit.sh   # OpenFour's own kit, needed for their door only
export BSC_TESTNET_RPC_URL=https://bsc-testnet-rpc.publicnode.com BSC_RPC_URL=https://bsc-rpc.publicnode.com

npx forge test --match-contract HeadcountTestnet      # Flap door, 16
npx forge test --match-contract HeadcountMainnet      # Flap door with the real BABT, 14
npx forge test --match-contract ReviewTestnet --match-test "test_fixed|test_ok"   # its review, 19
npx forge test --match-contract Deposit               # the list, its deposit and its history, 27. It runs 33 of the Flap door once more, so it counts 60
FOUNDRY_PROFILE=openfour npx forge test --fuzz-runs 4 # OpenFour door and its review, 41. Two more need BSC_ARCHIVE_RPC_URL
(cd openfour/startup && npx hardhat test test/People.modules.test.js)   # the three modules alone, 38
bun test nym/net.test.ts script/crowd.test.ts         # no request past the mixnet, the choice of the exit, 10. A fair lot, 3
bun test ./script/full-pool.test.ts                    # the test network turns a payment away or loses it: the same signed bytes go out again, 4
bun test script/review.test.ts                        # openfour/review/index.html asks a node only after a click and shows no false yes, 16
```

`test_fixed_*` were faults, `test_ok_*` are attacks that failed, `test_finding_*` and `test_deposit_finding_*` show limits that remain, see [privacy.md](privacy.md).

`npx forge` ends with exit code 0 even when a test failed, so read its last line.

Both launches of the page on a throwaway copy of the test network, with cheating and an empty tap, and a look at the chain as an outsider, in about two minutes: `script/rehearse.sh page`. From the first contract on: `script/rehearse.sh` (Flap) and `script/rehearse.sh openfour`. For the current creator and own-wallet buyer, run [the offline signing and browser checks](creator.md#review-a-local-copy). For the older injected-wallet adapter and the wallet-free seat page only, use the historical fixture in clean browsers, with refused inputs, a no in the wallet, a wallet that signs differently each time, the wrong network, reloads in the middle and a buyer with two tabs, in about five minutes: `node script/create-check.mjs`. What every page says and whether it fits on a phone and a desktop: `script/site.sh && node script/text-check.mjs`. These and the other scripts that open a browser need Playwright: `bun add --no-save playwright && bunx playwright install chromium`. These `rehearse.sh` runs need a throwaway key: `node -e 'console.log(require("viem/accounts").generatePrivateKey())' > .testnet-key`
