// Nym's routing report for the live launch: node script/routing-report.ts    writes nym/routing.json and docs/routing.md
//   node script/routing-report.ts tunnels 12    opens tunnels only and writes nym/tunnels.json: how many exits answer
//   node script/routing-report.ts write         saves the text from existing runs (IP redaction calls the echo service)
//   node script/routing-report.ts check         compares saved text offline, with no live imports, queries or writes
// Joining and buying run in two processes with a tunnel each, as two page loads do. Node reports every socket and every name
// lookup of each process. Three other runs are printed with it: nym/browser.json (script/ways-out.mjs), nym/visits.json
// (script/visit.mjs) and nym/latency.json (script/latency.ts).
import dc from "node:diagnostics_channel";
import dns from "node:dns";
import { fork } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Place } from "../site/live.ts";
import { COMPARED, FLOWS, RPC } from "../site/flow-map.ts";
import { withoutOurs } from "./own-address.mjs";

const [major, minor] = process.versions.node.split(".").map(Number) as [number, number];
if (!((major === 22 && minor >= 17) || (major === 24 && minor >= 2) || major >= 25)) throw Error("This Node does not report every socket. Take 24.2 or later.");
type Lookup = { name: string; ms: number; phase: Phase };
type Phase = "before" | "setup" | "app" | "control";
type Look = { exit?: string; first?: number; error?: string; tunnel?: number };
type Half = Look & { secret: string; exitAtTheEnd: string; requests: number; failed: number; own: string[]; bypass: string[]; lookups: Lookup[]; caught?: boolean; directFirst?: number };
/** AVOID is the exit of the first half. */
type Order = { half: "join" | "buy" | "look"; secret?: string; avoid?: string };

