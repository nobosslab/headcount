# Routing report

**Node check · Pass · 2026-12-27 04:50 UTC.** Our test visitor joined on BNB Chain testnet through `223.165.4.38` and bought through `57.131.13.70`. The two Nym exits were different. We recorded 41 requests to the chain node over the mixnet. The connection log showed no other outbound connection during the application steps.

The Node test waits for each setup receipt. If the test node reports a full transaction pool, the buyer transport can resubmit the same signed bytes through the same tunnel up to three times. The fee and nonce stay the same. The quick demo still batches setup payments.

**Browser check · 2026-12-24 15:51 UTC.** Chrome blocked 7 of 7 standard attempts outside the mixnet. **Two additional attempts got out** through WebRTC in a new empty frame and a script-added `preconnect` link. The early worker reported “refused”. In the unprotected control frame, 7 of 7 standard attempts connected.

`script/routing-report.ts` builds this report from the [recorded runs](#where-the-numbers-come-from), using `@nymproject/mix-fetch` 3.1.2. Run the browser check yourself on the site's `routing.html`.

## Why it matters here
A zero-knowledge proof hides which person bought. It does not hide the address the request came from. If the same address joins the list and buys a seat, the network node can connect the two, and the proof was for nothing. So there is no direct way to the node in the launch pages, not even when the mixnet fails.

The launch pages in this report are the three where people take a seat: `flap.html`, `live.html` and `seat.html`. The page where a creator opens a launch, `create.html`, does not use the mixnet. A launch shows who made it, so there is nothing to hide from the node, and its buyers never pass through that page.

## 1. Outbound flows

| Where | Way | What for, and why not the mixnet |
| --- | --- | --- |
| `bsc-testnet-rpc.publicnode.com` | **mixnet** | Balances, contract reads and transactions |
| `api.ipify.org` | **mixnet** | Asked once per tunnel which address it sees, so that the way out for joining can be compared with the one for buying. Learns the exit, not who asks |
| `validator.nymtech.net` | clearnet | Nym's list of nodes, read before a tunnel can exist. Learns that somebody uses Nym, not what for |
| `a Nym entry gateway` | clearnet | First hop of the mixnet itself, encrypted. Learns the address, not the destination |
| the node of the creator's own wallet | clearnet | Only in `create.html`. The page asks the wallet, the wallet asks the node it is set to. That node learns the creator's address on the internet and which launch it is. The page itself contacts nobody but its own server, and its policy allows nothing else. A wallet that does not know the test network is offered `bsc-testnet-rpc.publicnode.com` |
| the page's own server | clearnet | The page itself and the circuit files of the proof. Learns that somebody opened the page, that a proof is about to be made and how long the list is. Our host is Cloudflare, whose header asks the browser to report files that failed to load to `a.nel.cloudflare.com` |
| `bsc-testnet-rpc.publicnode.com` | clearnet | Only when you press the button in `routing.html`, from an empty frame without protection. Six harmless requests, to show that they do get out without the protection. The node sends two of them on to bsc.publicnode.com. Learns the visitor's address, and that somebody ran the test |
| `api.ipify.org` | clearnet | Only when you press the button in `routing.html`, from an empty frame without protection. Which address a server sees without the mixnet |
| `stun.cloudflare.com` | clearnet | Only when you press the button in `routing.html`, from an empty frame without protection. One WebRTC question, to show that it gets out without the protection |
| `bsc-testnet-rpc.publicnode.com` | clearnet | The practice launch copies the test network into the browser. If a name server blocks this address, as Quad9 and AdGuard do, the page asks `bsc-testnet.bnbchain.org`, then `bsc-testnet.drpc.org`. It sends no transaction and has nothing to do with the list. It works without the mixnet on purpose |
| `bsc-testnet.bnbchain.org` | clearnet | The front page opens saved receipts locally. The optional live check sends five transaction hashes and a chain ID request to this node. It sees your IP. |

The [buyer with their own test wallets](buyer.md) uses the same browser transport. The buyer downloads a self-contained signer directly from the site and opens that file offline. The measurements below predate that feature. The app loads its own proof files and no external fonts, analytics or wallet connectors. In `seat.html` a buyer has three page loads and three tunnels: look at the launch, join, look again and pay. The exit for joining is never the one of the two others. It runs the same network code as the two launches measured below and was not measured for this report. Links to the block explorer and to Flap's site open only when you click them, directly and in a new tab: BscScan or Flap then sees your address and what you look at. Use them from Tor or the Nym VPN if that matters.

**Name lookups.** Before a tunnel stands, the device asks its own name server for two Nym hosts: the list of nodes and the entry gateway. Your internet provider can see that. The Node log lists these names during setup and application use, excluding the direct control and any earlier preparation.

| Half | Names |
| --- | --- |
| Joining | `validator.nymtech.net` 3 times, first after 0.2 s<br>`exits-nl-29.aurorasky.org` 2 times, first after 0.4 s |
| Buying | `validator.nymtech.net` 3 times, first after 0.2 s<br>`us2.oceanus-nym-vpn-exit.ch` 2 times, first after 0.4 s |

`bsc-testnet-rpc.publicnode.com` and `api.ipify.org` are not among them. The library looks them up inside the tunnel. On the site the circuit files come from the page’s own server. A name in Chrome’s separate log alone does not establish a direct application request. Before the unprotected control ran, Chrome recorded `validator.nymtech.net`, `nomad-2.nym.works`, `api.ipify.org`, `bsc-testnet-rpc.publicnode.com`. Chrome also asked for names of its own, which are not in our pages: `www.google.com`, `clients2.google.com`, `update.googleapis.com`, `translate.googleapis.com`.

## 2. Two halves, two exits
Joining and buying ran in two processes, one tunnel each, as they run in two page loads on the site. `api.ipify.org` was asked through each tunnel.

| | Joining | Buying |
| --- | --- | --- |
| Address a server saw | `223.165.4.38` | `57.131.13.70` |
| Listed Nym exit | yes, node 2442, `nym-exit-patacon4.patacon-nym.xyz` | yes, node 2782, `milena.onchainaustria.at`, IT |
| The same address after the last transaction | yes | yes |
| Requests to BNB Chain | 12 | 29 |
| Entry gateway | `exits-nl-29.aurorasky.org` | `us2.oceanus-nym-vpn-exit.ch` |

Without the mixnet the service saw our own address, which we do not print. It is neither of the two. Check the exits yourself in [Nym's public list](https://validator.nymtech.net/api/v2/nym-nodes/described): it had 878 nodes on December 27, 2026, 621 of them exits. The country is what the operator states. Ways out given up in this run: buy: silent.

**The page checks it too.** The library picks an exit by chance, so both halves can get the same one. The page asks for the address of each exit. If the second is the first again, it loads again and takes another one before it buys, three tries in all. Then it stops and says why. The visitor reads both addresses in one sentence.

**Silent exits.** Of 12 tunnels we opened on December 24, 2026, 10 worked, 1 never answered, 1 had an exit that the chain node refused. 11 told us their address: 11 different ones, 11 of them listed exits. An exit that does not answer both questions costs a new page load as well, within the same three tries. After that the page offers the film, the practice launch or a finished launch, never a direct request.

**Not covered.** Two addresses are not two operators. 2 of the 11 exits above carry names under `oceanus-nym-vpn-exit.ch`. In this run the names end in `patacon-nym.xyz` and `onchainaustria.at`. The page compares addresses only.

## 3. Bypass check

**In a real browser.** Chrome 159.0.8154.6, a fresh profile, 2026-12-24 15:51 UTC. After the tunnel stood, the page tried seven ways past it. An empty frame without policy and guard tried the same seven, to show that the attempts work. Chrome's own network log is the second witness.

| Way out | Without protection | On our pages | Requests in Chrome's log, without and with |
| --- | --- | --- | --- |
| fetch | **got out**, the node answered | closed, refused by the browser | seen, none |
| XMLHttpRequest | **got out**, the node answered | closed, refused by the browser | seen, none |
| WebSocket | **got out**, the node answered | closed, refused by the browser | seen, none |
| EventSource | **got out**, the request left | closed, refused by the browser | seen, none |
| Beacon | **got out**, the request left | closed, refused by the browser | seen, none |
| Image | **got out**, the request left | closed, refused by the browser | seen, none |
| WebRTC | **got out**, a server answered with the visitor's address | closed, switched off by our code | seen, none |

The tunnel went on: the chain answered through it after all this in 0.3 s.

What does it:
- **Our code** wraps `fetch` and `XMLHttpRequest` and refuses a direct request to the node or to the address service. It also takes WebRTC away, because in our test WebRTC got out past every policy we set.
- **The page's policy** names what may be contacted while the tunnel is built: its own server, `validator.nymtech.net` and port 9001 of any server, because gateways are chosen at run time. 584 of the 584 nodes in Nym's list that offer an encrypted WebSocket use that port. Until December 24 the policy allowed every `wss:` address. WebKit, the engine of Safari, takes that as leave for `https:` too: there a direct request got past the browser before the tunnel stood, and only our code refused it. This test found it.
- **A second policy** follows as soon as the tunnel stands: `connect-src 'self'`. It closes WebSockets to everybody and the list of nodes. The tunnel lives in a worker, which keeps the policy it started with.

The same page in two other engines, without a network log: Firefox 162.0.1 closed 7 of 7, 7 got out of the frame, and the tunnel went on. WebKit 27.2 closed 7 of 7, 5 got out of the frame, and the tunnel went on.

**In Node**, for the visit in section 2:

| Check | Result |
| --- | --- |
| Every new TCP socket of both processes (`net.client.socket`) | pass, only the tunnel's own hosts |
| Every name lookup of both processes | pass, only the tunnel's own hosts |
| Control: one direct request on purpose | seen by both checks, so they work |

**Additional Chrome checks · 2026-12-24 15:51 UTC.** These three results are separate from the seven above.

| Way | Result | What it means |
| --- | --- | --- |
| WebRTC started in a new empty frame | got out | A new frame has its own WebRTC implementation. Disabling WebRTC in the parent alone cannot protect the frame |
| A `preconnect` tag added by a script | got out | A browser can start a connection ahead of a normal request. The launch pages need no such hint |
| A WebSocket to the chain node from a worker started before the tunnel stood | refused | Such a worker keeps the first policy. That keeps the tunnel alive, and leaves port 9001 of any server and Nym's list of nodes open to it. The launch pages start no worker but the tunnel's by then |

Links you click open directly too. So this stops accidents and careless code. It does not stop hostile code inside the page. The page loads no code from others. The Node check does not see UDP, reused sockets or other threads.

## 4. Latency
Medians of 3 visits each way, one after the other, on December 22, 2026. In brackets the fastest and the slowest. Joining includes 15 seconds in which the contract makes newcomers wait.

| Step | Mixnet, s | Direct, s |
| --- | --- | --- |
| Join the list | 26.2 (25.9 to 33.5) | 21.2 (21.1 to 21.3) |
| Read the list from the chain | 1.0 (1.0 to 1.2) | 0.1 (0.1 to 0.1) |
| Create a launch and freeze the list | 10.5 (9.5 to 12.0) | 3.1 (3.1 to 3.1) |
| Creator's seat | 5.8 (4.8 to 6.4) | 1.4 (1.4 to 1.4) |
| Prove and buy a seat | 5.8 (4.9 to 6.6) | 1.4 (1.3 to 1.8) |
| Second seat, refused | 1.3 (1.2 to 1.4) | 0.3 (0.3 to 0.3) |

The start costs more than the steps, once per page load:

| Start | Mixnet, s | Direct, s |
| --- | --- | --- |
| Tunnel opens, joining and buying | 5.0 and 16.7 | none needed |
| First request after that, joining and buying | 22.2 and 25.0 | 0.2 |
| In Chrome: tunnel opens, then the first request | 4.9, then 15.3 | not measured |
| First request on 10 working tunnels | 11.2 (9.1 to 16.6) | not measured |

Whole visits in a browser through the mixnet, with both exits as the page showed them:

| When | Page | Seconds | Requests after the second tunnel stood | Joined from | Bought from |
| --- | --- | --- | --- | --- | --- |
| 2026-12-25 19:29 UTC | Flap | 129 | 15 | `103.97.91.245` | `89.36.161.218` |
| 2026-12-25 19:31 UTC | OpenFour | 114 | 17 | `185.254.197.240` | `128.127.180.224` |
| 2026-12-25 19:34 UTC | Flap | 99 | 15 | `185.246.188.209` | `178.128.60.159` |
| 2026-12-25 19:36 UTC | OpenFour | 89 | 17 | `141.227.129.27` | `37.221.208.234` |
| 2026-12-25 19:52 UTC | OpenFour | 137 | 17 | `178.128.60.159` | `185.254.197.121` |

**What we did about it.** Calls of the same moment share one request. Transaction numbers and gas are known beforehand and not asked for. The other buyers get ready while the creator works.

## What the mixnet does not hide
- **Time.** Joining and buying within minutes can be matched by the clock. The test pages do that for the sake of the test, with four people at the same moment. In earnest, leave a day between them.
- **Money.** Coins sent from the verified wallet to the buying wallet connect the two on the chain. So does one payer for both. The demo's test wallet pays for a visitor and three played people at the same moment, so there the chain leaves a guess among four, mixnet or not. See [privacy.md](privacy.md#what-our-demo-gives-away).
- **Wallet programs.** A browser wallet sends its transactions itself, past the page. The wallet-free launch pages sign with throwaway keys. [Bring two test wallets](buyer.md) to sign offline instead. `create.html` uses the creator's wallet and hides nothing.
- **That you use Nym.** The gateway, the list of nodes and your internet provider see your address and that you use Nym.

## Where the numbers come from

| Run | When | Command | Saved in |
| --- | --- | --- | --- |
| Joining and buying in two processes | 2026-12-27 04:50 UTC, Node 24.24.0 | `node script/routing-report.ts` | `nym/routing.json` |
| Seven ways out in Chrome | 2026-12-24 15:51 UTC | `node script/ways-out.mjs URL` | `nym/browser.json` |
| The same in Firefox and WebKit | 2026-12-24 15:37 UTC and 2026-12-24 15:38 UTC | `node script/ways-out.mjs URL firefox`, and `webkit` | `nym/browser-others.json` |
| WebKit with the older policy | 2026-12-24 15:36 UTC | the same, before the change | `nym/browser-others.json` |
| 12 tunnels | 2026-12-24 15:34 UTC | `node script/routing-report.ts tunnels 12` | `nym/tunnels.json` |
| Whole visits in a browser | 2026-12-25 19:29 UTC, 2026-12-25 19:31 UTC, 2026-12-25 19:34 UTC, 2026-12-25 19:36 UTC, 2026-12-25 19:52 UTC | `KEEP=nym/visits.json node script/visit.mjs URL` | `nym/visits.json` |
| Six steps, both ways | 2026-12-22 22:07 UTC | `node script/latency.ts 3` | `nym/latency.json` |

In the browser runs the pages came from a server on the same machine, built from the files of this repository. Our own address is cut out of everything that is saved.
