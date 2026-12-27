// Exercise the real Nym queue, transport wrapper and signed-order pipeline together.
// Throw instead of using a socket. The test substitutes inert chain, identity, ABI,
// signer and tunnel primitives. No package is executed and no key is generated.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const stub = "data:text/javascript," + encodeURIComponent(`
export const { custom, keccak256, setupMixTunnel, disconnectMixTunnel, mixFetch,
  parseAbi, parseEventLogs, formatEther, isAddressEqual, Identity, creator, flap, mineSalt,
  frozenList, live, playedPerson, prove, seal, seatsAbi, TAP, USD, usdAbi, vaultAbi,
  plan, verifyOrder } = globalThis.reviewTransport;
`);
registerHooks({resolve(name, ctx, next) {
  if (["viem", "@nymproject/mix-fetch", "@semaphore-protocol/identity", "./create.ts", "./flap.ts", "./live.ts", "./orders.ts"].includes(name))
    return { shortCircuit: true, url: stub };
  if (!/^(node:|file:|\.\.?\/)/.test(name)) throw Error("Unexpected dependency");
  return next(name, ctx);
}});
const id = x => x, who = "0x" + "1".repeat(40), launch = "0x" + "2".repeat(40);
const action = { action: "freeze", launch };
let f, read;
globalThis.fetch = () => { throw Error("A direct request was attempted"); };
const answer = ({ method, id }) => {
  f.requests.push(method);
  const values = { eth_chainId: f.chain, eth_getBalance: 30, eth_call: "view",
    eth_getTransactionReceipt: "success", eth_sendRawTransaction: f.result };
  if (method === "eth_sendRawTransaction" && f.reject) return { id, error: { code: 10, message: "rejected" } };
  return { id, result: values[method] };
};
globalThis.reviewTransport = {
  custom: c => c, keccak256: s => s + "-hash", parseAbi: id, formatEther: String, isAddressEqual: (a,b) => a === b,
  TAP: { address: launch },
  async setupMixTunnel() { f.open++; if (f.down) throw Error("No mixnet"); },
  async mixFetch(url, options) {
    if (url.includes("ipify")) return { json: async () => ({ ip: "192.0.2.3" }) };
    assert.equal(url, f.url);
    const input = JSON.parse(options.body);
    f.trips++;
    const responses = [input].flat().map(x => x.method === "eth_getTransactionCount"
      ? { id:x.id, result: f.nonce + (x.params[1] === "pending" && f.pending ? 1 : 0) }
      : answer(x));
    return { json: async () => Array.isArray(input) ? responses.reverse() : responses[0] };
  },
  creator(provider) {
    read = provider.request;
    return { facts: async () => read({method:"eth_call"}), create: () => { throw Error("legacy wallet exposed"); } };
  },
  live: () => ({}), flap(_, transport) {
    const call = (method, ...params) => transport.request({ method, params });
    return { pub: {
      request: transport.request, getChainId: () => call("eth_chainId"),
      getTransactionCount: o => call("eth_getTransactionCount", o.address, o.blockTag),
      getBalance: async () => BigInt(await call("eth_getBalance")),
      sendRawTransaction: ({serializedTransaction}) => call("eth_sendRawTransaction", serializedTransaction),
    }, settled: hash => call("eth_getTransactionReceipt", hash) };
  },
  plan: () => ({ total: 15n }),
  verifyOrder: async (order, response) => {
    assert.equal(order.chain, 97);
    assert.deepEqual(response, ["test"]);
    return response;
  },
};
const { buyer } = await import("../site/buyer.ts");
let i = 0;
async function setup() {
  const net = await import("../site/net.ts?transport=" + ++i);
  f = { requests: [], trips: 0, open: 0, nonce: 3, chain: 97, url: net.RPC, result: "test-hash", recorded: [] };
  const client = buyer(net.buyerMixnet(), "", id);
  const act = (sign = async () => ["test"], review) => client.act(who, action, sign, r => f.recorded.push(r), review);
  return { client, net, act };
}
test("a missing tunnel produces no direct fallback or signed transaction", async () => {
  const { act } = await setup();
  f.down = true;
  await assert.rejects(act(), /No mixnet/);
  assert.deepEqual([f.trips, f.open, f.recorded.length], [0,1,0]);
});
test("the launcher views only read through the selected tunnel", async () => {
  const { client } = await setup();
  const view = client.view(who);
  assert.equal(await view.facts(), "view");
  assert.equal(view.create, undefined);
  for (const method of ["eth_sendTransaction", "eth_sendRawTransaction", "wallet_sendTransaction", "personal_sign", "eth_accounts"])
    await assert.rejects(read({method}), /only reads/);
  assert.deepEqual(f.requests, ["eth_call"]);
});
test("batch replies, refreshed nonce, raw submission and receipt all use one tunnel", async () => {
  const { act, net } = await setup();
  assert.equal(await net.exitAddress(), "192.0.2.3");
  const reply = await act(async o => { assert.equal(o.nonce, 3); return ["test"]; });
  assert.equal(reply.hash, "test-hash");
  assert.deepEqual(f.requests, ["eth_chainId","eth_getBalance","eth_chainId","eth_getBalance","eth_sendRawTransaction","eth_getTransactionReceipt"]);
  assert.deepEqual([f.open, f.trips, net.calls.length], [1,4,4]);
  assert.deepEqual(f.recorded, [{action:"freeze", hash:"test-hash"}]);
});
test("wrong chain, pending, changed nonce or stale terms cannot broadcast", async () => {
  const { act } = await setup();
  f.chain = 56;
  await assert.rejects(act(), /97/);
  f.chain = 97;
  f.pending = true;
  await assert.rejects(act(), /pending/);
  f.pending = false;
  await assert.rejects(act(async () => { f.nonce++; return ["test"]; }), /nonce/);
  await assert.rejects(act(undefined, async () => { throw Error("terms"); }), /terms/);
  assert.ok(!f.requests.includes("eth_sendRawTransaction"));
  assert.equal(f.recorded.length, 0);
});
test("a refused or mismatched submission never counts as a receipt", async () => {
  const { act } = await setup();
  f.result = "wrong-hash";
  await assert.rejects(act(), /hash/);
  f.reject = true;
  await assert.rejects(act(), /rejected/);
  assert.equal(f.recorded.length, 2); // signed, not confirmed
  assert.ok(!f.requests.includes("eth_getTransactionReceipt"));
});