/** One process, one tunnel. */
async function half({ half, secret, avoid }: Order): Promise<Look | Half> {
  const { http } = await import("viem");
  const { Identity } = await import("@semaphore-protocol/identity");
  const { Group } = await import("@semaphore-protocol/group");
  const { live, playedPerson, seatProof } = await import("../site/live.ts");
  const { calls, exitAddress, buyerMixnet, openTunnel, probe } = await import("../site/net.ts");
  let phase = "before" as Phase, start = performance.now();
  const sockets: { phase: Phase; host: string }[] = [], lookups: Lookup[] = [], lookup = dns.lookup as any;
  (dns as any).lookup = function (name: string, ...rest: unknown[]) { lookups.push({ name, ms: Math.round(performance.now() - start), phase }); return lookup.call(dns, name, ...rest); };
  dc.subscribe("net.client.socket", ({ socket }: any) => {
    const openedIn = phase;
    let host: string | undefined, once = false;
    socket.once("lookup", (_e: unknown, _a: string, _f: number, name: string) => { host = name; });
    socket.on("connectionAttempt", (ip: string) => { if (!once) sockets.push({ phase: openedIn, host: host ?? ip }); once = true; });
  });
  const hosts = (p: Phase) => [...new Set(sockets.filter((s) => s.phase === p).map((s) => s.host))];
  // The proof library may use cached circuits. In the browser they come from the page's own server.
  if (half === "buy") for (const size of [9, 17, 33, 65, 129, 257, 513]) await seatProof(playedPerson(0), new Group([playedPerson(0).commitment, ...Array.from({ length: size - 1 }, (_, i) => BigInt(i + 1))]), "0x01", "0x01");
  phase = "setup";
  start = performance.now();
  try { await openTunnel(); } catch (e) { return { error: String((e as Error).message) }; }
  const tunnel = Math.round(performance.now() - start);
  phase = "app";
  const [where, chain] = await Promise.allSettled([exitAddress(), probe()]), exit = where.status === "fulfilled" ? where.value : undefined, first = calls[0]?.ms;
  if (chain.status === "rejected") return { exit, tunnel, error: /JSON/.test(chain.reason.message) ? "the chain node refused this exit" : "silent" };
  if (!exit) return { tunnel, first, error: "the address service did not answer" };
  if (half === "look") return { exit, tunnel, first };
  if (exit === avoid) return { exit, tunnel, first, error: "the same exit as for joining" };
  // The test node accepted only the first of two tap payments in a batch on Dec 27.
  // Wait for each setup receipt, as the buyer-owned test wallets already do.
  const game = live(JSON.parse(readFileSync("site/place.json", "utf8")) as Place, buyerMixnet(), 800, undefined, true);
  const me = secret ? Identity.import(secret) : new Identity();
  if (half === "join") await game.join(game.wallet(), me);
  else {
    const creator = game.wallet(), mine = game.wallet(), launch = await game.open(creator, [mine]);
    await game.sit(launch, playedPerson(0), creator);
    if (!("hash" in await game.sit(launch, me, mine))) throw Error("the seat was refused");
    if (!("refused" in await game.sit(launch, me, game.wallet(), true))) throw Error("the second seat was not refused");
  }
  const requests = calls.length, failed = calls.filter((c) => !c.ok).length, exitAtTheEnd = await exitAddress();
  const own = hosts("setup"), bypass = hosts("app").filter((h) => !own.includes(h)), done = { exit, tunnel, first, secret: me.export(), exitAtTheEnd, requests, failed, own, bypass, lookups: [...lookups] };
  if (half === "join") return done;
  phase = "control"; // one request on purpose past the mixnet: the check has to see it
  const t = performance.now();
  await live({} as Place, http(RPC)).pub.getChainId();
  const directFirst = Math.round(performance.now() - t);
  await new Promise((r) => setTimeout(r, 200));
  return { ...done, directFirst, caught: hosts("control").includes(FLOWS.rpc.host) && lookups.some((l) => l.phase === "control" && l.name === FLOWS.rpc.host) };
}
if (import.meta.main && process.send) {
  process.once("message", (order: Order) => half(order).then((r) => process.send!(r, () => process.exit(0)), (e) => { console.error(e); process.exit(1); }));
  await new Promise(() => {});
}
const run = (order: Order) => new Promise<Look | Half>((done, fail) => {
  const child = fork(import.meta.filename, { stdio: ["ignore", "ignore", "inherit", "ipc"] });
  child.once("message", (r) => done(r as Half));
  child.once("exit", (code) => { if (code) fail(Error(`${order.half} stopped with ${code}`)); });
  child.send(order);
});
const save = async (file: string, data: unknown) => writeFileSync(file, await withoutOurs(typeof data === "string" ? data : JSON.stringify(data, null, 1) + "\n"));
type Node = { node: number; name: string; country: string; exit: boolean } | null;
/** Looks an address up in Nym's public list of nodes. */
async function nymList() {
  const all: any[] = [];
  for (let page = 0, total = 1; all.length < total; page++) {
    const r = await (await fetch(`https://${FLOWS.nymApi.host}/api/v2/nym-nodes/described?page=${page}`)).json() as any;
    if (!r.data.length) break;
    all.push(...r.data);
    total = r.pagination.total;
  }
  const find = (ip: string): Node => {
    const n = all.find((x) => x.description.host_information.ip_address.includes(ip));
    return n ? { node: n.node_id, name: n.description.host_information.hostname ?? "", country: n.description.auxiliary_details?.location ?? "", exit: !!n.description.declared_role?.exit_ipr } : null;
  };
  return { find, nodes: all.length, ports: all.map((n) => n.description.mixnet_websockets?.wss_port).filter(Boolean) as number[], exits: all.filter((n) => n.description.declared_role?.exit_ipr).length };
}

const mode = process.argv[2];
if (import.meta.main && mode === "tunnels") {
  const many = Number(process.argv[3] ?? 12), date = new Date().toISOString(), looks: Look[] = [], list = await nymList();
  while (looks.length < many) looks.push(...await Promise.all(Array.from({ length: Math.min(4, many - looks.length) }, () => run({ half: "look" }))));
  await save("nym/tunnels.json", { date, nodes: list.nodes, exits: list.exits, tunnels: looks.map((l) => ({ ...l, listed: l.exit ? list.find(l.exit) : undefined })) });
  console.log(readFileSync("nym/tunnels.json", "utf8"));
  process.exit(0);
}
if (import.meta.main && mode === undefined) {
  const { MOST, seen } = await import("../site/net.ts");
  const date = new Date().toISOString(), given: string[] = [];
  /** Like the page: three tries for each half, and never the exit of the first half for the second. */
  const way = async (order: Order) => {
    for (let i = 0; i < MOST; i++) {
      const r = await run(order);
      if ("requests" in r) return r;
      given.push(`${order.half}: ${r.error}`);
      console.log(order.half, r);
    }
    throw Error(`no way out for ${order.half} after ${MOST} tries`);
  };
  const joined = await way({ half: "join" });
  console.log("joined from", joined.exit);
  const bought = await way({ half: "buy", secret: joined.secret, avoid: joined.exit });
  console.log("bought from", bought.exit);
  const [list, direct] = await Promise.all([nymList(), seen(fetch)]), { secret: _, ...first } = joined, { secret: __, ...second } = bought;
  await save("nym/routing.json", { date, waitForSetup: true, node: process.versions.node, given, nymNodes: list.nodes, nymExits: list.exits, gateways: list.ports.length, gatewaysOn9001: list.ports.filter((p) => p === 9001).length, join: { ...first, listed: list.find(first.exit!) }, buy: { ...second, listed: list.find(second.exit!) }, directDiffers: ![first.exit, second.exit].includes(direct) });
}

