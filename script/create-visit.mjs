// The creator's part of a real launch on the public test network, pressed on create.html in a clean browser with a stand-in
// wallet: node script/create-visit.mjs URL [phone]          opens a launch for three people and stops there
//          node script/create-visit.mjs URL#LAUNCH [phone]  goes on with it: freeze, first ticket, share or refund
// The creator's key is derived from .testnet-key, which pays it what is missing to 0.0062 test BNB (0.001 for the later steps).
import { readFileSync } from "node:fs";
import { concat, createWalletClient, formatEther, http, keccak256, parseEther, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { ask, injectWallet } from "./wallet.mjs";
const { chromium } = await import("playwright");
const [url, kind = "desktop"] = process.argv.slice(2), rpc = "https://bsc-testnet-rpc.publicnode.com", t0 = Date.now(), bad = [], hosts = new Set();
const root = readFileSync(new URL("../.testnet-key", import.meta.url), "utf8").trim(), key = keccak256(concat([root, toHex(`creator ${process.env.CREATOR ?? 1}`)])), me = privateKeyToAccount(key).address;
const holds = async (a) => BigInt(await ask(rpc, "eth_getBalance", [a, "latest"])), going = url.includes("#0x");
const missing = parseEther(going ? "0.001" : "0.0062") - await holds(me), boss = privateKeyToAccount(root), before = await holds(boss.address);
if (missing > 0n) { const hash = await createWalletClient({ account: boss, chain: bscTestnet, transport: http(rpc) }).sendTransaction({ to: me, value: missing, gasPrice: 100_000_000n }); while (!(await ask(rpc, "eth_getTransactionReceipt", [hash]))) await new Promise((r) => setTimeout(r, 1000)); }
const start = await holds(me);
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const context = await browser.newContext(kind === "phone" ? { viewport: { width: 402, height: 687 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } });
const wallet = await injectWallet(context, { key, rpc }), page = await context.newPage();
page.on("pageerror", (e) => bad.push("error: " + String(e).slice(0, 200))); page.on("console", (m) => m.type() === "error" && bad.push("console: " + m.text().slice(0, 200))); page.on("request", (r) => { const u = new URL(r.url()); if (u.host) hosts.add(u.host); });
const say = (s) => console.log(kind, ((Date.now() - t0) / 1000).toFixed(0) + " s", s);
const seen = async (...words) => { await page.waitForFunction((w) => w.some((x) => document.getElementById("say").innerText.includes(x)), words, { timeout: 90_000 }); return page.locator("#say").innerText(); };
const press = async (name) => { await page.getByRole("button", { name, exact: true }).click({ timeout: 90_000 }); say(name); };
let ok = false;
try {
  await page.goto(url); await press("Connect Test Wallet");
  if (!going) {
    await seen("Connected as"); await page.fill("#name", process.env.NAME ?? "Garden Club"); await page.fill("#symbol", process.env.SYMBOL ?? "GARDEN"); await page.fill("#people", "3"); await page.fill("#ticket", "550"); await page.selectOption("#back", "86400");
    await press("Check my launch");
    const said = await seen("you need a place on it", "You are on the list already", "This is everything");
    if (said.includes("place on it")) await press("Get my place on the list"); else if (said.includes("already")) await press("Sign");
    await seen("This is everything"); console.log(await page.locator("#facts").innerText());
    await press("Open the launch"); await seen("freeze the list", "before it can be frozen");
    console.log(`launch ${page.url().split("#")[1]}`);
  } else for (let i = 0; i < 4; i++) {
    const next = await Promise.race(["Get my place on the list", "Freeze the list", "Pay the first ticket", "Collect my share", "Take my ticket back"].map(async (n) => { await page.getByRole("button", { name: n, exact: true }).waitFor({ timeout: 12_000 }).catch(() => new Promise((r) => setTimeout(r, 2000))); return (await page.getByRole("button", { name: n, exact: true }).isVisible()) ? n : ""; }));
    if (!next) break;
    const was = await page.locator("#say").innerText(); await press(next);
    await page.waitForFunction((w) => { const now = document.getElementById("say").innerText; return now !== w && document.querySelectorAll("#buttons button:not(:disabled)").length; }, was, { timeout: 120_000 });
  }
  ok = true;
} catch (e) { bad.push(String(e).slice(0, 400)); }
console.log(JSON.stringify({ kind, ok, said: await page.locator("#say").innerText(), asked: wallet.asked, sent: wallet.sent.map((s) => s.hash), hosts: [...hosts], bad, creator: me, creatorSpent: formatEther(start - await holds(me)), ourKeySpent: formatEther(before - await holds(boss.address)) }, null, 1));
await page.screenshot({ path: `${process.env.SHOTS ?? "/tmp"}/create-visit-${kind}.png`, fullPage: true });
await browser.close(); process.exit(ok && !bad.length ? 0 : 1);
