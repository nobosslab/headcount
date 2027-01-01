// Opens every built page (dist/ or $OUT) on a phone and a desktop, light and dark, and checks what it says and whether it fits:
//   script/site.sh && node script/text-check.mjs [PORT]     CHROMIUM and SHOTS as in visit.mjs. Nothing is pressed or sent.
//   FONT='"Liberation Sans"'   on Linux, whose own letters are wider than those of any phone
import { createServer } from "node:http";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
const { chromium } = await import("playwright");
const root = new URL("../", import.meta.url).pathname, dir = join(root, process.env.OUT ?? "dist"), port = Number(process.argv[2] ?? 8795), shots = process.env.SHOTS ?? "/tmp/text-shots";
mkdirSync(shots, { recursive: true });
let failed = 0, count = 0;
const must = (ok, what, more = "") => { count++; if (!ok) failed++; console.log(`${ok ? "ok " : "NOT"} ${what}${ok ? "" : ` ${more}`}`); };

// Claims that are not true of the demo: its tap shows which four came together, and one visitor with played people is not five people.
// And two that were too large.
const FALSE = /chain (itself )?does not (say|show)|unnamed|only that person knows|nobody can (say|name)|we hold no key to either|six small tokens|on Flap's own site<\/a>|See (it|this launch) on Flap|\b(five|four) people (paid|bought)\b|(launched|sold out) by (five|four) people|five seats, five people|this quick demo gives you away/i;
const docs = existsSync(join(root, "public")) ? ["public/README.md", "public/docs"] : ["README.md", "docs"];
const files = ["script/card.mjs", ...docs.flatMap((d) => (d.endsWith(".md") ? [d] : readdirSync(join(root, d)).map((f) => join(d, f)))), ...readdirSync(join(root, "site")).filter((f) => /\.(html|ts)$/.test(f)).map((f) => `site/${f}`)];
for (const f of files) { const hit = readFileSync(join(root, f), "utf8").split("\n").findIndex((l) => FALSE.test(l)); must(hit < 0, `${f} claims nothing the demo breaks`, `line ${hit + 1}`); }

