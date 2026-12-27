// Count decisions made on the actual buyer page, including its reload between roles.
// A tiny view, a deterministic chain and inert signer replies replace all dependencies.
// No signing, proofs or connections. Use Node 24, from the project root.
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const stub = "data:text/javascript," + encodeURIComponent(`
export const { Identity, formatEther, getAddress, isAddress, zeroAddress, buyer, distinct, CHANGE, buyerMixnet, plan,
  verifyOrder, $, chairs, choose, everybody, only, say, again, calls, files, link, run, way } = globalThis.headcountTest;
`);
const modules = ["viem", "@semaphore-protocol/identity", "./buyer.ts", "./live.ts", "./net.ts", "./orders.ts", "./ui.ts", "./visit.ts"];
registerHooks({ resolve(name, ctx, next) {
  if (modules.includes(name)) return { shortCircuit: true, url: stub };
  if (!/^(node:|file:|\.\.?\/)/.test(name)) throw Error("Unexpected dependency");
  return next(name, ctx);
} });
const noop = () => {}, address = n => "0x" + String(n).padStart(40, "0");
const storage = () => {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) };
};
let scenario;
const $ = k => scenario.inputs[k] ??= { value: "", hidden: true, textContent: "", focus: noop, select: noop,
  removeAttribute: noop, setAttribute: noop, replaceChildren: noop, scrollIntoView: noop, addEventListener: noop };
const check = async (action, signer) => {
  const reply = await signer({ action, address: address(1), chain: 97 });
  assert.deepEqual(reply, ["reply"]);
  scenario.approved.push(action);
};
globalThis.headcountTest = {
  $,
  formatEther: x => String(x), getAddress: x => x, isAddress: x => /^0x[0-9]{40}$/.test(x), zeroAddress: address(0),
  Identity: class { static import() { return {}; } export() { return "fixture"; } },
  distinct: (a, b) => { if (b) assert.notEqual(a, b); },
  CHANGE: {}, buyerMixnet: () => "only-nym",
  buyer(transport) {
    assert.equal(transport, "only-nym");
    return {
      async join(a, id, sign) { assert.equal(a, address(1)); await check("card", sign); await check("join", sign); },
      async check(b) { assert.equal(b, address(scenario.phase)); },
      async start(kind) { scenario.starts++; return { kind, launch: address(5) }; },
      async inspect() { return { step: scenario.step, total: 5, count: 5, held: 1n, amount: 400n, token: address(6) }; },
      async next(target, b, id, sign) {
        assert.equal(b, address(2));
        assert.equal(target.launch, address(5));
        await check(scenario.step, sign);
        scenario.step = scenario.step === "flap" ? "claim" : "done";
        return { ms: 1 };
      }, nap: noop,
    };
  },
  plan: () => ({ text: "Check" }), verifyOrder: async (o, reply) => { assert.deepEqual(reply, ["reply"]); return reply; },
  chairs: noop, everybody: noop, only: noop, say: text => { $("say").textContent = text; },
  async choose(...labels) {
    const text = labels[0];
    scenario.clicks.push(text);
    if (scenario.clicks.length > 20) throw Error("Unexpected retry at " + text);
    if (!$("which").hidden) {
      $("address").value = address(scenario.phase);
      $("address").oninput?.();
    }
    if (!$("signing").hidden) $("reply").value = '["reply"]';
    return 0;
  },
  again: 0, calls: [], files: "", link: () => "",
  run(start) { scenario.visit = start(); scenario.visit.catch(noop); },
  way: async (_, avoid) => { scenario.avoided = avoid; return scenario.phase === 1 || scenario.repeat ? "192.0.2.1" : "192.0.2.2"; },
};
Object.defineProperty(globalThis, "navigator", { value: { locks: { request: async (key, opts, f) => f({ name: key }) } }, configurable: true });
globalThis.addEventListener = noop;
let visit = 0;
async function walk(kind, repeat = false) {
  scenario = { clicks: [], approved: [], starts: 0, repeat, step: kind === "four" ? "four" : "flap" };
  for (const name of ["sessionStorage", "localStorage"]) Object.defineProperty(globalThis, name, { value: storage(), configurable: true });
  globalThis.location = { hash: "#" + kind, reload() { throw Error("testing reload"); } };
  for (const phase of [1, 2]) {
    Object.assign(scenario, { phase, inputs: {}, visit: undefined });
    await import("../site/buyer-page.ts?walk=" + ++visit);
    if (phase === 1) await assert.rejects(scenario.visit, /testing reload/);
    else if (repeat) await assert.rejects(scenario.visit, /joining exit/);
    else await scenario.visit;
  }
  assert.deepEqual(scenario.avoided, ["192.0.2.1"]);
  return scenario;
}
for (const [kind, count] of [["flap", 8], ["four", 7]]) test("first visit through collection on " + kind, async () => {
  const { clicks, approved, starts } = await walk(kind);
  console.log(kind, clicks.length, clicks.join(" / "));
  assert.equal(starts, 1);
  assert.deepEqual(approved, ["card", "join", kind, ...(kind === "flap" ? ["claim"] : [])]);
  assert.equal(clicks.filter(s => s === "Verify and send through Nym").length, approved.length);
  assert.equal(clicks.length, count);
});
test("a repeated exit cannot trigger the demo, a payment or a request for B", async () => {
  const { clicks, approved, starts } = await walk("flap", true);
  assert.deepEqual(approved, ["card", "join"]);
  assert.equal(starts, 0);
  assert.equal(clicks.includes("Confirm B"), false);
});

test("an OpenFour buyer can find the seat limit and own-wallet link before Flap practice", () => {
  const page = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
  const above = page.split('aria-label="Practice launch"')[0];
  for (const word of ["Four.meme", "160 million", "80 million", "60 million", "buyer.html#four", "film.mp4#t=38"])
    assert.ok(above.includes(word), word);
});

test("an invited buyer paying the last Flap ticket never starts a played sale", async () => {
  const { clicks, approved, starts } = await walk(address(5));
  console.log("invitation", clicks.length, clicks.join(" / "));
  assert.equal(starts, 0);
  assert.deepEqual(approved, ["card", "join", "flap", "claim"]);
  assert.ok(clicks.includes("Prepare my payment") && clicks.includes("Collect with B"));
  assert.equal(clicks.length, 9);
});
