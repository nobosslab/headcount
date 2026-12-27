// Browser + local fork only. Run script/buyer-page.sh with Playwright available.
// Fake the mixnet's exits, never the wallet, browser proof, contracts or receipts.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseEther, toHex } from "viem";
import { CHANGE, TAP } from "../site/live.ts";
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
const a = testKey(), b = testKey(), c = testKey(), d = testKey(), owner = testKey();
for (const [wallet, amount] of [[a, CHANGE.join], [b, CHANGE.lastTicket], [c, CHANGE.last], [d, CHANGE.lastTicket], [owner, parseEther("0.006")], [TAP, parseEther("0.03")]])
  await ask("anvil_setBalance", [wallet.address, toHex(amount)]);
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const phone = { viewport: { width: 390, height: 780 } };
const profile = await browser.newContext(phone), maker = await browser.newContext(phone);
const buyer = await profile.newPage(), creator = await maker.newPage();
let page = buyer;
const local = await browser.newContext({ offline: true }), wallet = await local.newPage();
const errors = [], external = [];
let throughFork = 0;
for (const context of [profile, maker]) {
  await context.addInitScript(() => {
    Object.defineProperty(window, "ethereum", { get() { window.touchedProvider = true; throw Error("Injected wallet accessed"); } });
    addEventListener("eip6963:requestProvider", () => { window.touchedProvider = true; });
  });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === rpc || url.href.startsWith(site) || url.protocol === "blob:") return route.continue();
    external.push(url.hostname);
    return route.abort();
  });
  context.on("request", r => { if (new URL(r.url()).origin === rpc) throughFork++; });
}
for (const p of [buyer, creator, wallet]) {
  p.on("pageerror", e => errors.push(e.name));
  p.on("request", r => {
    const url = new URL(r.url());
    if (p === wallet ? url.protocol !== "file:" : !(url.origin === rpc || url.href.startsWith(site) || url.protocol === "blob:"))
      external.push(url.hostname);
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
  await page.locator("#address").fill(b.address);
  assert.ok((await page.locator("#canonical").innerText()).includes(b.address));
  await page.locator("#address").fill(a.address);
  assert.ok((await page.locator("#canonical").innerText()).includes(a.address));
  await click("Confirm A");
  await select(a);
  await sign("card", true);
  await sign("join");
  await click("Open the paying tunnel");
  await page.getByText("Start again", { exact: true }).waitFor({ timeout: 20000 });
  assert.match(await page.locator("#say").innerText(), /same|again|still led out/);
  assert.equal(Number(await ask("eth_getTransactionCount", [b.address, "latest"])), 0);
  assert.match(await page.locator("#trial").textContent(), /same exit.*1 joining and 3 paying.*2 automatic.*1 stops/);
  console.log("OK stopped after three identical exits");
  await click("Start again");
  await click("Open the paying tunnel");
  await page.locator("#address").fill(a.address);
  await click("Confirm B");
  await page.getByText("A, B and the test tap must differ", { exact: false }).waitFor();
  for (const [kind, w] of [["flap", b], ["four", c]]) {
    if (kind === "four") {
      await page.goto(site + "buyer.html#four");
      await page.waitForTimeout(600);
      await click("Open the paying tunnel");
    }
    await page.locator("#address").fill(w.address);
    await click("Confirm B");
    await click("Start the example");
    await select(w);
    await sign(kind);
    if (kind === "flap") {
      await page.waitForFunction(() => {
        const value = document.getElementById("request").value;
        return value && JSON.parse(value).action === "claim";
      }, undefined, { timeout: 50000 });
      await page.reload();
      await click("Open the paying tunnel");
      await click("Collect with B");
      await sign("claim");
    }
    await page.getByText("Collected.", { exact: true }).waitFor({ timeout: 50000 });
    assert.match(await page.locator("#say").innerText(), /5 seats filled/);
    assert.match(await page.locator("#trial").textContent(), /collected/);
    await fit(page);
    const saved = await page.evaluate(() => localStorage.getItem("headcount-buyer-v1"));
    assert.ok(![a, b, c].some((key) => saved.includes(key.raw)));
    console.log("OK", kind, await page.locator("#say").innerText());
  }
  // The actual public creator and buyer screens, in separate browsers with no tap.
  await ask("anvil_setBalance", [TAP.address, "0x0"]);
  const tapNonce = await ask("eth_getTransactionCount", [TAP.address, "latest"]);
  page = creator;
  await page.goto(site + "create.html");
  await page.evaluate(() => localStorage.setItem("fake-exits", "192.0.2.21,192.0.2.22"));
  await page.locator("#address").fill(owner.address);
  await click("Confirm creator");
  await page.locator("#name").fill("A small test launch");
  assert.match(await page.locator("#route").innerText(), /97 through Nym .*192\.0\.2\.21/);
  assert.ok(await page.locator("#quote").isDisabled());
  await page.locator("#symbol").fill("TEST");
  await page.locator("#people").fill("3");
  await page.locator("#ticket").fill("550");
  await page.locator("#back").selectOption("3600");
  await click("Check my launch");
  await click("Get my place on the list");
  await select(owner);
  await sign("card");
  await sign("join");
  await fit(page);
  await click("Open the launch");
  await page.locator("#request").waitFor();
  await click("Cancel this request");
  assert.equal(Number(await ask("eth_getTransactionCount", [owner.address, "latest"])), 3);
  await click("Open the launch");
  await sign("create");
  const link = page.locator('#facts a[href^="buyer.html#"]');
  await link.waitFor({ timeout: 50000 });
  const href = await link.getAttribute("href");
  assert.match(href, /^buyer\.html#0x[0-9a-f]{40}$/i);
  await click("Freeze the list");
  await sign("freeze");
  await click("Pay the first ticket");
  await sign("first");
  await page.getByText("1 of 3 people have paid", { exact: false }).first().waitFor({ timeout: 50000 });
  await fit(page);
  assert.ok(!await page.evaluate(() => window.touchedProvider));
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(owner.raw));
  page = buyer;
  await page.goto(site + href);
  await page.waitForTimeout(600);
  await click("Open the paying tunnel");
  await page.locator("#address").fill(d.address);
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
  assert.ok(!await page.evaluate(() => window.touchedProvider));
  page = creator;
  await page.reload();
  await click("Confirm creator");
  await click("Take my ticket back");
  await select(owner);
  await sign("refund");
  await page.getByText("nothing of yours", { exact: false }).first().waitFor({ timeout: 50000 });
  assert.equal(await ask("eth_getTransactionCount", [TAP.address, "latest"]), tapNonce);
  assert.equal(Number(await ask("eth_getTransactionCount", [owner.address, "latest"])), 9);
  assert.ok(!await page.evaluate(() => window.touchedProvider));
  console.log("OK creator, cancellation, external link, ticket, timeout, reload and both refunds with an empty tap");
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