// The text. Every number comes from one of the saved runs.
const readRun = (file: string) => { if (!existsSync(file)) throw Error(`${file} is missing`); return JSON.parse(readFileSync(file, "utf8")); };
type Saved = Omit<Half, "secret"> & { listed: Node };
export function renderReport(load = readRun) {
  const R = load("nym/routing.json") as { date: string; waitForSetup?: boolean; node: string; given: string[]; nymNodes: number; nymExits: number; gateways: number; gatewaysOn9001: number; join: Saved; buy: Saved; directDiffers: boolean };
  const T = load("nym/tunnels.json") as { date: string; exits: number; tunnels: (Look & { listed?: Node })[] };
  const B = load("nym/browser.json"), O = load("nym/browser-others.json"), V = load("nym/visits.json") as { date: string; page: string; kind: string; ok: boolean; seconds: number; loads: number; exits: string[] | null; requests: number }[];
  const L = load("nym/latency.json") as { date: string; rounds: number; tunnelMs: number; flows: Record<string, { direct: number[]; mixnet: number[] }> };

  const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return ((s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) / 1000).toFixed(1); };
  const sec = (ms: number) => (ms / 1000).toFixed(1), range = (a: number[]) => `${sec(Math.min(...a))} to ${sec(Math.max(...a))}`;
  const day = (iso: string) => new Date(iso).toLocaleString("en", { dateStyle: "long", timeZone: "UTC" }), at = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;
  const code = (names: string[]) => names.map((n) => `\`${n}\``).join(", "), node = FLOWS.rpc.host, api = FLOWS.nymApi.host;
  const listed = (n: Node) => !n ? "not in Nym's list" : `${n.exit ? "yes" : "in the list, but not as an exit"}, node ${n.node}, \`${n.name}\`${n.country ? `, ${n.country}` : ""}`;
  /** The part of a node's name that belongs to its operator. */
  const owner = (n?: Node) => n?.name.split(".").slice(-2).join(".") ?? "", H = [R.join, R.buy];
  const bypass = [...new Set(H.flatMap((h) => h.bypass))], differ = R.join.exit !== R.buy.exit, stay = H.every((h) => h.exit === h.exitAtTheEnd);
  const outside = [...new Set(H.flatMap((h) => h.lookups.filter(l => l.phase === "app" && l.name !== api && !h.own.includes(l.name)).map(l => l.name)))];
  const stopped = B.ways.filter((w: any) => w.page.state === "stopped").length, gotOut = B.ways.filter((w: any) => w.frame.state === "out").length, quiet = Object.values(B.log.page).every((n) => n === 0);
  const nodeOK = H.every(h => !!h.exit && h.requests > 0) && !bypass.length && !outside.length && R.buy.caught && differ && stay && R.directDiffers;
  const browserOK = B.good && O.firefox.good && O.webkit.good && B.ways.length === 7 && stopped === B.ways.length && quiet;
  const good = !!(nodeOK && browserOK);
  const publisher = "snark-artifacts.pse.dev"; // same host as script/site.sh
  const lookedUp = R.buy.lookups.some(l => l.phase === "before" && l.name.toLowerCase().replace(/\.$/, "") === publisher);
  const circuits = lookedUp
    ? " Before the clock started, the buying process looked up `" + publisher + "`. A lookup alone cannot show whether it also fetched the circuit files."
    : "";
  const left = B.left ?? {};
  const rtc = left.stunSent && left.rtc !== "got out" ? "STUN traffic left the browser" : left.rtc ?? "not recorded";
  const preconnect = left.preconnect ?? "not recorded", worker = left.worker ?? "not recorded";
  const extra = rtc === "got out" && preconnect === "got out"
    ? "**Two additional attempts got out** through WebRTC in a new empty frame and a script-added `preconnect` link."
    : "Additional checks found WebRTC in a new empty frame (" + rtc + ") and a script-added `preconnect` link (" + preconnect + ").";
  const answered = T.tunnels.filter((t) => t.exit && !t.error), refusing = T.tunnels.filter((t) => t.error?.includes("refused")), silent = T.tunnels.filter((t) => t.error && !refusing.includes(t)), withExit = T.tunnels.filter((t) => t.exit);
  const owners = withExit.map((t) => owner(t.listed)).filter(Boolean), often = [...new Set(owners)].map((o) => [o, owners.filter((x) => x === o).length] as const).sort((a, b) => b[1] - a[1])[0];
  const full = V.filter((v) => v.ok), title: Record<string, string> = { "flap.html": "Flap", "live.html": "OpenFour" };
  /** One line for each name, with the time of the first question. */
  const names = (h: Saved) => [...new Set(h.lookups.filter((l) => l.phase !== "before" && l.phase !== "control").map((l) => l.name))].map((n) => { const all = h.lookups.filter((l) => l.name === n && l.phase !== "before" && l.phase !== "control"); return `\`${n}\` ${all.length} times, first after ${sec(all[0]!.ms)} s`; }).join("<br>");
  const early = (B.log.namesBeforeTheFrame as string[]).filter((n) => n === api || !/(^|\.)(google|googleapis|gvt1)\.com$/.test(n)), chromes = [...new Set([...B.log.chromeItself, ...B.log.all].filter((n: string) => /(^|\.)(google|googleapis|gvt1)\.com$/.test(n)))] as string[];
  const flow = (f: { host: string; way: string; why: string }, when = "") => `| \`${f.host}\` | ${f.way === "mixnet" ? "**mixnet**" : "clearnet"} | ${when}${f.why} |`;

  const md = `# Routing report

**Node check · ${nodeOK ? "Pass" : "FAIL"} · ${at(R.date)}.** Our test visitor joined on BNB Chain testnet through \`${R.join.exit}\` and bought through \`${R.buy.exit}\`. ${differ ? "The two Nym exits were different." : "Both steps used the same exit."} We recorded ${R.join.requests + R.buy.requests} requests to the chain node over the mixnet${R.join.failed + R.buy.failed ? `, including ${R.join.failed + R.buy.failed} failed requests` : ""}. ${bypass.length ? "We also saw other connections during the test." : "The connection log showed no other outbound connection during the application steps."}

${R.waitForSetup ? "The Node test waits for each setup receipt. If the test node reports a full transaction pool, the buyer transport can resubmit the same signed bytes through the same tunnel up to three times. The fee and nonce stay the same. The quick demo still batches setup payments.\n\n" : ""}**Browser check · ${browserOK ? "" : "FAIL · "}${at(B.date)}.** Chrome blocked ${stopped} of ${B.ways.length} standard attempts outside the mixnet. ${extra} The early worker reported “${worker}”. In the unprotected control frame, ${gotOut} of ${B.ways.length} standard attempts connected.

\`script/routing-report.ts\` builds this report from the [recorded runs](#where-the-numbers-come-from), using \`@nymproject/mix-fetch\` 3.1.2. Run the browser check yourself on the site's \`routing.html\`.

## Why it matters here
A zero-knowledge proof hides which person bought. It does not hide the address the request came from. If the same address joins the list and buys a seat, the network node can connect the two, and the proof was for nothing. So there is no direct way to the node in the launch pages, not even when the mixnet fails.

The launch pages in this report are the three where people take a seat: \`flap.html\`, \`live.html\` and \`seat.html\`. The page where a creator opens a launch, \`create.html\`, does not use the mixnet. A launch shows who made it, so there is nothing to hide from the node, and its buyers never pass through that page.

## 1. Outbound flows

| Where | Way | What for, and why not the mixnet |
| --- | --- | --- |
${Object.values(FLOWS).map((f) => flow(f)).join("\n")}
| the node of the creator's own wallet | clearnet | Only in \`create.html\`. The page asks the wallet, the wallet asks the node it is set to. That node learns the creator's address on the internet and which launch it is. The page itself contacts nobody but its own server, and its policy allows nothing else. A wallet that does not know the test network is offered \`${node}\` |
| the page's own server | clearnet | The page itself and the circuit files of the proof. Learns that somebody opened the page, that a proof is about to be made and how long the list is. Our host is Cloudflare, whose header asks the browser to report files that failed to load to \`a.nel.cloudflare.com\` |
${Object.values(COMPARED).map((f) => flow(f, "Only when you press the button in \`routing.html\`, from an empty frame without protection. ")).join("\n")}
| \`${node}\` | clearnet | The practice launch copies the test network into the browser. If a name server blocks this address, as Quad9 and AdGuard do, the page asks \`bsc-testnet.bnbchain.org\`, then \`bsc-testnet.drpc.org\`. It sends no transaction and has nothing to do with the list. It works without the mixnet on purpose |
| \`bsc-testnet.bnbchain.org\` | clearnet | The front page opens saved receipts locally. The optional live check sends five transaction hashes and a chain ID request to this node. It sees your IP. |

The [buyer with their own test wallets](buyer.md) uses the same browser transport. The buyer downloads a self-contained signer directly from the site and opens that file offline. The measurements below predate that feature. The app loads its own proof files and no external fonts, analytics or wallet connectors. In \`seat.html\` a buyer has three page loads and three tunnels: look at the launch, join, look again and pay. The exit for joining is never the one of the two others. It runs the same network code as the two launches measured below and was not measured for this report. Links to the block explorer and to Flap's site open only when you click them, directly and in a new tab: BscScan or Flap then sees your address and what you look at. Use them from Tor or the Nym VPN if that matters.

**Name lookups.** Before a tunnel stands, the device asks its own name server for two Nym hosts: the list of nodes and the entry gateway. Your internet provider can see that. The Node log lists these names during setup and application use, excluding the direct control and any earlier preparation.

| Half | Names |
| --- | --- |
| Joining | ${names(R.join)} |
| Buying | ${names(R.buy)} |

${outside.length ? `FAIL, also: ${code(outside)}.` : `\`${node}\` and \`${FLOWS.echo.host}\` are not among them. The library looks them up inside the tunnel.`}${circuits} On the site the circuit files come from the page’s own server. A name in Chrome’s separate log alone does not establish a direct application request. Before the unprotected control ran, Chrome recorded ${code(early)}${B.loads > 1 ? `. More than one gateway, because the page gave up ${B.loads - 1} way out in that run` : ""}. Chrome also asked for names of its own, which are not in our pages: ${code(chromes)}.

