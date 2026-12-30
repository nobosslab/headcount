import { again, another, ask, calls, COMPARED, cut, FLOWS, forget, installGuard, openTunnel, openWay, refused, RPC } from "./net.ts";
import { checkElements } from "./page-policy.ts";
import type { Compared } from "./unprotected.ts";
import { NAMES, tryWays, type Tried } from "./ways.ts";
const past = installGuard();
const $ = (id: string) => document.getElementById(id)!;
const safe = (s: unknown) => String(s).replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const flow = (f: { host: string; way: string; why: string }, when = "") => `<tr><td><code style="overflow-wrap:anywhere">${f.host}</code></td><td class="${f.way === "mixnet" ? "yes" : ""}">${f.way === "mixnet" ? "mixnet" : "direct"}</td><td>${when}${f.why}</td></tr>`;
$("flows").innerHTML = "<tr><th>Where</th><th>Way</th><th>Why</th></tr>" + Object.values(FLOWS).map((f) => flow(f)).join("") + flow({ host: location.host, way: "direct", why: "This page itself. In a launch also the files the proof is made with" }) + Object.values(COMPARED).map((f) => flow(f, "Only in this test, in the frame without protection. ")).join("");
const row = (name: string, good: boolean, text: string) => $("results").insertAdjacentHTML("beforeend", `<tr><td>${name}</td><td class="${good ? "yes" : "no"}">${safe(text)}</td></tr>`);

/** Everything the run found, for script/ways-out.mjs. */
const found: Record<string, unknown> = {};
const now = () => performance.timeOrigin + performance.now();

/** Tries the direct way before the tunnel stands: as the page's own code would, and past our guard, where only the browser's policy is left. */
async function tryDirect() {
  const body = { method: "POST", body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' };
  const stopped = (f: typeof fetch) => f(RPC, body).then(() => false, () => true);
  const guard = await stopped((...a) => window.fetch(...a)), policy = await stopped((...a) => past.fetch.call(window, ...a));
  return { guard: guard && refused.length > 0, policy };
}
/** The same seven tries in an empty frame without protection. */
const frame = $("open") as HTMLIFrameElement;
const ready = new Promise<void>((done) => addEventListener("message", (e) => { if (e.source === frame.contentWindow && e.data === "ready") done(); }));
async function without(): Promise<Compared> {
  frame.src = "unprotected.html";
  const answer = new Promise<Compared>((done) => addEventListener("message", (e) => { if (e.source === frame.contentWindow && e.data?.ways) done(e.data); }));
  const late = new Promise<Compared>((done) => setTimeout(() => done({ ways: NAMES.map((way) => ({ way, state: "unclear", how: "not tried" })) }), 25_000));
  await Promise.race([ready, late]);
  frame.contentWindow!.postMessage("try", location.origin);
  try { return await Promise.race([answer, late]); }
  finally { frame.remove(); }
}

$("start").onclick = async () => {
  ($("start") as HTMLButtonElement).disabled = true;
  $("results").hidden = false;
  const say = (t: string) => { $("say").textContent = t; };
  let good = true;
  const step = (name: string, ok: boolean, text: string) => { good &&= ok; row(name, ok, text); };
  try {
    const blocked = await tryDirect();
    step("Direct request to BNB Chain, from our code", blocked.guard, blocked.guard ? "refused by our guard" : "went out");
    step("The same past the guard", blocked.policy, blocked.policy ? "refused by the browser" : "went out");
    say(again ? another() : "Opening a way through the mixnet…");
    const t = performance.now(), sec = () => (performance.now() - t) / 1000;
    const tunnel = openTunnel().then(sec), exit = await openWay(), first = calls.find((c) => c.ok)!.ms / 1000;
    step("Mixnet connection", true, `open after ${(await tunnel).toFixed(1)} s, first answer from BNB Chain ${first.toFixed(1)} s later`);
    say("Trying seven ways past the mixnet, here and in an empty frame without protection…");
    found.pageTries = now();
    const here = await tryWays(past, "page");
    const elements = checkElements();
    step("New empty frame", elements.frame, elements.frame ? "creation refused before WebRTC" : "no confirmed refusal");
    step("New preconnect link", elements.preconnect, elements.preconnect ? "creation refused before a URL was set" : "no confirmed refusal");
    found.frameTries = now();
    const open = await without();
    found.done = now();
    const cell = (x: Tried, good: boolean) => `<td class="${x.state === "unclear" ? "" : good ? "yes" : "no"}">${x.how}</td>`;
    $("ways").innerHTML = "<tr><th>Way out</th><th>Without protection</th><th>On our pages</th></tr>" + here.map((h, i) => `<tr><td>${h.way}</td>${cell(open.ways[i]!, false)}${cell(h, h.state === "stopped")}</tr>`).join("");
    $("tried").hidden = false;
    const shut = here.filter((h) => h.state === "stopped").length;
    step("Standard checks", shut === here.length, `${shut} of ${here.length} closed, see the table below`);
    say("Reading BNB Chain's test network through the same tunnel, after everything else is closed…");
    const [chain, block] = await Promise.all([ask("eth_chainId"), ask("eth_blockNumber")]);
    step("BNB Chain test network", chain === "0x61", `chain ${Number(chain)}, block ${Number(block).toLocaleString("en")}`);
    if (open.ip) row("A server you contact directly sees", true, cut(open.ip));
    const compared = !!open.ip && exit !== open.ip;
    step("A server behind the mixnet sees", compared, open.ip ? exit : "Could not compare the direct address");
    const controls = open.ways.filter(w => w.state === "out").length;
    step("Direct controls", controls === here.length, String(controls) + " of " + here.length + " seen. Missing controls are inconclusive.");
    for (const c of calls) row(`<code>${c.what}</code>`, c.ok, `${(c.ms / 1000).toFixed(1)} s`);
    Object.assign(found, { good, blocked, elements, tunnel: await tunnel, first, exit, here, without: open.ways, compared, calls });
    say(good ? "The testnet read used Nym. The page stopped seven standard checks and refused creation of both extra elements. The comparison frame used direct connections. See the controls below." : "A check failed or could not be confirmed. See the results below.");
  } catch (e: any) {
    good = false;
    forget();
    row("Stopped", false, e?.message ?? e);
    $("say").innerHTML = `The mixnet did not answer, and the page did not go around it. Try again in a minute, or see both exits in <a href="film.mp4#t=110">the film</a>.`;
  }
  document.body.dataset.found = JSON.stringify(found);
  document.body.dataset.done = good ? "good" : "bad";
};
if (again) $("start").click();
