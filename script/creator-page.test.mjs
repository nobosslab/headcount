// Exercise the real page, routed creator entry and offline review UI as one flow.
// Only the view, chain, address codec and proof/signature primitives are stand-ins.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const stub = "data:text/javascript," + encodeURIComponent(`
export const { Identity, getAddress, isAddress, zeroAddress, isAddressEqual, parseEther, buyer, distinct,
  USD, buyerMixnet, forget, CREATE_FEE, newLaunchOrder, plan, verifyOrder, $, again, files, way, amount,
  check, leastTicket, LIMITS, reason, flapPage, mineSalt, tokenAt, chairs, choose, say, short } = globalThis.creatorPage;
`);
registerHooks({resolve(name, ctx, next) {
  if (["viem", "@semaphore-protocol/identity", "./buyer.ts", "./net.ts", "./visit.ts", "./live.ts", "./orders.ts",
       "./create.ts", "./flap.ts", "./salt.ts", "./ui.ts"].includes(name)) return { shortCircuit: true, url: stub };
  if (!/^(node:|file:|\.\.?\/)/.test(name)) throw Error("Unexpected dependency");
  return next(name, ctx);
}});
const id = x => x, noop = () => {}, who = "0x" + "1".repeat(40), launch = "0x" + "2".repeat(40);
const unit = 10n**18n, fee = unit/200n, usd = "0x" + "3".repeat(40), hash = "0x" + "c".repeat(64);
const config = { name: "Trial", symbol: "TRY", meta: "", people: 3n, quoteToken: usd, ticket: 550n*unit, joinSeconds: 0n, backSeconds: 3600n };
let f, seq = 0;
const $ = k => f.fields[k] ??= { value: "", hidden: true, textContent: "", scrollIntoView: noop,
  after: noop, select: noop, setAttribute: noop, focus: noop };
const confirm = async (action, sign, record, review) => {
  const request = { action, address:who, chain:97 };
  const raws = await sign(request);
  assert.deepEqual(raws, ["reply"]);
  await review?.();
  record({ action, hash });
  f.sent.push(action);
};
globalThis.creatorPage = {
  Identity: class { commitment = 701n; export() { return "fixture"; } static import() { return new this(); } },
  getAddress:id, isAddress:x => x === who, zeroAddress:"0x" + "0".repeat(40), isAddressEqual: (a,b) => a === b,
  parseEther:x => BigInt(x)*unit, distinct:noop, USD:usd, buyerMixnet: () => "nym", forget:noop,
  buyer(transport) {
    assert.equal(transport, "nym");
    return {
      async check(a) { assert.equal(a, who); },
      view() { return {
        facts: async () => ({ fee, now:10n, list:8n, gasPrice:100000000n, least:{usd:1n}, balance:unit }),
        proofDepth: async () => 8n, standing: async () => ({entry:f.joined ? 701n : 0n}), predict:async () => launch,
        ours: async () => f.exists, exists:async () => f.exists, state: async () => ({...f.state}),
        rehearse:async () => ({ launcher:launch, gas:600000n }), data:() => "0xdata",
      }; },
      async join(a, member, sign, record) {
        for (const step of ["card","join"]) await confirm(step,sign,record);
        f.joined = true;
      },
      async proofFor() { return {}; },
      async act(a, action, sign, record, review) {
        await confirm(action.action,sign,record,review);
        switch (action.action) {
          case "create": f.exists = true; break;
          case "freeze": f.state.root = 12n; break;
          case "first": Object.assign(f.state, {mine:1n, creatorSeated:true, backers:f.success ? 3n : 2n,
              launched:f.success, now:f.success ? 11n : 4010n}); break;
          case "refund": case "claim": f.state.mine = 0n; break;
          default: throw Error("unexpected transaction");
        }
      },
    };
  },
  CREATE_FEE: fee, newLaunchOrder: () => ({action:"create"}), plan:o => ({text:"check " + o.action}),
  verifyOrder: async (o,reply) => { if (reply[0] !== "reply") throw Error("Wrong reply"); return reply; },
  $, again:0, files:"", way:async () => "192.0.2.1", amount:String, reason:e => e.code === 4001 ? "refused" : e.message,
  check:() => ({config, problems:{}}), leastTicket:()=>550n*unit, LIMITS:{people:3, list:256},
  flapPage:() => "https://example.invalid/", mineSalt: async () => hash, tokenAt:() => "token",
  chairs:noop, say:s => { $("say").innerHTML=s; }, short:id,
  async choose(...choices) {
    const text = choices[0];
    f.pressed.push(text);
    if (f.pressed.length > 30 || text === "Start again") throw Error($("say").innerHTML);
    if (text === "Confirm creator") { $("address").value = who; $("address").oninput(); }
    if (text === "Verify and send through Nym") {
      const action = JSON.parse($("request").value).action;
      assert.equal($("preview").textContent, "check " + action);
      if (action === "create" && !f.cancelled) { f.cancelled = true; return 1; }
      if (action === "first" && !f.wrong) { f.wrong = true; $("reply").value = "[]"; return 0; }
      $("reply").value = '["reply"]';
    }
    if (text === "Freeze the list") f.invitation = $("facts").innerHTML;
    return 0;
  },
};
for (const success of [true,false]) test("creator page from address to " + (success ? "collection" : "refund"), async () => {
  const saved = new Map(), storage = { getItem:k => saved.get(k) ?? null, setItem:(k,v) => saved.set(k,String(v)), removeItem:k => saved.delete(k) };
  f = { success, fields:{}, pressed:[], sent:[], state:{...config, creator:who, root:0n, depth:8n, now:10n, list:8n,
    peopleNeeded:3n, joinDeadline:0n, backDeadline:3610n, creatorSeated:false, mine:0n, backers:0n, launched:false} };
  for (const [k,v] of Object.entries({ name:"Trial",symbol:"TRY",people:"3",ticket:"550",quote:"usd",join:"0",back:"3600" })) $(k).value=v;
  const locks = { request: (k,opts,fn) => { f.task=fn({}); return f.task; } };
  for (const [key,value] of Object.entries({localStorage:storage,sessionStorage:storage,navigator:{locks}}))
    Object.defineProperty(globalThis,key,{value,configurable:true});
  Object.assign(globalThis, {location:{href:"https://example.invalid/create.html",hash:"",pathname:"/create.html",reload:noop},
    history:{replaceState:noop},scrollY:0,document:{hidden:false},addEventListener:noop});
  await import("../site/create-page.ts?test=" + ++seq);
  await f.task;
  assert.equal($("quote").disabled,true);
  assert.match($("route").textContent,/97 through Nym/);
  assert.ok(f.invitation.includes("buyer.html#" + launch));
  assert.deepEqual(f.sent,["card","join","create","freeze","first",success ? "claim" : "refund"]);
  assert.equal(f.pressed.filter(x => x === "Verify and send through Nym").length,8);
  assert.equal(f.pressed.at(-1),"Open another launch");
  assert.equal(saved.has("headcount-create-pending"),false);
  assert.ok(!JSON.stringify([...saved]).includes("reply"));
});