const NEEDS = {
  "index.html": ["The fifth ticket launched our token on Flap", "BNB Chain testnet only", "We bought all five tickets", "Flap pool · 2,000 test dollars", "One person can use all five wallets", "Can you prove you’re on the allowlist without revealing your address?", "one ticket per card", "Anyone can mint extra test cards", "Accounts can still be sold or rented", "The creator buys publicly", "HackQuest’s provisional weights", "OpenFour has not reviewed them", "Join with A, pay from B", "Practice and the optional live receipt check connect directly", "zero-knowledge proof", "You and three simulated buyers join and pay together", "One wallet covers all four sets of fees", "An observer can narrow your payment to one of four", "We control our test copy of OpenFour", "Trading starts with the first purchase", "Sign offline and cover your own fees"],
  "flap.html": ["The page simulates three other buyers", "One test wallet pays all four sets of fees, so an observer can narrow your payment to one of four", "wait a day between", "Flap has not approved the launcher yet, and nobody outside has audited it"],
  "live.html": ["How it sits on OpenFour", "our own copy of OpenFour", "Their owner is the account that deployed them, which is ours", "OpenFour has not approved the preset, and nobody outside has audited it", "The page simulates three other buyers", "One test wallet pays all four sets of fees, so an observer can narrow your payment to one of four", "wait a day between"],
  "buyer.html": ["Never put a key into this page", "Your self-funded transaction will stand out", "Your browser knows both wallets"],
  "seat.html": ["One test wallet of ours pays the fees of both your wallets", "The proof does not say that both are yours".slice(4)],
  "seat-code.html": ["0.00001 tBNB deposit", "outside the Mini App", "Frozen lists keep your entry"],
  "create.html": ["nobody outside has audited it", "0.005 test BNB fee is nonrefundable", "Never put a key into this page", "at least two eligible entries per ticket", "All wallet addresses are public"],
  "routing.html": ["Even with Nym, an observer can narrow your payment to one of four", "They see your IP"],
};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png" };
const server = createServer((q, r) => { try { const p = join(dir, new URL(q.url, "http://x").pathname); r.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }).end(p.endsWith("/style.css") && process.env.FONT ? readFileSync(p, "utf8").replace("system-ui", process.env.FONT) : readFileSync(p)); } catch { r.writeHead(404).end(); } }).listen(port, "127.0.0.1");
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const VIEWS = { phone: { viewport: { width: 402, height: 687 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, desk: { viewport: { width: 1280, height: 800 } } };
try {
  for (const [view, options] of Object.entries(VIEWS)) for (const colorScheme of ["light", "dark"]) {
    const context = await browser.newContext({ ...options, colorScheme }), page = await context.newPage(), bad = [];
    page.on("pageerror", (e) => bad.push(String(e))); page.on("console", (m) => m.type() === "error" && bad.push(m.text()));
    for (const [name, needs] of Object.entries(NEEDS)) {
      await page.goto(`http://127.0.0.1:${port}/${name}`, { waitUntil: "networkidle" });
      const at = `${name}, ${view}, ${colorScheme}`, file = `${shots}/${name.replace(".html", "")}-${view}-${colorScheme}`;
      await page.screenshot({ path: `${file}-top.png` }); await page.screenshot({ path: `${file}.png`, fullPage: true });
      const seen = await page.evaluate(() => {
        const wrong = [], rgb = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number), light = (c) => { const [r, g, b] = rgb(c).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        if (document.documentElement.scrollWidth > innerWidth) wrong.push("wider than the screen");
        for (const e of document.querySelectorAll("main *")) {
          if (!e.checkVisibility() || e.closest("svg")) continue;
          const r = e.getBoundingClientRect(), own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
          if (r.right > innerWidth + 1 || r.left < -1) wrong.push(`${e.tagName} leaves the screen: ${e.textContent.slice(0, 30)}`);
          if (!own || e.disabled) continue;
          let b = e; while (b && /, 0\)$|transparent/.test(getComputedStyle(b).backgroundColor)) b = b.parentElement;
          const [x, y] = [light(getComputedStyle(e).color), light(b ? getComputedStyle(b).backgroundColor : "rgb(255, 255, 255)")].sort((p, q) => q - p);
          if ((x + 0.05) / (y + 0.05) < 4.5) wrong.push(`hard to read, ${((x + 0.05) / (y + 0.05)).toFixed(1)}: ${e.textContent.slice(0, 30)}`);
        }
        return { wrong, text: document.querySelector("main").textContent.replace(/\s+/g, " ") };
      });
      must(!seen.wrong.length, `${at}: fits, and every text can be read`, seen.wrong.slice(0, 5).join("; "));
      const missing = needs.filter((n) => !seen.text.includes(n)); must(!missing.length, `${at}: says what it has to`, missing.join(" | "));
      if (name !== "index.html") continue;
      const first = await page.evaluate(() => {
        const inside = (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.width > 0; }, lead = document.querySelector(".lead");
        const mode = document.querySelector(".mode"), wide = innerWidth > 900, box = (id) => document.getElementById(id).getBoundingClientRect();
        return { lead: inside(document.querySelector("h1")) && inside(document.querySelector(".name")) && /testnet only/.test(document.querySelector(".name").innerText) && inside(lead) && /Token creators/.test(lead.innerText) && /hides which card/.test(lead.innerText) && /zero-knowledge/.test(lead.innerText),
          proof: document.getElementById("receipt-check").open && box("read-node").bottom < box("practice").top && inside(document.getElementById("direct")) && inside(document.getElementById("read-node")) && box("read-node").height >= 44,
          start: document.querySelector('a[href="#practice"]').checkVisibility() && box("start").height >= 44 && (wide ? inside(document.getElementById("start")) : box("practice").top < innerHeight),
          limits: inside(document.querySelector(".limit")) && (!wide || inside(document.querySelector(".honest"))),
          practice: inside(mode) && /Free Flap practice.*Simulated/.test(mode.innerText),
          actions: [...document.querySelectorAll("button,a.button")].filter(inside).map(b => b.id),
          real: [...document.querySelectorAll("#real th a")].filter(a => a.checkVisibility()).map(a => a.getAttribute("href")),
          stools: [...document.querySelectorAll(".seat span")].map((s) => s.innerText) };
      });
      must(first.lead, `${at}: the creator, testnet and privacy claim are on the first screen`);
      must(first.start && first.practice && first.actions[0] === "read-node", `${at}: live receipt check first, then clearly labelled practice`, JSON.stringify(first));
      must(first.limits, `${at}: test card limit visible on both screens, account caveat on desktop`, JSON.stringify(first));
      must(first.proof, `${at}: live check and node disclosure above practice`, JSON.stringify(first));
      must(["flap.html", "live.html"].every(p => first.real.includes(p)), `${at}: both public testnet links remain available`, JSON.stringify(first.real));
      must(first.stools.join() === "wallet 1,wallet 2,wallet 3,wallet 4,wallet 5", `${at}: one person with five wallets before the start`, first.stools.join());
    }
    must(!bad.length, `${view}, ${colorScheme}: no errors in the console`, bad.join(" | ").slice(0, 400));
    await context.close();
  }
} finally { await browser.close(); server.close(); }
console.log(`\n${count - failed} of ${count} hold`);
process.exit(failed ? 1 : 0);
