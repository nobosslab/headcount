// No browser, personal record or analytics service. The per-tab tally is voluntary.
import test from "node:test";
import assert from "node:assert/strict";
const open = async () => (await import("../site/buyer-tally.ts")).tally;
function tab() {
  let value;
  return { getItem: () => value, setItem: (_, v) => { value = v; } };
}
test("a stopped attempt survives reloads without logging addresses, times, requests or reasons", async () => {
  const count = await open(), session = tab(), calls = [{ what: "sensitive", ok: false }, { ok: true }];
  let label;
  const first = count("invitation", session, calls, s => { label = s; });
  first.tunnel("joining", 0);
  first.stage("joined");
  first.stage("joined");
  const second = count("invitation", session, [], s => { label = s; });
  second.tunnel("paying", 0);
  second.tunnel("paying", 1);
  second.stop({ same:"192.0.2.1", message:"sensitive" });
  assert.match(label, /same exit/);
  assert.match(label, /1 join.*2 pay.*1 automatic/);
  assert.match(label, /1 of 2 RPC trips failed/);
  assert.match(label, /1 stop.*last during paying/);
  assert.doesNotMatch(session.getItem(), /sensitive|192\.0|0x|\d{6}/);
  const retry = count("invitation", session, [{ ok:true }], s => { label = s; });
  retry.tunnel("paying", 0);
  retry.stage("refunded");
  assert.match(label, /refunded/);
  assert.match(label, /1 of 3 RPC trips failed/);
  assert.match(label, /1 stop.*last during paying/);
});
test("a fresh mode, denied storage or invalid saved data cannot turn a visit into a success", async () => {
  const count = await open(), session = tab();
  let label;
  const show = s => { label = s; };
  count("flap", session, [], show).stage("collected");
  assert.match(label, /collected/);
  count("four", session, [], show);
  assert.match(label, /started/);
  session.setItem("", JSON.stringify({ mode: "four", stage: "garbage", stops: -1 }));
  count("four", session, [], show);
  assert.match(label, /started/);
  const denied = count("four", { getItem() { throw Error(); }, setItem() { throw Error(); } }, [], show);
  denied.stop({ code: 4001 });
  assert.match(label, /cancelled/);
  assert.match(label, /this load only/);
});
