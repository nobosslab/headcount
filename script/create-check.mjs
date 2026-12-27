// Legacy injected-wallet regression suite for create.ts and the shared form, plus the hosted seat path.
// The production creator uses the offline entry. Exercise it with buyer-page.sh.
//   node script/create-check.mjs [PORT] [WORD]     WORD runs only the parts whose name holds it. Nothing is sent out.
// Only Nym's library is replaced (script/fake-mix.ts), because the mixnet cannot reach a copy on your own computer. CHROMIUM and SHOTS as in visit.mjs.
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { http, parseEther, toHex } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { ask, injectWallet } from "./wallet.mjs";
import { creator, check, LIMITS } from "../site/create.ts";
import { flap, mineSalt } from "../site/flap.ts";
import { frozenList, playedPerson } from "../site/live.ts";
const pw = await import("playwright");

const [port = "8791", word = ""] = process.argv.slice(2), rpc = `http://127.0.0.1:${Number(port) + 1}`, base = `http://127.0.0.1:${port}/create.html`;
const shots = process.env.SHOTS ?? "/tmp/create-shots"; mkdirSync(shots, { recursive: true });
const place = JSON.parse(readFileSync(new URL("../site/place.json", import.meta.url), "utf8"));
const root = new URL("../", import.meta.url).pathname, anvil = join(root, "node_modules/@foundry-rs", readdirSync(join(root, "node_modules/@foundry-rs")).find((d) => d.startsWith("anvil-")), "bin/anvil");
// The pages as they are, with the library replaced and the copy's address allowed for it.
const dir = mkdtempSync(join(tmpdir(), "headcount-")), work = join(root, `site/.check-${process.pid}`); mkdirSync(work);
try {
  for (const f of readdirSync(join(root, "site")).filter((f) => /\.(ts|json)$/.test(f))) cpSync(join(root, "site", f), join(work, f));
  cpSync(join(work, "creator-fixture.ts"), join(work, "creator-entry.ts"));
  writeFileSync(join(work, "fake-mix.ts"), readFileSync(join(root, "script/fake-mix.ts"), "utf8").replace("RPC_OF_THE_COPY", rpc));
  const net = readFileSync(join(work, "net.ts"), "utf8").replace('import("@nymproject/mix-fetch")', 'import("./fake-mix.ts")');
  if (!net.includes("fake-mix")) throw Error("the library was not replaced");
  writeFileSync(join(work, "net.ts"), net);
  execFileSync("bun", ["build", ...["create-page", "create-worker", "seat-page"].map((f) => join(work, `${f}.ts`)), "--target", "browser", "--minify", "--splitting", "--outdir", dir], { stdio: "ignore" });
} finally { rmSync(work, { recursive: true }); }
for (const f of ["create.html", "seat.html", "flap.html", "style.css", "place.json"]) cpSync(join(root, "site", f), join(dir, f));
writeFileSync(join(dir, "seat.html"), readFileSync(join(dir, "seat.html"), "utf8").replace("connect-src 'self'", `connect-src 'self' ${rpc}`));
symlinkSync(join(root, "site/snark"), join(dir, "snark"));
const chain = spawn(anvil, ["--fork-url", process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com", "--port", String(Number(port) + 1), "--hardfork", "cancun", "--silent"], { stdio: "ignore" });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png" };
const server = createServer((q, r) => { try { const p = join(dir, new URL(q.url, "http://x").pathname); r.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }).end(readFileSync(p)); } catch { r.writeHead(404).end(); } }).listen(Number(port), "127.0.0.1");
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { if (await ask(rpc, "eth_chainId").catch(() => 0)) break; await nap(300); }
// WEBKIT=PATH plays it in the engine of Safari and of the browsers inside iPhone wallets.
const path = process.env.WEBKIT ?? process.env.CHROMIUM, browser = await pw[process.env.WEBKIT ? "webkit" : "chromium"].launch({ headless: true, ...(path ? { executablePath: path } : {}) });
let failed = 0, count = 0;
const must = (ok, what, more = "") => { count++; if (!ok) failed++; console.log(`${ok ? "ok " : "NOT"} ${what}${ok ? "" : ` ${more}`}`); };
const later = async (seconds) => { await ask(rpc, "evm_increaseTime", [seconds]); await ask(rpc, "evm_mine"); };
const PHONE = { viewport: { width: 402, height: 687 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, DESK = { viewport: { width: 1280, height: 800 } };

/** A clean browser with a new wallet that holds a little test BNB. */
async function visit(options = {}, view = DESK, bnb = "0.02") {
  const context = await browser.newContext(view), key = generatePrivateKey(), wallet = options.none ? null : await injectWallet(context, { key, rpc, ...options });
  if (wallet) await ask(rpc, "anvil_setBalance", [wallet.account.address, toHex(parseEther(bnb))]);
  const page = await context.newPage(), bad = [], hosts = new Set();
  page.on("pageerror", (e) => bad.push(String(e))); page.on("console", (m) => m.type() === "error" && bad.push(m.text())); page.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http")) hosts.add(u.host); });
  const v = {
    page, wallet, bad, hosts, context,
    button: (name) => page.getByRole("button", { name, exact: true }),
    press: async (name) => { await v.button(name).click({ timeout: 60_000 }); },
    said: () => page.locator("#say").innerText(),
    until: async (text, ms = 60_000) => { try { await page.waitForFunction((t) => document.getElementById("say").innerText.includes(t), text, { timeout: ms }); return true; } catch { console.log(`    waited for "${text}", the page says: ${await v.said()}`); return false; } },
    fill: async (f) => { for (const [k, x] of Object.entries(f)) await (["quote", "join", "back"].includes(k) ? page.selectOption(`#${k}`, x) : page.fill(`#${k}`, x)); },
    /** What the page says and its first button are on the screen without scrolling. */
    sees: async (name) => { await nap(300); const at = await page.evaluate(() => ["#say", "#buttons button"].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; })); must(at.every(([a, b]) => a >= 0 && b <= view.viewport.height), `${name}: the text and its button are on the screen`, JSON.stringify(at)); },
    /** Nothing wider than the screen, no button out of reach or under something, no text cut. */
    looks: async (name) => {
      await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
      const wrong = await page.evaluate(() => {
        const out = [], wide = document.documentElement.scrollWidth - innerWidth;
        if (wide > 0) out.push(`${wide} px too wide`);
        for (const e of document.querySelectorAll("main *")) {
          if (!e.checkVisibility() || e.id === "data" || e.closest("svg")) continue;
          const r = e.getBoundingClientRect();
          if (r.right > innerWidth + 1 || r.left < -1) out.push(`${e.tagName}#${e.id} leaves the screen`);
          if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== "inline") out.push(`${e.tagName}#${e.id} text cut: ${e.textContent.slice(0, 40)}`);
        }
        for (const b of document.querySelectorAll("button,input,select,summary")) {
          if (!b.checkVisibility() || b.disabled) continue;
          b.scrollIntoView({ block: "center" });
          const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (!(top === b || b.contains(top))) out.push(`cannot press ${b.textContent || b.id}`);
          if (b.tagName !== "SUMMARY" && r.height < 40) out.push(`${b.textContent || b.id} is only ${r.height} px high`);
        }
        scrollTo(0, 0);
        return out;
      });
      must(!wrong.length, `${name}: nothing cut, every control in reach`, wrong.join("; "));
    },
    close: async (mixnet = false) => {
      must(!bad.length, "no errors in the console", bad.join(" | ").slice(0, 400));
      must([...hosts].every((h) => h === `127.0.0.1:${port}` || (mixnet && h === new URL(rpc).host)), mixnet ? "everything went through the stand-in for the mixnet" : "the page itself contacted nobody but its own server", [...hosts].join());
      await context.close();
    },
  };
  return v;
}
const GOOD = { name: "Garden Club", symbol: "GARDEN" }, READY = "This is everything";
async function connected(v) { await v.page.goto(base); await v.press("Connect Test Wallet"); must(await v.until("Connected as"), "connects and shows the form"); }
const game = flap(place, http(rpc), 100);
/** Somebody else on the list pays a ticket in test dollars, from a new wallet. */
async function other(launcher, i, last) {
  const from = game.wallet(), root = await game.read(launcher, [{ type: "function", name: "root", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }], "root");
  await ask(rpc, "anvil_setBalance", [from.address, toHex(parseEther("0.01"))]);
  await game.dollars(from, launcher, parseEther("550")); await nap(300);
  return game.back({ launcher, group: frozenList(await game.list(), root) }, playedPerson(i), from, last ? "last" : "ticket");
}

