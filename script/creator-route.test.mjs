// The deployed creator entry and its decision logic. Node doubles below never open a
// socket, import a wallet implementation, create a key, generate a proof or sign.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
const file = name => readFileSync(new URL("../site/" + name, import.meta.url), "utf8");
const who = "0x" + "1".repeat(40), launch = "0x" + "2".repeat(40), usd = "0x" + "3".repeat(40);
const fee = 5_000_000_000_000_000n;
const config = { name: "Trial", symbol: "TRY", meta: "", quoteToken: usd, people: 3n,
  ticket: 550n * 10n**18n, joinSeconds: 0n, backSeconds: 3600n, salt: "0x" + "a".repeat(64) };

test("the built creator path has no wallet discovery, network switch, direct RPC or key field", () => {
  const page = file("create-page.ts"), html = file("create.html");
  assert.doesNotMatch(page, /\.ethereum\b|eth_requestAccounts|eip6963|wallet_switchEthereumChain|wallet_addEthereumChain|https:\/\/bsc-testnet-rpc/);
  const entry = file("creator-entry.ts");
  assert.doesNotMatch(entry, /fetch\(|\.ethereum\b|eth_sendTransaction|wallet_|privateKey|signMessage/);
  assert.match(page, /from ".\/creator-entry.ts"/);
  assert.match(entry, /from ".\/visit.ts"/);
  assert.match(entry, /buyerMixnet\(\)/);
  assert.match(html, /frame-src 'none'/);
  assert.match(html, /wss:\/\/\*:9001 https:\/\/validator.nymtech.net/);
  assert.doesNotMatch(html, /type="(?:password|file)"/);
  assert.match(html, /test-signer.html/);
  assert.match(html, /id="traffic"/);
  assert.match(html, /id="signing"/);
});
test("the offline signer has typed create, freeze and first-ticket actions", () => {
  const source = file("orders.ts");
  for (const action of ["create", "freeze", "first"]) assert.ok(source.includes('case "' + action + '"'));
  assert.doesNotMatch(source, /order\.data\b|order\.to\b|order\.gasPrice/);
});

const api = ["viem", "@semaphore-protocol/identity", "./buyer.ts", "./net.ts", "./visit.ts", "./offline-ui.ts", "./ui.ts", "./live.ts", "./orders.ts"];
const stub = "data:text/javascript," + encodeURIComponent(`
export const { Identity, buyerMixnet, buyer, address, note, sign, $, way, files, again, calls, only, link,
  isAddressEqual, getAddress, USD, parseEther, CREATE_FEE, newLaunchOrder, forget } = globalThis.routeTest;
`);
registerHooks({resolve(name, ctx, next) {
  if (api.includes(name)) return { shortCircuit: true, url: stub };
  if (!/^(node:|file:|\.\.?\/)/.test(name)) throw Error("Unexpected dependency");
  return next(name, ctx);
}});
let f;
globalThis.routeTest = {
  Identity: class {
    commitment = 701n;
    export() { return "fixture"; }
    static import(s) { if (s !== "fixture") throw Error("corrupt"); return new this(); }
  },
  buyerMixnet: () => "nym", forget: () => { f.forgot = true; },
  buyer: transport => { assert.equal(transport, "nym"); return f.client; },
  address: async () => who, note: () => {}, only: () => {}, link: () => "",
  $: k => f.fields[k] ??= { textContent: "", append: () => {}, appendChild: () => {} },
  sign: () => {}, way: async () => { f.steps.push("gate"); if (f.down) throw Error("no tunnel"); return "192.0.2.1"; },
  files: "/snark", again: 0, calls: [], isAddressEqual: (a, b) => a === b, getAddress: a => a, USD: usd,
  parseEther: x => BigInt(x) * 10n**18n, CREATE_FEE: fee,
  newLaunchOrder: () => ({ action: "create" }),
};
const setup = async () => {
  const state = { root: 0n, depth: 8n, creator: who, quoteToken: usd, ticket: config.ticket, joinDeadline: 5n,
    now: 10n, backDeadline: 200n, list: 8n, peopleNeeded: 3n, backers: 0n, creatorSeated: false, launched: false, mine: 0n };
  const saved = new Map(), steps = [];
  const storage = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)), removeItem: k => saved.delete(k) };
  for (const name of ["sessionStorage", "localStorage"]) Object.defineProperty(globalThis, name, { value: storage, configurable: true });
  const view = { account: who, state: async () => state, ours: async () => true, exists: async () => false,
    proofDepth: async () => state.depth, standing: async () => ({ entry: 701n }), predict: async () => launch, rehearse: async () => ({ launcher: launch, gas: 600_000n }) };
  const client = {
    view(a) { assert.equal(a, who); return view; },
    async check(a) { assert.equal(a, who); steps.push("chain"); if (f.badChain) throw Error("wrong chain"); },
    async join(a, id) { assert.equal(a, who); assert.equal(id.commitment, 701n); steps.push("join"); },
    async proofFor(id, address, target, root) {
      assert.equal(id.commitment, 701n); assert.deepEqual([address, target, root], [who, launch, state.root]);
      return { mark: "1", points: Array(8).fill("2") };
    },
    async act(a, action, sign, record, review) {
      f.whileSigning?.();
      await review?.();
      assert.equal(a, who);
      assert.equal(sign, globalThis.routeTest.sign);
      steps.push(action.action);
      if (action.action !== "create") assert.equal(action.launch, launch);
      if (action.action === "first") assert.equal(action.amount, String(config.ticket));
      record({ action: action.action, hash: "0x" + "0".repeat(64) });
    },
  };
  f = { state, saved, steps, view, client, fields: {} };
  return (await import("../site/creator-entry.ts")).connectCreator;
};
test("an unavailable tunnel or wrong chain stops before any wallet action", async () => {
  const open = await setup();
  f.down = true;
  await assert.rejects(open(), /no tunnel/);
  assert.deepEqual(f.steps, ["gate"]);
  assert.ok(f.forgot);
  f.down = false;
  f.badChain = true;
  await assert.rejects(open(), /wrong chain/);
  assert.deepEqual(f.steps, ["gate", "gate", "chain"]);
});
test("creator joins, creates, freezes, takes first seat and collects or recovers without the demo", async () => {
  const open = await setup(), app = await open();
  await app.join();
  let hash;
  await app.create(config, fee, h => { hash = h; }, launch);
  assert.equal(hash, "0x" + "0".repeat(64));
  await app.freeze(launch);
  f.state.root = 12n;
  const resumed = await open();
  await resumed.first(launch, f.state);
  f.state.creatorSeated = true;
  f.state.mine = 1n;
  f.state.launched = true;
  await resumed.claim(launch);
  f.state.launched = false;
  f.state.now = 201n;
  await resumed.refund(launch);
  assert.deepEqual(f.steps, ["gate", "chain", "join", "create", "freeze", "gate", "chain", "first", "claim", "refund"]);
});
test("wrong creator, wrong asset, fee change and stale sale states do not reach signing", async () => {
  const app = await (await setup())();
  await assert.rejects(app.create(config, fee + 1n, () => {}, launch));
  await assert.rejects(app.create({ ...config, quoteToken: who }, fee, () => {}, launch));
  f.state.creator = launch;
  await assert.rejects(app.freeze(launch));
  f.state.creator = who;
  await assert.rejects(app.first(launch, f.state));
  await assert.rejects(app.claim(launch));
  await assert.rejects(app.refund(launch));
  f.state.root = 5n;
  await assert.rejects(app.freeze(launch));
  f.state.quoteToken = launch;
  await assert.rejects(app.first(launch, f.state));
  f.view.ours = async () => false;
  await assert.rejects(app.freeze(launch));
  assert.deepEqual(f.steps, ["gate", "chain"]);
});