## 2. Two halves, two exits
Joining and buying ran in two processes, one tunnel each, as they run in two page loads on the site. \`${FLOWS.echo.host}\` was asked through each tunnel.

| | Joining | Buying |
| --- | --- | --- |
| Address a server saw | \`${R.join.exit}\` | \`${R.buy.exit}\` |
| Listed Nym exit | ${listed(R.join.listed)} | ${listed(R.buy.listed)} |
| The same address after the last transaction | ${H.map((h) => h.exit === h.exitAtTheEnd ? "yes" : `no, ${h.exitAtTheEnd}`).join(" | ")} |
| Requests to BNB Chain | ${H.map((h) => `${h.requests}${h.failed ? `, ${h.failed} failed` : ""}`).join(" | ")} |
| Entry gateway | ${H.map((h) => code(h.own.filter((n) => n !== api))).join(" | ")} |

Without the mixnet the service saw our own address, which we do not print. ${R.directDiffers ? "It is neither of the two." : "FAIL, it is one of the two."} Check the exits yourself in [Nym's public list](https://${api}/api/v2/nym-nodes/described): it had ${R.nymNodes} nodes on ${day(R.date)}, ${R.nymExits} of them exits. The country is what the operator states.${R.given.length ? ` Ways out given up in this run: ${R.given.join(", ")}.` : ""}

**The page checks it too.** The library picks an exit by chance, so both halves can get the same one. The page asks for the address of each exit. If the second is the first again, it loads again and takes another one before it buys, three tries in all. Then it stops and says why. The visitor reads both addresses in one sentence.

**Silent exits.** Of ${T.tunnels.length} tunnels we opened on ${day(T.date)}, ${answered.length} worked${silent.length ? `, ${silent.length} never answered` : ""}${refusing.length ? `, ${refusing.length} had an exit that the chain node refused` : ""}. ${withExit.length} told us their address: ${new Set(withExit.map((t) => t.exit)).size} different ones, ${withExit.filter((t) => t.listed?.exit).length} of them listed exits. An exit that does not answer both questions costs a new page load as well, within the same three tries. After that the page offers the film, the practice launch or a finished launch, never a direct request.

**Not covered.** Two addresses are not two operators.${often && often[1] > 1 ? ` ${often[1]} of the ${withExit.length} exits above carry names under \`${often[0]}\`.` : ""} In this run the names end in \`${owner(R.join.listed) || "unknown"}\` and \`${owner(R.buy.listed) || "unknown"}\`. The page compares addresses only.

## 3. Bypass check

**In a real browser.** ${B.browser}, a fresh profile, ${at(B.date)}. After the tunnel stood, the page tried seven ways past it. An empty frame without policy and guard tried the same seven, to show that the attempts work. Chrome's own network log is the second witness.

| Way out | Without protection | On our pages | Requests in Chrome's log, without and with |
| --- | --- | --- | --- |
${B.ways.map((w: any) => `| ${w.way} | ${w.frame.state === "out" ? "**got out**" : "did not get out"}, ${w.frame.how.replace("your address", "the visitor's address")} | ${w.page.state === "stopped" ? "closed" : "**NOT closed**"}, ${w.page.how} | ${B.log.frame[w.way] ? "seen" : "none"}, ${B.log.page[w.way] ? "**seen**" : "none"} |`).join("\n")}

The tunnel went on: the chain answered through it after all this in ${sec(B.calls.at(-1).ms)} s.

What does it:
- **Our code** wraps \`fetch\` and \`XMLHttpRequest\` and refuses a direct request to the node or to the address service. It also takes WebRTC away, because in our test WebRTC got out past every policy we set.
- **The page's policy** names what may be contacted while the tunnel is built: its own server, \`${api}\` and port 9001 of any server, because gateways are chosen at run time. ${R.gatewaysOn9001} of the ${R.gateways} nodes in Nym's list that offer an encrypted WebSocket use that port. Until December 24 the policy allowed every \`wss:\` address. WebKit, the engine of Safari, takes that as leave for \`https:\` too: there a direct request got past the browser before the tunnel stood, and only our code refused it. This test found it.
- **A second policy** follows as soon as the tunnel stands: \`connect-src 'self'\`. It closes WebSockets to everybody and the list of nodes. The tunnel lives in a worker, which keeps the policy it started with.

The same page in two other engines, without a network log: ${[["Firefox", O.firefox], ["WebKit", O.webkit]].map(([n, o]: any) => `${n} ${o.version} closed ${o.ways.filter((w: any) => w.page.state === "stopped").length} of ${o.ways.length}, ${o.ways.filter((w: any) => w.frame.state === "out").length} got out of the frame, and the tunnel ${o.calls.at(-1).ok ? "went on" : "STOPPED"}`).join(". ")}.

**In Node**, for the visit in section 2:

| Check | Result |
| --- | --- |
| Every new TCP socket of both processes (\`net.client.socket\`) | ${bypass.length ? `FAIL: ${bypass.join(", ")}` : "pass, only the tunnel's own hosts"} |
| Every name lookup of both processes | ${outside.length ? `FAIL: ${outside.join(", ")}` : "pass, only the tunnel's own hosts"} |
| Control: one direct request on purpose | ${R.buy.caught ? "seen by both checks, so they work" : "NOT seen, the check is broken"} |

**Additional Chrome checks · ${at(B.date)}.** These three results are separate from the seven above.

| Way | Result | What it means |
| --- | --- | --- |
| WebRTC started in a new empty frame | ${rtc} | A new frame has its own WebRTC implementation. Disabling WebRTC in the parent alone cannot protect the frame |
| A \`preconnect\` tag added by a script | ${preconnect} | A browser can start a connection ahead of a normal request. The launch pages need no such hint |
| A WebSocket to the chain node from a worker started before the tunnel stood | ${worker} | Such a worker keeps the first policy. That keeps the tunnel alive, and leaves port 9001 of any server and Nym's list of nodes open to it. The launch pages start no worker but the tunnel's by then |

Links you click open directly too. So this stops accidents and careless code. It does not stop hostile code inside the page. The page loads no code from others. The Node check does not see UDP, reused sockets or other threads.

## 4. Latency
Medians of ${L.rounds} visits each way, one after the other, on ${day(L.date)}. In brackets the fastest and the slowest. Joining includes 15 seconds in which the contract makes newcomers wait.

| Step | Mixnet, s | Direct, s |
| --- | --- | --- |
${Object.entries(L.flows).map(([k, v]) => `| ${k} | ${median(v.mixnet)} (${range(v.mixnet)}) | ${median(v.direct)} (${range(v.direct)}) |`).join("\n")}

The start costs more than the steps, once per page load:

| Start | Mixnet, s | Direct, s |
| --- | --- | --- |
| Tunnel opens, joining and buying | ${sec(R.join.tunnel!)} and ${sec(R.buy.tunnel!)} | none needed |
| First request after that, joining and buying | ${sec(R.join.first!)} and ${sec(R.buy.first!)} | ${sec(R.buy.directFirst!)} |
| In Chrome: tunnel opens, then the first request | ${B.tunnelSeconds.toFixed(1)}, then ${B.firstSeconds.toFixed(1)} | not measured |
| First request on ${answered.length} working tunnels | ${median(answered.map((t) => t.first!))} (${range(answered.map((t) => t.first!))}) | not measured |

Whole visits in a browser through the mixnet, with both exits as the page showed them:

| When | Page | Seconds | Requests after the second tunnel stood | Joined from | Bought from |
| --- | --- | --- | --- | --- | --- |
${full.map((v) => `| ${at(v.date)} | ${title[v.page] ?? v.page} | ${v.seconds} | ${v.requests} | \`${v.exits?.[0]}\` | \`${v.exits?.[1]}\` |`).join("\n")}

