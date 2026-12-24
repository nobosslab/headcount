// One buyer of a real launch, pressed on seat.html in a clean browser through the mixnet: node script/seat-visit.mjs URL#LAUNCH [phone]
// Looks, joins, waits for the creator's freeze and first ticket, pays, waits for the start and collects. LAUNCH must not be frozen yet.
const { chromium } = await import("playwright");
const [url, kind = "desktop"] = process.argv.slice(2), t0 = Date.now(), bad = [], hosts = new Set();
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const page = await (await browser.newContext(kind === "phone" ? { viewport: { width: 402, height: 687 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } })).newPage();
page.on("pageerror", (e) => bad.push("error: " + String(e).slice(0, 200))); page.on("console", (m) => m.type() === "error" && bad.push("console: " + m.text().slice(0, 200))); page.on("request", (r) => { const u = new URL(r.url()); if (u.host) hosts.add(u.host); });
const say = (s) => console.log(kind, ((Date.now() - t0) / 1000).toFixed(0) + " s", s);
let ok = false;
try {
  await page.goto(url);
  const labels = ["Look at this launch", "Join the list", "Go on with a new connection", "Pay one ticket", "Collect my share"], button = (name) => page.locator("#buttons button:not(:disabled)").getByText(name, { exact: true });
  for (let i = 0, stops = 0; i < labels.length;) {
    const pressed = await Promise.race([...labels.slice(Math.max(0, i - 1)), "Start again"].map((name) => button(name).waitFor({ timeout: 900_000 }).then(() => name)));
    if (pressed === "Start again" && ++stops > 3) throw Error("the page stopped");
    if (pressed === "Start again") say(await page.locator("#say").innerText());
    await button(pressed).click(); say(pressed); // after "Start again" the page begins with a look at the launch
    i = pressed === "Start again" ? 1 : labels.indexOf(pressed) + 1;
  }
  await page.waitForFunction(() => document.getElementById("say").innerText.includes("in your paying wallet"), null, { timeout: 120_000 });
  ok = true;
} catch (e) { bad.push(String(e).slice(0, 300)); }
say(ok ? "done" : "FAILED");
console.log(JSON.stringify({ kind, ok, said: await page.locator("#say").innerText(), everybody: await page.locator("#public").innerText(), links: await page.locator("#public a").evaluateAll((a) => a.map((x) => x.href)), exit: await page.evaluate(() => JSON.parse(localStorage.getItem("headcount-seat"))?.me?.exit), hosts: [...hosts], bad }, null, 1));
await page.screenshot({ path: `${process.env.SHOTS ?? "/tmp"}/seat-visit-${kind}.png`, fullPage: true });
await browser.close(); process.exit(ok ? 0 : 1);
