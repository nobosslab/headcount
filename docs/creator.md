# Review a creator and a buyer on Flap

This version of [the creator page](https://nobosslab.com/headcount/create.html) uses Nym for chain requests. The creator remains public. The [December 24 run](evidence.md#a-launch-opened-with-a-wallet-december-24-2026) used a wallet that connected directly. The [December 27 round](evidence.md#three-wallets-of-their-own-signed-offline-december-27-2026) went the new way from start to end. All participants in both were ours. Neither says anything about independent users.

## Before opening

Use BNB Chain testnet 97 only. A fresh public creator address needs about 0.006 test BNB. Use a separate browser profile for each participant. Use the reviewed, downloaded signer in its own disconnected window. Never type a key into the website. Do not use any key that holds real funds. The saved signer file and machine must be trusted. The signer cannot check contract ownership or current state offline.

The site and gateway can see your IP. Nym can delay or refuse a request. The creator’s address, first payment, timing, fee and launch are public. This page uses one tunnel per load. It has no wallet discovery or direct RPC fallback. Opening an explorer, Flap or faucet link is a direct visit.

The page keeps the membership secret and signed transaction hashes locally. It cannot derive the secret of an old wallet-based registration. For a new launch use a fresh card address, keep your test key separately and keep the original browser data. Losing the secret before taking the first seat can strand the launch. Do not migrate a running sale without checking the earlier entry first.

## Try a round

1. Confirm only the public address. Look for chain 97, a Nym exit and an increasing request count. Stop if a wallet opens. Enter the name and symbol. For example, choose three tickets at 550 test dollars each. Leave time to join. The page checks the current floor and uses at least 1,650 in total, at most 2,000 per ticket and 3–128 seats. Payment must close within 30 days.
2. Choose **Check my launch**. Register before opening. Sign a card request, then the deposit and admission together. The page waits for the 15-second test delay between those transactions. For each request, compare addresses, amounts, network and terms on both screens. Paste only the signed reply and choose **Verify and send through Nym**. A signed hash alone does not mean success.
3. Check both predicted addresses, the Portal, the fee and the full terms. The token must end in 7777. Choose **Open the launch** and review the offline preview. Save the resulting creator link for reloads. Flap keeps 0.005 test BNB even if the sale fails.
4. Give buyers the **Own-wallet buyers** link before the freeze. It opens [the two-wallet path](buyer.md) at this launch with no played seats or shared payer. The separate wallet-free link uses a shared test payer. A test card proves no identity. Keep a count of all starts, including people who stop or return later.
5. The registry must have at least twice as many entries as seats. The page checks the registry tree depth separately. The site includes proof files for depths 4–10. An active count alone cannot show the depth after people leave. After the join window anyone can freeze the list. Choose **Freeze the list**, then **Pay the first ticket**. The first ticket is public. Sign the test-dollar mint, approval and first ticket in one reviewed batch. Other buyers can pay after this.
6. On success choose **Collect my share**. Otherwise, when the payment window expires, choose **Take my ticket back**. Each buyer must also claim or recover. One fresh creator path has six approvals for nine transactions, up to 0.00528 test BNB including gas and deposit before retries. A partial batch can leave funds or an allowance. Check the last signed hash and chain state before repeating.

## Review a local copy

Start with Node 24.2 or newer. These tests use built-in modules and substitutes for I/O, signing and proof generation.

```sh
node --test --test-concurrency=1 script/creator-route.test.mjs script/creator-page.test.mjs script/creator-orders.test.mjs script/creator-transport.test.mjs script/buyer-steps.test.mjs script/buyer-tally.test.mjs
```

On an isolated review machine with the pinned dependencies, run `node --test script/orders.test.ts script/creator-codec.test.ts`. For the browser check, use a fresh local Anvil fork of chain 97 at 127.0.0.1 port 8647 and the circuit files described in `script/site.sh`. With Bun, Playwright and its Chromium available, run `bash script/buyer-page.sh`. Use a disposable fork. The script changes balances and advances its clock. No personal wallet is needed.

This exercises the actual creator, buyer and downloaded signer in separate contexts. An injected wallet must never be touched. For the separate sale the tap balance is zero. Expect cancellation without a fee, a successful open, freeze, two tickets, expiry and both refunds after a reload. The tunnel is a local worker. This run cannot establish public Nym routing. The historical `script/create-check.mjs` suite substitutes the old adapter on loopback. The old funding script is retired.

Repeat with an inspected build on testnet before reporting live coverage. Keep the dates of the old records. Check the browser network log separately for direct requests, including worker traffic. A recorded exit and a page counter alone cannot prove the path. Do not publish a profile, raw network log, key, membership secret or linked wallet history.
