// Browser + local fork only. Run script/buyer-page.sh with Playwright available.
// Fake the mixnet's exits, never the wallet, browser proof, contracts or receipts.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { http, parseEther, toHex } from "viem";
import { flap, mineSalt } from "../site/flap.ts";
import place from "../site/place.json" with { type: "json" };
import { CHANGE, playedPerson, TAP } from "../site/live.ts";
const site = "http://127.0.0.1:8651/", rpc = "http://127.0.0.1:8647";
const file = pathToFileURL(resolve(process.argv[2], "test-signer.html")).href;
const ask = async (method, params = []) => {
  const x = await (await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  if (x.error) throw Error(x.error.message);
  return x.result;
};
assert.match(await ask("web3_clientVersion"), /anvil/i);
assert.equal(Number(await ask("eth_chainId")), 97);
const testKey = () => { const raw = generatePrivateKey(); return { raw, address: privateKeyToAccount(raw).address }; };
const a = testKey(), b = testKey(), c = testKey(), d = testKey();
for (const [wallet, amount] of [[a, CHANGE.join], [b, CHANGE.lastTicket], [c, CHANGE.last], [d, CHANGE.lastTicket], [TAP, parseEther("0.03")]])
  await ask("anvil_setBalance", [wallet.address, toHex(amount)]);
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const profile = await browser.newContext({ viewport: { width: 390, height: 780 } }), page = await profile.newPage();
const local = await browser.newContext({ offline: true }), wallet = await local.newPage();
const errors = [], external = [];
let throughFork = 0;
for (const p of [page, wallet]) {
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 130)));
  p.on("console", (m) => { if (m.type() === "error") console.log("browser:", m.text().slice(0, 220)); });
  p.on("request", (r) => {
    if (p === page && new URL(r.url()).origin === rpc) { throughFork++; return; }
    if (p === page && (r.url().startsWith(site) || r.url().startsWith("blob:"))) return;
    if (p === wallet && r.url().startsWith("file:")) return;
    external.push(new URL(r.url()).hostname);
  });
}
const click = async (text) => {
  const button = page.getByRole("button", { name: text, exact: true });
  await button.or(page.getByText("Start again", { exact: true })).first().waitFor({ timeout: 95000 });
  if (!await button.isVisible()) throw Error("Stopped before " + text);
  await button.click();
  console.log(text);
};
const fit = async (p) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "must fit in viewport");
const select = async (w) => {
  await wallet.locator("#key").setInputFiles({ name: "test.txt", mimeType: "text/plain", buffer: Buffer.from(w.raw) });
  await wallet.getByText(w.address, { exact: false }).first().waitFor();
};
const sign = async (action, wrong = false) => {
  await page.waitForFunction(() => document.getElementById("request").value || document.getElementById("buttons").innerText.includes("Start again"), undefined, { timeout: 100000 });
  await fit(page);
  const request = await page.locator("#request").inputValue();
  assert.equal(JSON.parse(request).action, action);
  await wallet.locator("#request").fill(request);
  await wallet.locator("#sign").click();
  await wallet.locator("#done").waitFor();
  const reply = await wallet.locator("#reply").inputValue();
  if (wrong) {
    await page.locator("#reply").fill("[]");
    await click("Verify and send through Nym");
    await page.getByText("The reply does not match", { exact: false }).first().waitFor();
    assert.equal(Number(await ask("eth_getTransactionCount", [a.address, "latest"])), 0);
  }
  await page.locator("#reply").fill(reply);
  await click("Verify and send through Nym");
  await wallet.locator("#request").fill("");
  await page.locator("#signing").waitFor({ state: "hidden" });
  console.log("OK", action);
};
try {
  await page.goto(site + "test-signer.html");
  assert.ok(await page.locator("#panel").isHidden());
  await wallet.goto(file);
  await wallet.locator("#panel").waitFor();
  await page.goto(site + "buyer.html#flap");
  await fit(page);
  await page.evaluate(() => localStorage.setItem("fake-exits", "192.0.2.1,192.0.2.1,192.0.2.1,192.0.2.1,192.0.2.2,192.0.2.3,192.0.2.4"));
  await page.locator("#address").fill(a.address);
  await click("Join with A");
  await click("Change address");
  await page.locator("#address").fill(a.address);
  await click("Join with A");
  await click("Confirm A");
  await select(a);
  await sign("card", true);
  await sign("join");
  await click("Open the paying tunnel");
  await page.getByText("Start again", { exact: true }).waitFor({ timeout: 20000 });
  assert.match(await page.locator("#say").innerText(), /same|again|still led out/);
  assert.equal(Number(await ask("eth_getTransactionCount", [b.address, "latest"])), 0);
  console.log("OK stopped after three identical exits");
  await click("Start again");
  await click("Open the paying tunnel");
  await page.locator("#address").fill(a.address);
  await click("Check B and continue");
  await page.getByText("A, B and the test tap must differ", { exact: false }).waitFor();
  for (const [kind, w] of [["flap", b], ["four", c]]) {
    if (kind === "four") {
      await page.goto(site + "buyer.html#four");
      await page.waitForTimeout(600);
      await click("Open the paying tunnel");
    }
    await page.locator("#address").fill(w.address);
    await click("Check B and continue");
    await click("Confirm B");
    await click("Start the example");
    await click("Prepare my payment");
    await select(w);
    await sign(kind);
    if (kind === "flap") {
      await page.getByText("Collect with B", { exact: true }).waitFor({ timeout: 50000 });
      await page.reload();
      await click("Open the paying tunnel");
      await click("Collect with B");
      await sign("claim");
    }
    await page.getByText("Collected.", { exact: true }).waitFor({ timeout: 50000 });
    assert.match(await page.locator("#say").innerText(), /5 seats filled/);
    await fit(page);
    const saved = await page.evaluate(() => localStorage.getItem("headcount-buyer-v1"));
    assert.ok(![a, b, c].some((key) => saved.includes(key.raw)));
    console.log("OK", kind, await page.locator("#say").innerText());
  }
  // A creator who has made a separate launch, a single buyer and a refund after the deadline.
  const real = flap(place, http(rpc), 100, "site/snark"), host = real.wallet();
  const sale = await real.open(host, await mineSalt(), []);
  await real.back(sale, playedPerson(0), host, "creator");
  await page.goto(site + "buyer.html#" + sale.launcher);
  await page.waitForTimeout(600);
  await click("Open the paying tunnel");
  await page.locator("#address").fill(d.address);
  await click("Check B and continue");
  await click("Confirm B");
  await click("Prepare my payment");
  await select(d);
  await sign("flap");
  await page.getByText("Your ticket is paid.", { exact: false }).waitFor({ timeout: 50000 });
  await ask("evm_increaseTime", [3700]);
  await ask("evm_mine");
  await click("Check again");
  await click("Recover with B");
  await sign("refund");
  await page.getByText("Ticket returned to B.", { exact: false }).waitFor({ timeout: 50000 });
  console.log("OK separate creator, external link, ticket, timeout and refund");
  assert.ok(throughFork > 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log("PASS. Offline signer, two doors, same-exit stop, resume for claim, 390 px, no external browser requests.");
} catch (e) {
  console.error(errors, external, await page.locator("#say").innerText().catch(() => ""));
  throw e;
} finally { await browser.close(); }
// The proof library keeps worker threads alive after Chromium has closed.
process.exit(0);
