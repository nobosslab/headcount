# Buy from two test wallets you control

Use your own test BNB for fees. Use wallet A to register on the list and wallet B to sign a ticket purchase. The [buyer page](https://nobosslab.com/headcount/buyer.html#flap) sends both through Nym, using a new tunnel for payment. Neither signing key goes into that page. Every asset in this walkthrough is a test asset on chain 97.

## Choose a launch

- [Flap](https://nobosslab.com/headcount/buyer.html#flap) creates a five-seat launch through Flap's testnet Portal. Pay the last 400 test dollars, then sign once more to collect your equal share.
- [OpenFour](https://nobosslab.com/headcount/buyer.html#four) creates a launch on our testnet copy of the kit. The last purchase fills the 160 million token seat, with a ceiling of 2,000 test dollars. The exact price comes from the bonding curve. Unused allowance to that Core can remain.
- For a **creator's own launch** on Flap, open the own-wallet link from [the creator](creator.md). If they sent the wallet-free seat link, choose “Bring my own test wallets” before joining. The launcher address follows the # in the link. Get on the list before the creator freezes it. Come back in the same browser after the creator pays. Anybody can open a launch and we do no vetting. This signer takes test-dollar tickets up to 2,000. Keep the link. After a successful launch you can claim the tokens. After a timeout you can recover your ticket.

In the first two examples the page plays the creator and three buyers. Our public tap covers their fees. Your self-funded transaction stands out. The third path works with a separate creator and no played participants. All cards in this test are issued on request with no identity check. The creator and three buyers on the five-seat examples still need a working demo tap.

## Before signing

1. Use two disposable test accounts. Keep real keys away from both the page and the signer. To build the offline file yourself, install the pinned dependencies with Bun 1.4.4, make a `dist` directory and run `bun --no-env-file script/build-signer.ts dist`. Alternatively, use **Save the offline signer** on [the buyer page](https://nobosslab.com/headcount/buyer.html). Opening the HTTPS file directly leaves key controls disabled. Inspect it, then open the saved file on a disconnected machine. Its key controls are disabled when served over HTTP or HTTPS.
2. The signer can generate a test key and save it as an unencrypted file, or read a file containing a 0x-prefixed test private key. Keep those files private. A needs 0.000085 test BNB, B needs 0.0007 test BNB. Fund them independently. A common source, linked histories and a short gap between joining and buying can reveal you. Funding happens outside Headcount.
3. On the buyer page enter A's public address first. Check it before confirming. The page saves it for future visits. Copy the first request to the signer, review the destinations and cost and sign with A. Copy only the reply back. Do this for the card, then the registration. The second request covers both the deposit and admission after the waiting period. The page checks the full batch before it submits the first transaction.
4. Save the browser data and return later, or continue through a different exit now. After **Open the paying tunnel**, enter B’s public address and confirm it. Use a fresh B for each launch. Choose **Start the example** to prepare the last payment. On a creator’s own launch, choose **Prepare my payment** when the seat is available. You can edit either address before confirming. On a retry, **Change A** or **Change B** is available until the first signature for that role is recorded. Clear the last request in the signer and load B’s saved key. In the payment request, check the spender and amount. The page mints and approves test dollars, then sends one ticket or purchase. Each is a separate transaction. The batch can stop between steps. Check the signed transaction links before trying again. An error after approval can leave an allowance.
5. On Flap, keep B to claim or recover your ticket. A completed example prepares the claim for review. A resumed claim and a refund both need a separate choice. Each request still needs an offline signature and **Verify and send through Nym**. You can reopen the same link. The browser stores A, the membership secret, each B, the joining exit addresses and the transaction hashes. Clearing storage can strand the entry or ticket. Anyone with access to it can link the wallets. This prototype has no recovery service.

The signer builds seven buyer requests plus three creator requests (create, freeze and first ticket) from [orders.ts](../site/orders.ts), with chain, addresses of the test card, registry, test-dollar token and OpenFour Core fixed in the build. The Flap destination varies per launch. The buyer checks it against our factory. The offline signer cannot check contract state, ownership or code. Read the address before signing. Test keys only.

## Traffic and limits

The offline signer needs no network. The browser obtains the app and circuit files from this site directly, gets Nym's node list and opens the gateway. Chain reads and signed bytes use the mixnet. A new tunnel that reports the same exit as a recorded joining attempt is refused before the page asks about B. There is no direct RPC fallback. The page knows both public addresses. Direct visits to explorer links expose your internet address to the explorer. Two IPs may share an operator. See [the routing measurements](routing.md) and [privacy limits](privacy.md).

## Count an unaided visit

Use a fresh tab and browser profile per participant. Before opening the link, count one start on paper, including anyone who stops at setup. **My visit in this tab** shows joining and paying tunnel attempts, automatic retries, failed RPC trips and stops. A trip can carry several calls. A transaction rejection can arrive in a successful trip. The tally contains no addresses, request text, keys, transaction IDs or timestamps. It is local to this tab, can reset on a mode change and disappears when the tab closes. The separate membership record described above persists in this browser.

Record the last step, elapsed time and whether help was needed. Count closed tabs, lost records, errors and unfinished visits in the denominator. Report claims, purchases on the OpenFour copy, refunds and incomplete attempts separately. Nobody can infer independent people from these counts or from test cards. Share only aggregate totals with consent.

## Repeat the checks

After installing the pinned dependencies, run `node --test script/orders.test.ts`. On an Anvil fork of chain 97, with the circuit files from `script/site.sh`, run `node script/buyer-check.ts http://127.0.0.1:8647`. For the browser check, install Playwright and its Chromium, start a fresh copy of the fork on the same port, then run `bash script/buyer-page.sh`. This last test substitutes a local worker for Nym to reach the copy. The signer runs offline and the proofs and transactions execute normally. These checks do not measure Nym on the public network.

## December 26, 2026 · public testnet run

One operator played every part. The buyer page ran in Chrome on localhost. A separate local process used the same signing code as the downloadable file. We tested that file in an offline browser against a local fork. In the public run we deliberately show which wallets belong together. Do not publish these pairs for real buyers.

Three existing Lab addresses funded the [joining wallet](https://testnet.bscscan.com/tx/0x5a89dfa3d05918bbb71bee0411f6834bcd8e719a6c1718d1ff0e7a3892658b64), the [Flap wallet](https://testnet.bscscan.com/tx/0x3b43dc1a07f50a74f5c91c493e50e66481b4edb4fca3a62ffcb57f65a3fef9ef) and the [OpenFour wallet](https://testnet.bscscan.com/tx/0x5150466455c43a7dbd30bff6cc6d9d98f101bf66b970d3d0405f3684b94cb76b) before each wallet was used. They have related histories. Funding and our later receipt checks used direct RPC outside the buyer page. The shared demo tap paid for the four played participants in each example.

| Page visit | Exit reported by the echo service | Requests to the chain through Nym | Outcome |
|---|---|---:|---|
| Join | 169.58.122.224 | 21 | [Card 148](https://testnet.bscscan.com/tx/0x2e96c98416127abdc3b068b86624c173bc7d837297959aa2c67a17b3b088f52a), [deposit](https://testnet.bscscan.com/tx/0xf8ef904a24b7ac15145be088e4e5961419aa47f75ca35d4d8d71510766fa2cd3), [admission](https://testnet.bscscan.com/tx/0xe56af8edf901a924c15936fec0c2189a0cf44377a67c67451d1afb7eba26f54d) |
| Flap | 172.245.232.254 | 61 | [Ticket 5 and launch](https://testnet.bscscan.com/tx/0xec6fdcbd2f9d2ff9e5b732920a27cbbeb06b4434cb94d82104bbc6337a00ced2), [100,000 tokens claimed](https://testnet.bscscan.com/tx/0x65ebd16eb7b831cbad5037f2c3a0f8be9c74954070ebd9a2835e52a50616edca) |
| OpenFour copy | 91.201.65.34 | 75 | [Fifth seat, 160 million test tokens](https://testnet.bscscan.com/tx/0xdf3ea6e33821de39d2313f295362885eb64046279b329c469f09d9267abb5511) |

These counts come from the browser's chain-request counter on each successful page load. It counts HTTP trips, including batches. It excludes topology, gateway, static files and the exit check at the echo service. Block receipts verify the payments. They cannot establish an IP address or a user's identity.

The three wallets spent 0.0000402453, 0.0005116475 and 0.0003178372 test BNB on gas, respectively. A also deposited 0.00001 test BNB. Neither payment used the public tap for its own fees.

Some connections got no answer and the page picked new exits. Three earlier attempts to start the OpenFour example stopped before the buyer paid. A demo gas transfer timed out, a node reported a full transaction pool and a played creator received no receipt. We changed the setup to confirm each transaction from a played wallet before sending its next one and allow up to three retries of identical signed bytes on a full pool. The failed visits are excluded from the counts above. No direct RPC fallback.
