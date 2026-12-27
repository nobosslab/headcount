// Plays site/routing.html in a real Chrome and compares what the page says with Chrome's own network log.
//   CHROMIUM="…/Google Chrome for Testing" node script/ways-out.mjs URL    writes nym/browser.json, which the routing report prints
//   node script/ways-out.mjs URL firefox|webkit    the same page there, without a network log: nym/browser-others.json
// Chrome runs without a window, with a fresh profile and no other changes: Playwright's usual switches would turn off some of the
// connections we look for. Afterwards repeat the three additional Chrome checks. A timeout is not a refusal.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkBrowserRecord } from "./browser-record.mjs";
import { withoutOurs } from "./own-address.mjs";
const pw = await import("playwright"), other = ["firefox", "webkit"].includes(process.argv[3]) && process.argv[3];
if (other) {
  // The page's own result only: these two give no network log. Needs their test builds, see PLAYWRIGHT_BROWSERS_PATH.
  const kept = process.env.BROWSER_OTHERS ?? "nym/browser-others.json", all = existsSync(kept) ? JSON.parse(readFileSync(kept, "utf8")) : {}, b = await pw[other].launch(), date = new Date().toISOString();
  const page = await (await b.newContext(process.argv[4] ? { viewport: { width: 390, height: 800 } } : {})).newPage();
  await page.goto(process.argv[2], { waitUntil: "load" });
  await page.getByRole("button", { name: "Run the test" }).click();
  await page.waitForFunction(() => document.body?.dataset.done, null, { timeout: 280_000, polling: 500 });
  const f = JSON.parse(await page.evaluate(() => document.body.dataset.found)), said = await page.evaluate(() => document.getElementById("say").innerText);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `routing-${other}.png`), fullPage: true });
  all[other] = { date, version: b.version(), good: !!f.good, said, exit: f.exit, calls: f.calls, guard: f.blocked, elements: f.elements, ways: f.here?.map((h, i) => ({ way: h.way, page: h, frame: f.without[i] })) };
  await b.close();
  writeFileSync(kept, await withoutOurs(JSON.stringify(all, null, 1) + "\n"));
  console.log(JSON.stringify(all[other]));
  process.exit(f.good ? 0 : 1);
}
const { chromium } = pw, url = process.argv[2], file = process.argv[3] ?? "nym/browser.json", dir = mkdtempSync(join(tmpdir(), "headcount-")), log = join(dir, "net.json");
const NODE = "bsc-testnet-rpc.publicnode.com", OTHER = "example.org", nap = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(process.env.CHROMIUM ?? chromium.executablePath(), ["--headless=new", `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--log-net-log=${log}`, "about:blank"], { stdio: "ignore" });
const gone = new Promise((r) => chrome.once("exit", r));
let port;
for (let i = 0; i < 60 && !port; i++) { await nap(500); try { port = readFileSync(join(dir, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {} }
let result;
try {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`), page = await browser.contexts()[0].newPage();
  await nap(5000); // what Chrome asks for by itself, with an empty page
  let loads = 0;
  // A worker made before the tunnel stands, as Nym's library makes one.
  page.on("load", () => { loads++; page.evaluate(() => { window.early = new Worker(URL.createObjectURL(new Blob(['onmessage = ({ data }) => { try { const s = new WebSocket(data); s.onopen = () => { postMessage("open"); s.close(); }; s.onerror = () => postMessage("refused"); } catch { postMessage("refused"); } };']))); }).catch(() => {}); });
  const opened = Date.now();
  await page.goto(url, { waitUntil: "load" });
  await page.getByRole("button", { name: "Run the test" }).click();
  await page.waitForFunction(() => document.body?.dataset.done, null, { timeout: 280_000, polling: 500 });
  const found = JSON.parse(await page.evaluate(() => document.body.dataset.found)), said = await page.evaluate(() => document.getElementById("say").innerText);
  if (!found.done) throw Error(`the test stopped: ${said}`);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "routing.png"), fullPage: true });
  const leaksFrom = Date.now();
  const left = await page.evaluate(async ([node, other]) => {
    const late = (v) => new Promise((r) => setTimeout(r, 8000, v));
    const rtc = new Promise((done) => {
      let frame;
      try {
        frame = document.createElement("iframe");
        document.body.append(frame);
      } catch (e) {
        if (e.name === "HeadcountPagePolicy" && e.blockedTag === "iframe") return done("refused");
        throw e;
      }
      const p = new frame.contentWindow.RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
      p.onicecandidate = (e) => { if (e.candidate?.type === "srflx") done("got out"); };
      p.createDataChannel("x"); p.createOffer().then((o) => p.setLocalDescription(o));
    });
    const worker = new Promise((done) => { window.early.onmessage = (e) => done(e.data === "open" ? "got out" : "refused"); window.early.postMessage(`wss://${node}/?way=worker&from=early`); });
    let linkRefused = false;
    try {
      const link = document.createElement("link");
      link.rel = "preconnect"; link.href = `https://${other}`;
      document.head.append(link);
    } catch (e) {
      if (e.name !== "HeadcountPagePolicy" || e.blockedTag !== "link") throw e;
      linkRefused = true;
    }
    return { linkRefused, rtc: await Promise.race([rtc, late("no answer")]), worker: await Promise.race([worker, late("no answer")]) };
  }, [NODE, OTHER]);
  await nap(3000);
  const version = browser.version();
  await (await browser.newBrowserCDPSession()).send("Browser.close").catch(() => {});
  await Promise.race([gone, nap(10_000)]);

  // Chrome's own record. Times in it are milliseconds of its clock plus an offset.
  // A truncated log might have lost the last events of the two additional checks.
  const net = JSON.parse(readFileSync(log, "utf8"));
  const types = Object.fromEntries(Object.entries(net.constants.logEventTypes).map(([k, v]) => [v, k])), offset = Number(net.constants.timeTickOffset);
  if (!Number.isFinite(offset)) throw Error("No usable network log clock");
  const events = net.events.map((e) => ({ type: types[e.type], at: Number(e.time) + offset, text: JSON.stringify(e.params ?? {}) }));
  const lookups = events.filter((e) => e.type.startsWith("HOST_RESOLVER")).flatMap((e) => [...e.text.matchAll(/"host(?:name)?":"([^"]+)"/g)].map(([, h]) => ({ at: e.at, name: h.replace(/^\w+:\/\//, "").replace(/:\d+$/, "").replace(/\.$/, "") }))).filter((l) => /[a-z]/i.test(l.name));
  const names = (from, to) => [...new Set(lookups.filter((l) => l.at >= from && l.at < to).map((l) => l.name))];
  const itself = names(0, opened), marked = (mark, from = 0) => events.filter((e) => e.at >= from && e.text.includes(mark)).length;
  const stun = (from, to) => events.filter((e) => e.at >= from && e.at < to && e.type === "UDP_BYTES_SENT" && e.text.includes(":3478")).length;
  const count = (from) => Object.fromEntries(found.here.map(({ way }) => [way, way === "WebRTC" ? (from === "page" ? stun(0, found.frameTries) : stun(found.frameTries, leaksFrom)) : marked(`way=${way}&from=${from}`)]));
  const late = names(opened, Infinity).filter((n) => !itself.includes(n));
  const linkEvents = marked(OTHER, leaksFrom);
  result = {
    date: new Date(opened).toISOString(), browser: `Chrome ${version}`, page: new URL(url).pathname.split("/").pop(), loads, good: found.good, said,
    tunnelSeconds: +found.tunnel.toFixed(1), firstSeconds: +found.first.toFixed(1), calls: found.calls, exit: found.exit, directAddressDiffers: found.compared,
    guard: found.blocked, elements: found.elements, ways: found.here.map((h, i) => ({ way: h.way, page: h, frame: found.without[i] })),
    log: { page: count("page"), frame: count("frame"),
      namesBeforeTheFrame: names(opened, found.frameTries).filter((n) => !itself.includes(n)), namesOfTheFrame: names(found.frameTries, leaksFrom).filter((n) => !names(opened, found.frameTries).includes(n) && !itself.includes(n)),
      chromeItself: itself, all: late },
    left: { ...left, stunSent: stun(leaksFrom, Infinity) > 0, linkEvents,
      preconnect: names(leaksFrom, Infinity).includes(OTHER) ? "got out" : linkEvents ? "network events seen" : left.linkRefused ? "refused" : "nothing seen",
      early: marked("from=early") },
  };
  result.good = checkBrowserRecord(result);
} finally { chrome.kill(); await Promise.race([gone, nap(5000)]); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
writeFileSync(file, await withoutOurs(JSON.stringify(result, null, 1) + "\n"));
console.log(JSON.stringify(result, null, 1));
process.exit(result.good ? 0 : 1);