test("a stale preview, lost membership, unsupported list or fee change stops before a send", async () => {
  const app = await (await setup())();
  const create = (shown = launch) => app.create(config, fee, () => {}, shown);
  await assert.rejects(create(who), /address changed/);
  f.view.rehearse = async () => ({ launcher: launch, gas: 800_001n });
  await assert.rejects(create(), /gas limit/);
  f.view.rehearse = async () => ({ launcher: launch, gas: 795_000n });
  f.view.standing = async () => ({ entry: 702n });
  await assert.rejects(create(), /Join/);
  f.view.standing = async () => ({ entry: 701n });
  f.state.depth = 11n;
  await assert.rejects(app.freeze(launch), /depth/);
  await assert.rejects(create(), /depth/);
  f.state.depth = 3n;
  await assert.rejects(app.freeze(launch), /depth/);
  f.state.depth = 8n;
  f.whileSigning = () => { f.view.exists = async () => true; };
  await assert.rejects(create(), /address changed/);
  f.whileSigning = () => { f.state.root = 7n; };
  await assert.rejects(app.freeze(launch), /frozen/);
  f.whileSigning = () => { f.state.now = f.state.backDeadline; };
  await assert.rejects(app.first(launch, f.state), /payment window/);
  assert.deepEqual(f.steps, ["gate", "chain"]);
});
test("a corrupt membership or disabled storage stops before sending", async () => {
  const open = await setup();
  const key = "headcount-creator-v1-" + who;
  f.saved.set(key, JSON.stringify({ secret: "bad", receipts: [] }));
  await assert.rejects(open(), /storage/);
  assert.equal(JSON.parse(f.saved.get(key)).secret, "bad");
  f.saved.delete(key);
  const set = localStorage.setItem;
  localStorage.setItem = (k, v) => { if (k === key) throw Error("storage"); set(k, v); };
  await assert.rejects(open(), /storage/);
  assert.deepEqual(f.steps, ["gate", "chain", "gate", "chain"]);
});

test("an active list over 256 still works with a supported tree depth", async () => {
  const app = await (await setup())();
  f.state.list = 500n;
  f.state.depth = 10n;
  await app.freeze(launch);
  assert.deepEqual(f.steps, ["gate", "chain", "freeze"]);
  f.state.root = 1n;
  f.state.depth = 11n;
  await assert.rejects(app.first(launch, f.state), /depth/);
});
