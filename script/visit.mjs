// A whole visit in a clean headless browser: node script/visit.mjs URL [phone]   Prints what went wrong, exit 1 if anything did.
//   KEEP=nym/visits.json   adds the visit to that file, for the routing report
//   CHAIN=http://127.0.0.1:8647   the node on which the four are compared as an outsider would, the public one by default
//   EXITS=A,B,C            only against script/page-check.sh: the exit of each tunnel in turn, "silent" for one that never answers
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { outsider } from "./outsider.ts";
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
let loads = 0, places = "", four = {}, seconds = 0;
page.on("load", () => { loads++; });
const said = () => page.evaluate(() => document.getElementById("say")?.innerText);
const say = (s) => console.log(kind, ((Date.now() - t0) / 1000).toFixed(0) + " s", s);
let ok = false;
try {
  await page.goto(url, { waitUntil: "load" });
  for (const label of ["Join the list", "Go on with a new connection", "Let the creator start", "Take two seats", "Take one seat"]) {
    const b = page.getByRole("button", { name: label, exact: true });
    await Promise.race([b.waitFor({ timeout: 240_000 }), page.getByRole("button", { name: "Start again" }).waitFor({ timeout: 240_000 }).then(() => { throw Error("the page stopped"); })]);
    if (label === "Take two seats") places = (await said()).match(/You joined from [^\n]*?mixnet\./)?.[0] ?? "";
    await b.click(); say(label);
  }
  const ask = page.getByRole("button", { name: "Show me which one is me" });
  await Promise.race([ask.waitFor({ timeout: 240_000 }), page.getByRole("button", { name: "Start again" }).waitFor({ timeout: 240_000 }).then(() => { throw Error("the page stopped"); })]);
  seconds = Math.round((Date.now() - t0) / 1000); say("the end");
  if (!places) throw Error("the page did not name both ways out");
  // The end says who is played and what an outsider can see, and links all eight transactions. The chain has to agree.
  const end = await page.evaluate(() => ({ say: document.getElementById("say").innerText, links: [...document.querySelectorAll("#say a")].map((a) => a.href), secret: document.getElementById("secret").innerText }));
  for (const words of [/Four joined, four (paid|bought)\. One is you\. Try to find yourself\./, "The three others are played by this page", "A blind guess is right once in four", "everybody sees that these four came together", /leave a day between joining and (paying|buying)/i]) if (!(words.test?.(end.say) ?? end.say.includes(words))) throw Error(`the end does not say: ${words}`);
  if (!/Refused:.*(AlreadyBacked|PeopleAlreadySeated)/.test(end.secret)) throw Error("the second seat was not refused");
  const [last, ...eight] = end.links.filter((h) => h.includes("/tx/")).map((h) => h.split("/").pop()), joined = eight.slice(0, 4), paid = eight.slice(4), chain = process.env.CHAIN;
  if (eight.length !== 8 || new Set(eight).size !== 8 || last !== paid[3]) throw Error("the end does not link four who joined and four who paid");
  await page.waitForTimeout(9000); // what is left in the wallets goes back to the tap now, and an outsider sees that too
  const seen = await outsider(joined, paid, chain);
  if (seen.differs.length || seen.payers.length !== 1 || !end.links.some((h) => h.toLowerCase().endsWith(`/address/${seen.payers[0]}`))) throw Error(`the chain tells one of the four apart: ${seen.differs.join("; ")} ${seen.payers}`);
  await ask.click();
  const mine = await page.evaluate(() => [...document.querySelectorAll("#secret a[href*='/address/']")].map((a) => a.textContent)), named = await page.evaluate(() => [...document.querySelectorAll("#say a[href*='/tx/']")].slice(1).map((a) => a.textContent));
  if (mine.length !== 2 || !named.slice(0, 4).includes(mine[0]) || !named.slice(4).includes(mine[1])) throw Error("the answer does not name one who joined and one who paid");
  four = { payer: seen.payers[0], apart: seen.apart, joined, paid };
  ok = true;
} catch (e) { bad.push(String(e).slice(0, 300)); }
const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
if (wide > 0) { ok = false; bad.push(`${wide} px too wide`); }
seconds ||= Math.round((Date.now() - t0) / 1000);
say(ok ? "checked" : "FAILED");
// Two page loads belong to a visit, each further one gave up a way out.
console.log(JSON.stringify({ kind, ok, places, seconds, four, loads, said: await said(), hosts: [...hosts], bad }, null, 1));
if (process.env.KEEP) {
  const file = process.env.KEEP, all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  all.push({ date: new Date(t0).toISOString(), page: new URL(url).pathname.split("/").pop(), kind, ok, seconds, loads, exits: places.match(/\d+\.\d+\.\d+\.\d+/g), requests: Number((await said())?.match(/(\d+) requests/)?.[1] ?? 0), four, hosts: [...hosts], bad });
  writeFileSync(file, JSON.stringify(all, null, 1) + "\n");
}
await page.screenshot({ path: `${process.env.SHOTS ?? "/tmp"}/visit-${new URL(url).pathname.split("/").pop().replace(".html", "")}-${kind}.png`, fullPage: true });
await browser.close();
process.exit(ok ? 0 : 1);
