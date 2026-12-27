// Node built-ins only. Read the recorded runs. Never start a tunnel, spend test coins or look up this device.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(path, "utf8");
const doc = read(existsSync("public/docs") ? "public/docs/routing.md" : "docs/routing.md");
const saved = path => JSON.parse(read(path));
const top = text => text.split("\n").slice(0, 9).join("\n");

test("the published summary distinguishes Node, the seven checks and the extra Chrome results", () => {
  const b = saved("nym/browser.json");
  assert.match(top(doc), /Node check/);
  if (b.left?.rtc === "got out" || b.left?.stunSent) assert.match(top(doc), /WebRTC in a new empty frame/);
  if (b.left?.preconnect === "got out") assert.match(top(doc), /preconnect/);
});
test("no observed lookup means no circuit download claim", () => {
  if (!saved("nym/routing.json").buy.lookups.some(l => l.phase === "before"))
    assert.doesNotMatch(doc, /also fetched the circuit files/);
});

// Older versions ran a live measurement even on import. Never import those as a test.
async function replay(edit = () => {}) {
  assert.match(read("script/routing-report.ts").match(/export function renderReport/)?.[0] ?? "", /renderReport/);
  const { renderReport } = await import("./routing-report.ts");
  return renderReport(path => { const data = saved(path); edit(path, data); return data; });
}
test("every byte matches offline replay and same-exit evidence still fails", async () => {
  assert.equal((await replay()).md, doc);
  const bad = await replay((path, r) => {
    if (path === "nym/routing.json") r.buy.exitAtTheEnd = r.buy.exit = r.join.exit;
  });
  assert.equal(bad.good, false);
  assert.match(top(bad.md), /FAIL/);
  const leak = await replay((path, b) => { if (path === "nym/browser.json") b.log.page.fetch = 1; });
  assert.equal(leak.good, false);
  assert.match(top(leak.md), /Browser check · FAIL/);
});
test("only a buying lookup for the circuit publisher before setup is relevant", async () => {
  for (const [half, name, phase, found] of [
    ["buy", "snark-artifacts.pse.dev", "before", true],
    ["buy", "SNARK-ARTIFACTS.PSE.DEV.", "before", true],
    ["buy", "unrelated.invalid", "before", false],
    ["join", "snark-artifacts.pse.dev", "before", false],
    ["buy", "snark-artifacts.pse.dev", "setup", false],
    ["buy", "snark-artifacts.pse.dev", "control", false],
    ["buy", "snark-artifacts.pse.dev", "app", false],
  ]) {
    const { md, good } = await replay((path, r) => {
      if (path !== "nym/routing.json") return;
      r.buy.lookups = r.buy.lookups.filter(l => l.phase !== "before");
      r[half].lookups.push({ name, phase, ms: 1 });
    });
    assert.equal(md.includes("also fetched the circuit files"), found);
    if (found) assert.match(md, /lookup alone cannot/i);
    if (phase === "app") assert.equal(good, false);
  }
});
test("later measurements cannot inherit either old escape or turn missing observations into passes", async () => {
  for (const left of [
    { rtc: "refused", worker: "refused", preconnect: "refused", stunSent: false, early: 0 },
    { rtc: "no answer", worker: "refused", preconnect: "nothing seen", stunSent: false },
    { rtc: "no answer", worker: "refused", preconnect: "refused", stunSent: true },
    undefined,
  ]) {
    const { md } = await replay((path, b) => { if (path === "nym/browser.json") b.left = left; });
    const text = top(md);
    assert.doesNotMatch(text, /Two additional/);
    if (!left) assert.match(text, /not recorded/);
    else if (left.stunSent) assert.match(text, /STUN traffic/);
    else if (left.rtc === "no answer") assert.match(text, /no answer/);
    else assert.match(text, /preconnect.{0,12}refused/);
  }
});