const parts = {
  async "no wallet"() {
    for (const [view, name] of [[DESK, "desk"], [PHONE, "phone"]]) {
      const v = await visit({ none: true }, view);
      await v.page.goto(base);
      must(await v.until("There is no wallet in this browser"), "says that there is no wallet, and what one needs");
      must(await v.page.getByRole("heading", { name: "What happens" }).isVisible(), "explains itself all the same");
      await v.looks(`none-${name}`);
      await v.close();
    }
  },
  async "wrong network"() {
    const v = await visit({ chain: 56, networks: [56] }, PHONE);
    await v.page.goto(base); await v.press("Connect Test Wallet");
    must(await v.until("BNB Chain's main network"), "names the wrong network");
    must(!(await v.page.locator("#form").isVisible()), "offers no form there");
    await v.looks("network-phone");
    v.wallet.refuse.push("wallet_switchEthereumChain");
    await v.press("Change to the test network");
    must(await v.until("You said no in the wallet"), "a no is said and changes nothing"); must(v.wallet.chain === 56, "still on the old network");
    await v.press("Change to the test network");
    must(await v.until("Connected as"), "adds the network, changes to it and goes on"); must(v.wallet.chain === 97 && v.wallet.asked.includes("wallet_addEthereumChain"), "the unknown network was added");
    // The wallet leaves the network later on.
    await v.fill(GOOD); v.wallet.chain = 56;
    await v.page.evaluate(() => window.__heard("chainChanged", "0x38"));
    must(await v.until("BNB Chain's main network"), "notices a change of the network later");
    await v.press("Change to the test network"); await v.until("Connected as");
    must(await v.page.inputValue("#name") === GOOD.name, "and keeps what was written");
    must(v.wallet.sent.length === 0, "nothing was sent"); await v.close();
  },
  async "refused inputs"() {
    const v = await visit(); await connected(v);
    const facts = await creator({ request: ({ method, params }) => ask(rpc, method, params) }, v.wallet.account.address, place).facts();
    const cases = [
      [{ name: "" }, "name", "needs a name"], [{ name: "x".repeat(65) }, "name", "65 bytes"], [{ name: "🌱".repeat(17) }, "name", "68 bytes"], [{ symbol: "" }, "symbol", "needs a symbol"], [{ symbol: "🌱🌱🌱🌱🌱" }, "symbol", "20 bytes"],
      [{ people: "2" }, "people", "At least 3"], [{ people: "4.5" }, "people", "whole number"], [{ people: "-5" }, "people", "whole number"], [{ people: String(facts.list / 2n + 1n) }, "people", `enough for ${facts.list / 2n}`], [{ people: "129", join: "86400" }, "people", "At most 128"],
      [{ ticket: "0" }, "ticket", "above zero"], [{ ticket: "1,000" }, "ticket", "no commas"], [{ ticket: "329" }, "ticket", "at least 330 test dollars"], [{ ticket: "0.5", quote: "bnb" }, "ticket", "at least 0.55 test BNB"], [{ ticket: "9".repeat(15), people: "9" }, "ticket", "trading pool can hold"], [{ meta: "m".repeat(257) }, "meta", "257 bytes"],
    ];
    for (const [bad, field, words] of cases) {
      if (bad.meta) await v.page.evaluate(() => { document.getElementById("more").open = true; });
      await v.fill({ ...GOOD, people: "5", ticket: "400", quote: "usd", join: "0", ...bad });
      await v.press("Check my launch"); await v.until("Not yet.");
      const said = await v.page.locator(`#${field}-note`).innerText();
      must(said.includes(words) && await v.page.getAttribute(`#${field}`, "aria-invalid") === "true", `${JSON.stringify(bad).slice(0, 50)} is refused: ${said.slice(0, 90)}`, `the note says: ${said}`);
      must(await v.page.evaluate(() => document.activeElement.id) === field, "and the cursor stands in that field");
      if (bad.name === "") await v.looks("refused-desk");
    }
    must(v.wallet.sent.length === 0 && !v.wallet.asked.includes("personal_sign"), "the wallet was never asked");
    // The page's limits are the contract's: the edge passes there too, one step further does not.
    const app = creator({ request: ({ method, params }) => ask(rpc, method, params) }, v.wallet.account.address, place, undefined, 100), salt = await mineSalt();
    const at = async (form, change = {}) => { const { problems, config } = check({ ...GOOD, people: "5", ticket: "400", quote: "usd", join: "0", back: "3600", meta: "", ...form }, facts); const said = Object.keys(problems).length ? "page" : ""; return [said, await app.rehearse({ ...config, salt, ...change }, facts.fee).then(() => "", (e) => e.walk((x) => x.data?.errorName)?.data.errorName ?? "?")]; };
    const edges = { "name of 64": [{ name: "x".repeat(LIMITS.name) }, {}, { name: "x".repeat(65) }], "symbol of 16": [{ symbol: "x".repeat(LIMITS.symbol) }, {}, { symbol: "x".repeat(17) }], "details of 256": [{ meta: "x".repeat(LIMITS.meta) }, {}, { meta: "x".repeat(257) }], "3 people": [{ people: "3", ticket: "550" }, {}, { people: 2n, ticket: parseEther("900") }],
      "30 days to join": [{ join: "2592000" }, {}, { joinSeconds: 2592001n }], "30 days to pay": [{ back: "2592000" }, {}, { backSeconds: 2592001n }], "5 tickets of 330": [{ ticket: "330" }, {}, { ticket: parseEther("330") - 1n }], "5 tickets of 0.55 BNB": [{ ticket: "0.55", quote: "bnb" }, {}, { ticket: parseEther("0.55") - 1n }] };
    for (const [what, [form, , beyond]] of Object.entries(edges)) { const [a, b] = await at(form), [, c] = await at(form, beyond); must(!a && !b && c, `${what}: page and contract accept it, one step further the contract says ${c}`, JSON.stringify([a, b, c])); }
    await v.close();
  },
  async "a no in the wallet, then all the way"() {
    const v = await visit({}, PHONE), { page, wallet } = v;
    await page.goto(base);
    must(await v.until("Connect the wallet"), "asks to connect"); await v.looks("start-phone");
    wallet.refuse.push("eth_requestAccounts"); await v.press("Connect Test Wallet"); must(await v.until("You said no in the wallet"), "a no to the connection is said");
    await v.press("Connect Test Wallet"); await v.until("Connected as");
    await v.fill({ ...GOOD, people: "3", ticket: "550" }); await v.looks("form-phone");
    await v.press("Check my launch"); must(await v.until("you need a place on it"), "asks for the creator's own place first, because the list can freeze at once"); await v.sees("place"); await v.looks("place-phone");
    wallet.refuse.push("personal_sign"); await v.press("Get my place on the list"); must(await v.until("You said no in the wallet"), "a no to the signature is said"); must(wallet.sent.length === 0, "nothing was sent");
    wallet.refuse.push("eth_sendTransaction"); await v.press("Get my place on the list"); must(await v.until("You said no in the wallet"), "a no to the first transaction is said");
    const clock = setInterval(() => later(3).catch(() => {}), 500);
    await v.press("Get my place on the list"); must(await v.until(READY, 90_000), "joins the list, finds the addresses and shows what will be sent"); clearInterval(clock);
    must(wallet.sent.length === 3, "with three transactions", String(wallet.sent.length));
    const facts = await page.locator("#facts").innerText(); must(/0x[0-9a-f]{36}7777/i.test(facts) && facts.includes("0.005 test BNB"), "shows the token's address and the cost"); await v.looks("review-phone");
    wallet.refuse.push("eth_sendTransaction"); await v.press("Open the launch"); must(await v.until("nothing was sent"), "a no to the launch is said, and it stays ready"); must(wallet.sent.length === 3, "nothing was sent");
    await v.press("Change something"); await v.until("Connected as"); must(await page.inputValue("#people") === "3", "going back keeps the entries");
    await v.press("Check my launch"); await v.until(READY); await v.press("Open the launch"); must(await v.until("freeze the list. It has"), "opens the launch"); await v.sees("opened");
    const launcher = page.url().split("#")[1], asBefore = facts.match(/0x[0-9a-fA-F]{40}(?!.*7777)/g); must(asBefore.some((a) => a.toLowerCase() === launcher.toLowerCase()), "at the address shown before"); await v.looks("opened-phone");
    must((await page.locator("#facts").innerHTML()).includes(`https://testnet.flap.sh/launcher/${launcher}?chain=bnb-testnet`), "links to Flap's own page of it");
    await v.press("Freeze the list"); must(await v.until("Now pay the first ticket"), "freezes the list");
    await page.reload(); must(await v.until("Now pay the first ticket"), "a reload finds the same step");
    wallet.refuse.push("eth_sendTransaction"); await v.press("Pay the first ticket"); must(await v.until("Stopped."), "a no to the ticket is said");
    await v.press("Pay the first ticket"); must(await v.until("1 of 3 people have paid"), "pays the first ticket with a proof made in the browser"); await v.sees("paid"); await v.looks("paid-phone");
    await other(launcher, 0); must(await v.until("2 of 3 people have paid"), "the page counts the next person by itself");
    const end = await other(launcher, 1, true); must(await v.until("It has started"), "and sees the start"); must((await page.locator("#facts").innerText()).toLowerCase().includes(end.token.toLowerCase()) && end.token.toLowerCase().endsWith("7777") && facts.toLowerCase().includes(end.token.toLowerCase()), "the token stands at the address shown before anything was sent");
    await v.press("Collect my share"); must(await v.until("Your share is in your wallet"), "the creator collects the share"); await v.looks("started-phone");
    must(!(await v.button("Look again").isVisible()), "and there is nothing left to do"); await v.close();
  },
  async "too few people, and a stranger"() {
    const v = await visit({ old: true });
    await v.page.goto(base); await v.press("Connect your wallet"); must(await v.until("Connected as"), "finds a wallet at window.ethereum too");
    await v.fill({ name: `<img src=x onerror=alert(1)>`, symbol: `"&<b>`, people: "5", join: "3600", back: "3600" }); await v.looks("form-desk");
    await v.press("Check my launch"); await v.until("need a place on it"); await v.press("Later"); await v.until(READY); await v.looks("review-desk"); await v.press("Open the launch");
    must(await v.until("need a place on it"), "the place can wait while the list stays open"); must(!(await v.page.locator("#facts img").count()), "a name with HTML in it stays text");
    const clock = setInterval(() => later(3).catch(() => {}), 500); await v.press("Get my place on the list"); must(await v.until("they have to join before the list is frozen"), "waits for the end of the joining time"); clearInterval(clock);
    must(!(await v.button("Freeze the list").isVisible()), "with no button to freeze before"); await later(3600); must(await v.until("freeze the list. It has"), "then offers it");
    await v.press("Freeze the list"); await v.until("Now pay"); await v.press("Pay the first ticket"); must(await v.until("1 of 5 people"), "the first ticket is paid"); await v.looks("paid-desk");
    const url = v.page.url(), w = await visit(); await w.page.goto(url); await w.press("Connect Test Wallet"); must(await w.until("You are not the creator"), "a stranger sees the launch and no button that is not theirs"); await w.close();
    await later(3601); await v.press("Look again"); must(await v.until("The time is over"), "says that the time is over");
    await v.press("Take my ticket back"); must(await v.until("nothing of yours is in it any more"), "the ticket comes back"); await v.looks("over-desk"); await v.close();
  },
  async "a reload in the middle"() {
    const v = await visit({}, PHONE), { page, wallet } = v; await connected(v); await v.fill({ ...GOOD, people: "5", join: "86400" });
    await page.reload(); await v.until("Connected as"); must(await page.inputValue("#symbol") === "GARDEN" && await page.inputValue("#join") === "86400", "the entries survive, and the wallet is still connected");
    await v.press("Check my launch"); await v.until("need a place on it"); await v.press("Later"); await v.until(READY);
    // The page is gone while the wallet still asks, and nobody answers.
    wallet.delay = 4000; wallet.refuse.push("eth_sendTransaction"); await v.press("Open the launch"); await nap(500); await page.reload();
    must(await v.until("is not on the chain"), "says after the reload that the launch does not stand"); await v.looks("lost-phone");
    // The person agrees after the reload: the page that asked is gone, the transaction arrives all the same.
    wallet.delay = 0; await v.press("Back to my entries"); await v.until("Connected as"); await v.press("Check my launch"); await v.until("need a place on it"); await v.press("Later"); await v.until(READY);
    wallet.delay = 2500; await v.press("Open the launch"); await nap(300); await page.reload(); must(await v.until("need a place on it", 30_000), "an answer after the reload is found by itself"); must(wallet.sent.length === 1, "and was sent once");
    // Sent, but not in a block yet.
    wallet.delay = 0; await v.press("Open another launch"); await v.until("Opened here before"); must(true, "remembers the launch opened before"); await v.fill({ name: "Second Club", symbol: "TWO", join: "86400" });
    await v.press("Check my launch"); await v.until("need a place on it"); await v.press("Later"); await v.until(READY); await ask(rpc, "evm_setAutomine", [false]); await v.press("Open the launch"); await v.until("Sent."); await page.reload();
    must(await v.until("Looking whether your launch"), "waits for a transaction that is on its way"); await ask(rpc, "evm_setAutomine", [true]); await ask(rpc, "evm_mine"); must(await v.until("need a place on it"), "and finds the launch"); must(wallet.sent.length === 2, "without sending it again");
    await v.close();
  },
  async "a creator and two buyers, each in a browser of their own"() {
    const c = await visit(); await connected(c); await c.fill({ ...GOOD, people: "3", ticket: "550", join: "3600", back: "86400" }); await c.press("Check my launch"); await c.until("need a place on it"); await c.press("Later"); await c.until(READY); await c.press("Open the launch"); await c.until("need a place on it");
    const link = await c.page.locator("#facts a[href*='seat.html']").getAttribute("href"), launcher = link.split("#")[1]; must(link === `http://127.0.0.1:${port}/seat.html#${launcher}`, "the creator's page shows the link for the others");
    const buyers = [await visit({ none: true }, PHONE), await visit({ none: true })];
    // The first one meets the same exit when joining as when looking, and has to take another one.
    await buyers[0].page.addInitScript(() => { if (!localStorage.getItem("fake-exits-set")) { localStorage.setItem("fake-exits-set", "1"); localStorage.setItem("fake-exits", "10.0.0.1,10.0.0.1,10.0.0.2,10.0.0.2,10.0.0.3"); } });
    for (const [i, b] of buyers.entries()) {
      await b.page.goto(link); if (!i) await b.looks("seat-start-phone"); await b.press("Look at this launch"); must(await b.until("First join the list"), "a buyer sees the launch and what comes first"); if (!i) await b.looks("seat-look-phone");
      await b.press("Join the list"); await b.press("Go on with a new connection"); must(await b.until("Its creator has not frozen it yet"), "joins the list, loads again and waits for the freeze");
    }
    must((await buyers[0].page.evaluate(() => JSON.parse(localStorage.getItem("headcount-seat")).me.exit)) === "10.0.0.2", "joining took another exit than looking"); must((await buyers[0].page.evaluate(() => localStorage.getItem("fake-exits"))) === "", "and looking again another one than joining");
    const clock = setInterval(() => later(3).catch(() => {}), 500); await c.press("Get my place on the list"); await c.until("they have to join before the list is frozen"); clearInterval(clock); await later(3600); await c.until("freeze the list. It has"); await c.press("Freeze the list"); await c.until("Now pay the first");
    must(await buyers[0].until("The creator pays first"), "the buyer's page sees the freeze by itself"); await c.press("Pay the first ticket"); await c.until("1 of 3 people");
    for (const [i, b] of buyers.entries()) { must(await b.until("Your turn"), "and the creator's ticket"); if (!i) await b.looks("seat-turn-phone"); }
    // The first buyer reloads in the middle of paying.
    await buyers[0].press("Pay one ticket"); await buyers[0].until("Your browser makes the proof"); await buyers[0].page.reload(); await buyers[0].press("Look at this launch"); await buyers[0].page.waitForFunction(() => /Your turn|Your ticket is paid/.test(document.getElementById("say").innerText));
    if (await buyers[0].button("Pay one ticket").isVisible()) await buyers[0].press("Pay one ticket"); must(await buyers[0].until("Your ticket is paid. 2 of 3"), "a reload in the middle of paying loses nothing"); await buyers[0].looks("seat-paid-phone");
    must((await buyers[0].page.locator("#public").innerText()).includes("One test wallet of ours paid the fees of both wallets"), "the page says that one wallet paid for both");
    await buyers[0].page.reload(); await buyers[0].press("Look at this launch"); must(await buyers[0].until("Your ticket is paid"), "the browser knows its ticket later on"); must(!(await buyers[0].button("Pay one ticket").isVisible()), "and offers no second one");
    const late = await visit({ none: true }); await late.page.goto(link); await late.press("Look at this launch"); must(await late.until("you are not on it"), "somebody who comes after the freeze is told so before joining"); await late.close(true);
    await buyers[1].press("Pay one ticket"); must(await buyers[1].until("It has started"), "the last ticket starts the token"); const tapped = await buyers[1].page.locator("#public li", { hasText: "paid the fees of both wallets" }).locator("a").evaluateAll((a) => a.map((x) => x.href.split("/tx/")[1])), payments = await Promise.all(tapped.map((h) => ask(rpc, "eth_getTransactionByHash", [h]))), wallets = await buyers[1].page.evaluate(() => { const k = JSON.parse(localStorage.getItem("headcount-seat")); return [k.me.verified.toLowerCase()]; });
    must(payments.length === 2 && payments[0].from === payments[1].from && payments[0].to === wallets[0] && payments[1].to !== wallets[0], "and links both payments, which the chain confirms", JSON.stringify(tapped));
    for (const b of buyers) { await b.press("Collect my share"); must(await b.until("Your share is in your paying wallet"), "a buyer collects the share"); }
    await buyers[0].looks("seat-end-phone"); await buyers[1].looks("seat-end-desk"); must(await c.until("It has started"), "and the creator sees it"); await c.press("Collect my share"); must(await c.until("Your share is in your wallet"), "and collects too");
    for (const b of buyers) await b.close(true); await c.close();
  },
  async "a buyer's ticket comes back"() {
    const c = await visit(); await connected(c); await c.fill({ ...GOOD, people: "4", ticket: "413", join: "3600", back: "3600" }); await c.press("Check my launch"); await c.until("need a place on it"); await c.press("Later"); await c.until(READY); await c.press("Open the launch"); await c.until("need a place on it");
    const link = await c.page.locator("#facts a[href*='seat.html']").getAttribute("href"), b = await visit({ none: true }, PHONE); await b.page.goto(link); await b.press("Look at this launch"); await b.press("Join the list"); await b.press("Go on with a new connection"); await b.until("has not frozen it yet");
    const clock = setInterval(() => later(3).catch(() => {}), 500); await c.press("Get my place on the list"); await c.until("they have to join before the list is frozen"); clearInterval(clock); await later(3600); await c.until("freeze the list. It has"); await c.press("Freeze the list"); await c.until("Now pay the first"); await c.press("Pay the first ticket"); await c.until("1 of 4 people");
    await b.until("Your turn"); await b.press("Pay one ticket"); must(await b.until("Your ticket is paid. 2 of 4"), "a buyer pays"); await later(3601); must(await b.until("You get your ticket back"), "the time runs out"); await b.press("Take my ticket back"); must(await b.until("Your ticket is back in your paying wallet"), "and the ticket comes back"); await b.looks("seat-back-phone");
    await b.page.goto(`http://127.0.0.1:${port}/seat.html#0x000042108465206185A077Edc3F3fd2b49060000`); await b.press("Look at this launch"); must(await b.until("There is no launch of ours"), "a link to some other contract gets no button"); must((await b.page.locator("#buttons button").count()) === 0, "none at all"); await b.page.goto("about:blank"); await b.page.goto(`http://127.0.0.1:${port}/seat.html`); must(await b.until("needs the link of a launch"), "without a link the page says what it needs"); await b.close(true); await c.close();
  },
  async "a wallet that signs differently each time"() {
    const v = await visit({ unsteady: true }); await connected(v); await v.fill(GOOD); await v.press("Check my launch"); await v.until("need a place on it"); await v.press("Get my place on the list");
    must(await v.until("does not sign the same way every time"), "is told that it would lose its secret"); must(v.wallet.asked.filter((m) => m === "personal_sign").length === 2, "after two signatures"); must(v.wallet.sent.length === 0, "and before anything is paid"); await v.close();
  },
  async "a buyer with two tabs"() {
    const c = await visit(); await connected(c); await c.fill({ ...GOOD, people: "3", ticket: "550", join: "3600", back: "3600" }); await c.press("Check my launch"); await c.until("need a place on it"); await c.press("Later"); await c.until(READY); await c.press("Open the launch"); await c.until("need a place on it");
    const link = await c.page.locator("#facts a[href*='seat.html']").getAttribute("href"), launcher = link.split("#")[1], b = await visit({ none: true }); await b.page.goto(link); await b.press("Look at this launch"); await b.press("Join the list"); await b.press("Go on with a new connection"); await b.until("has not frozen it yet");
    const clock = setInterval(() => later(3).catch(() => {}), 500); await c.press("Get my place on the list"); await c.until("they have to join before the list is frozen"); clearInterval(clock); await later(3600); await c.until("freeze the list. It has"); await c.press("Freeze the list"); await c.until("Now pay the first"); await c.press("Pay the first ticket"); await c.until("1 of 3 people");
    // The second tab has the link in small letters. Both offer the ticket before one of them pays.
    const two = await b.context.newPage(), press = (name) => two.getByRole("button", { name, exact: true }).click({ timeout: 60_000 }), kept = () => b.page.evaluate(() => JSON.parse(localStorage.getItem("headcount-seat")).paid);
    await two.goto(link.replace(launcher, launcher.toLowerCase())); await press("Look at this launch"); await two.getByRole("button", { name: "Pay one ticket" }).waitFor({ timeout: 60_000 }); await b.until("Your turn");
    await b.press("Pay one ticket"); must(await b.until("Your ticket is paid. 2 of 3"), "one tab pays"); const before = await kept();
    await press("Pay one ticket"); await press("Look at this launch"); must(await two.waitForFunction(() => document.getElementById("say").innerText.includes("Your ticket is paid"), null, { timeout: 60_000 }).then(() => true, () => false), "the other one finds that ticket and pays no second");
    must(Object.keys(before).length === 1 && JSON.stringify(await kept()) === JSON.stringify(before), "and the key of the ticket is still there", JSON.stringify(Object.keys(await kept())));
    must(/You joined from .* and buy from/.test(await b.page.locator("#secret").innerText()), "the buyer reads both ways out"); await b.close(true); await c.close();
  },
  async "wrong link, empty wallet, other account"() {
    const v = await visit({}, PHONE, "0.001"), { page } = v; await page.goto(`${base}#0x000042108465206185A077Edc3F3fd2b49060000`); await v.press("Connect Test Wallet");
    must(await v.until("There is no launch of ours at the address"), "a link to some other contract gets no button"); await v.press("Open a launch of my own"); await v.until("Connected as");
    await v.fill({ ...GOOD, join: "86400" }); await v.press("Check my launch"); await v.until("need a place on it"); await v.press("Later"); must(await v.until("This wallet holds 0.0010 test BNB"), "says when the test BNB does not reach"); await v.looks("poor-phone");
    v.wallet.account = (await import("viem/accounts")).privateKeyToAccount(generatePrivateKey()); await page.evaluate((a) => window.__heard("accountsChanged", [a]), v.wallet.account.address);
    must(await v.until(v.wallet.account.address.slice(0, 6)), "takes the new account when the wallet changes it"); must(v.wallet.sent.length === 0, "nothing was sent"); await v.close();
  },
  async "tickets in BNB, and a tab that stays awake"() {
    const v = await visit({}, DESK, "3"), workers = []; v.page.on("worker", (w) => workers.push(w.url())); await connected(v); await v.fill({ ...GOOD, people: "3", quote: "bnb", ticket: "0.92" });
    const clock = setInterval(() => later(3).catch(() => {}), 500); await v.press("Check my launch"); await v.until("need a place on it");
    await v.page.evaluate(() => { let last = performance.now(); window.__gap = 0; const f = () => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - last); last = n; window.__frame = requestAnimationFrame(f); }; f(); });
    await v.press("Get my place on the list"); await v.until("Searching an address", 90_000); await v.page.evaluate(() => { window.__gap = 0; }); await v.until(READY, 90_000); clearInterval(clock);
    const gap = await v.page.evaluate(() => window.__gap); must(gap < 250, `during the search the tab never stood still for longer than ${Math.round(gap)} ms`); must(workers.some((u) => u.endsWith("/create-worker.js")), "a worker does it");
    await v.press("Open the launch"); await v.until("freeze the list. It has"); await v.press("Freeze the list"); await v.until("Now pay"); await v.press("Pay the first ticket"); must(await v.until("1 of 3 people"), "a ticket in test BNB is paid"); must(v.wallet.sent.at(-1).value === parseEther("0.92"), "with exactly one ticket"); await v.close();
  },
};
try { for (const [name, play] of Object.entries(parts)) if (name.includes(word)) { console.log(`\n${name}`); try { await play(); } catch (e) { must(false, name, String(e).slice(0, 600)); } } }
finally { await browser.close(); server.close(); chain.kill(); rmSync(dir, { recursive: true }); }
console.log(`\n${count - failed} of ${count} hold`);
process.exit(failed ? 1 : 0);
