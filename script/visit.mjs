// A whole visit in a clean headless browser: node script/visit.mjs URL [phone]   Prints what went wrong, exit 1 if anything did.
//   KEEP=nym/visits.json   adds the visit to that file, for the routing report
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
let loads = 0, places = "";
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
  ok = true;
} catch (e) { bad.push(String(e).slice(0, 300)); }
const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
if (wide > 0) { ok = false; bad.push(`${wide} px too wide`); }
const seconds = Math.round((Date.now() - t0) / 1000);
say(ok ? "done" : "FAILED");
// Two page loads belong to a visit, each further one gave up a way out.
console.log(JSON.stringify({ kind, ok, places, loads, said: await said(), hosts: [...hosts], bad }, null, 1));
if (process.env.KEEP) {
  const file = process.env.KEEP, all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  all.push({ date: new Date(t0).toISOString(), page: new URL(url).pathname.split("/").pop(), kind, ok, seconds, loads, exits: places.match(/\d+\.\d+\.\d+\.\d+/g), requests: Number((await said())?.match(/(\d+) requests/)?.[1] ?? 0), hosts: [...hosts], bad });
  writeFileSync(file, JSON.stringify(all, null, 1) + "\n");
}
await page.screenshot({ path: `${process.env.SHOTS ?? "/tmp"}/visit-${kind}.png` });
await browser.close();
process.exit(ok ? 0 : 1);