**What we did about it.** Calls of the same moment share one request. Transaction numbers and gas are known beforehand and not asked for. The other buyers get ready while the creator works.

## What the mixnet does not hide
- **Time.** Joining and buying within minutes can be matched by the clock. The test pages do that for the sake of the test, with four people at the same moment. In earnest, leave a day between them.
- **Money.** Coins sent from the verified wallet to the buying wallet connect the two on the chain. So does one payer for both. The demo's test wallet pays for a visitor and three played people at the same moment, so there the chain leaves a guess among four, mixnet or not. See [privacy.md](privacy.md#what-our-demo-gives-away).
- **Wallet programs.** A browser wallet sends its transactions itself, past the page. The wallet-free launch pages sign with throwaway keys. [Bring two test wallets](buyer.md) to sign offline instead. \`create.html\` uses the creator's wallet and hides nothing.
- **That you use Nym.** The gateway, the list of nodes and your internet provider see your address and that you use Nym.

## Where the numbers come from

| Run | When | Command | Saved in |
| --- | --- | --- | --- |
| Joining and buying in two processes | ${at(R.date)}, Node ${R.node} | \`node script/routing-report.ts\` | \`nym/routing.json\` |
| Seven ways out in Chrome | ${at(B.date)} | \`node script/ways-out.mjs URL\` | \`nym/browser.json\` |
| The same in Firefox and WebKit | ${at(O.firefox.date)} and ${at(O.webkit.date)} | \`node script/ways-out.mjs URL firefox\`, and \`webkit\` | \`nym/browser-others.json\` |
| WebKit with the older policy | ${at(O.webkitBefore.date)} | the same, before the change | \`nym/browser-others.json\` |
| ${T.tunnels.length} tunnels | ${at(T.date)} | \`node script/routing-report.ts tunnels ${T.tunnels.length}\` | \`nym/tunnels.json\` |
| Whole visits in a browser | ${full.map((v) => at(v.date)).join(", ")} | \`KEEP=nym/visits.json node script/visit.mjs URL\` | \`nym/visits.json\` |
| Six steps, both ways | ${at(L.date)} | \`node script/latency.ts ${L.rounds}\` | \`nym/latency.json\` |

In the browser runs the pages came from a server on the same machine, built from the files of this repository. Our own address is cut out of everything that is saved.
`;
  return { md, good, summary: { join: R.join.exit, buy: R.buy.exit, listed: H.map((h) => h.listed?.exit), requests: H.map((h) => h.requests), bypass, outside, given: R.given, rtc, preconnect, worker } };
}

if (import.meta.main) {
  if (mode !== undefined && mode !== "check" && mode !== "write") throw Error("Use check, write, tunnels or no argument for a live test.");
  const file = existsSync("public/docs") ? "public/docs/routing.md" : "docs/routing.md";
  const { md, good, summary } = renderReport();
  if (mode === "check") {
    if (readFileSync(file, "utf8") !== md) throw Error(file + " differs from the saved evidence");
  } else await save(file, md);
  console.log(good ? "Node and standard checks passed" : "FAIL", summary);
  process.exitCode = good ? 0 : 1;
}
