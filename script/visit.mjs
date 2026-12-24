// A whole visit in a clean headless browser: node script/visit.mjs URL [phone]   Prints what went wrong, exit 1 if anything did.
//   KEEP=nym/visits.json   adds the visit to that file, for the routing report
//   CHAIN=http://127.0.0.1:8647   the node that the tap's two payments are checked on, the public one by default
//   EXITS=A,B,C            only against script/page-check.sh: the exit of each tunnel in turn, "silent" for one that never answers
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const { chromium, devices } = await import("playwright");
const [url, kind = "desktop"] = process.argv.slice(2), t0 = Date.now(), bad = [], hosts = new Set();
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const { defaultBrowserType, ...phone } = devices["Pixel 7"];
const page = await (await browser.newContext(kind === "phone" ? phone : { viewport: { width: 1280, height: 800 } })).newPage();
page.on("pageerror", (e) => bad.push("error: " + String(e).slice(0, 200)));
page.on("console", (m) => m.type() === "error" && bad.push("console: " + m.text().slice(0, 200)));
page.on("requestfailed", (r) => bad.push("request: " + r.url().slice(0, 120)));
page.on("request", (r) => hosts.add(new URL(r.url()).host));
if (process.env.EXITS) await page.addInitScript((e) => { localStorage["fake-exits"] ??= e; }, process.env.EXITS);
let loads = 0, places = "", tap = {};
page.on("load", () => { loads++; });
const said = () => page.evaluate(() => document.getElementById("say")?.innerText);
const say = (s) => console.log(kind, ((Date.now() - t0) / 1000).toFixed(0) + " s", s);
let ok = false;
try {
  await page.goto(url, { waitUntil: "load" });
  for (const label of ["Join the list", "Go on with a new connection", "Let the creator start", "Take a seat", "Take a second seat", "Let the others in"]) {
    const b = page.getByRole("button", { name: label, exact: true });
    await Promise.race([b.waitFor({ timeout: 240_000 }), page.getByRole("button", { name: "Start again" }).waitFor({ timeout: 240_000 }).then(() => { throw Error("the page stopped"); })]);
    if (label === "Take a seat") places = (await said()).match(/You joined from [^\n]*?mixnet\./)?.[0] ?? "";
    await b.click(); say(label);
  }
  await page.getByRole("button", { name: "Play again" }).waitFor({ timeout: 240_000 });
  if (!places) throw Error("the page did not name both ways out");
  // The end says what the proof hides and what this demo gives away, and links the tap's two payments. The chain has to agree.
  const end = await page.evaluate(() => ({ say: document.getElementById("say").innerText, links: [...document.querySelectorAll("#say a")].map((a) => a.href), seen: document.getElementById("public").innerText, mine: [...document.querySelectorAll("#secret a[href*='/address/']")].map((a) => a.href.split("/").pop().toLowerCase()) }));
  for (const words of ["no proof says which of the", "this quick demo gives you away", "one test wallet paid the fees of both your wallets", "leave a day between the two"]) if (!end.say.includes(words)) throw Error(`the end does not say: ${words}`);
  for (const words of ["One test wallet of ours paid the fees of both wallets", "That can connect them", "Refused:", /AlreadyBacked|PeopleAlreadySeated/]) if (!(words.test?.(end.seen) ?? end.seen.includes(words))) throw Error(`"What everybody sees" does not say: ${words}`);
  const ask = async (method, ...params) => (await (await fetch(process.env.CHAIN ?? "https://bsc-testnet-rpc.publicnode.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
  const [first, second] = await Promise.all(end.links.filter((h) => h.includes("/tx/")).slice(-2).map((h) => ask("eth_getTransactionByHash", h.split("/").pop())));
  if (!first || !second || first.from !== second.from) throw Error("the two linked payments do not come from one wallet");
  if (end.mine.length !== 2 || !end.mine.includes(first.to) || !end.mine.includes(second.to) || first.to === second.to) throw Error("the two linked payments did not go to the visitor's two wallets");
  tap = { from: first.from, first: first.hash, second: second.hash, words: end.say.match(/about [^(]*? apart/)?.[0] };
  ok = true;
} catch (e) { bad.push(String(e).slice(0, 300)); }
const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
if (wide > 0) { ok = false; bad.push(`${wide} px too wide`); }
const seconds = Math.round((Date.now() - t0) / 1000);
say(ok ? "done" : "FAILED");
// Two page loads belong to a visit, each further one gave up a way out.
console.log(JSON.stringify({ kind, ok, places, tap, loads, said: await said(), hosts: [...hosts], bad }, null, 1));
if (process.env.KEEP) {
  const file = process.env.KEEP, all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  all.push({ date: new Date(t0).toISOString(), page: new URL(url).pathname.split("/").pop(), kind, ok, seconds, loads, exits: places.match(/\d+\.\d+\.\d+\.\d+/g), requests: Number((await said())?.match(/(\d+) requests/)?.[1] ?? 0), hosts: [...hosts], bad });
  writeFileSync(file, JSON.stringify(all, null, 1) + "\n");
}
await page.screenshot({ path: `${process.env.SHOTS ?? "/tmp"}/visit-${new URL(url).pathname.split("/").pop().replace(".html", "")}-${kind}.png`, fullPage: true });
await browser.close();
process.exit(ok ? 0 : 1);
