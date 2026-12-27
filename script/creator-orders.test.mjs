// Run the actual order planner without a key, ABI implementation or network.
// The encoder double records exactly which contract, method and arguments it gets.
// The separate codec test uses the real pinned encoder in the review job.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const stub = "data:text/javascript," + encodeURIComponent(`
export const encodeAbiParameters = (abi, args) => ({ abi, args });
export const encodeFunctionData = ({ functionName, args }) => ({ functionName, args });
export const parseAbi = x => x, isAddressEqual = (a,b) => a.toLowerCase() === b.toLowerCase(), getAddress = a => a;
export const zeroAddress = "0x" + "0".repeat(40);
export const formatEther = x => String(x / 10n**18n);
export const parseEther = x => { const [i,f=""] = x.split("."); return BigInt(i + f.padEnd(18,"0")); };
export const PORTAL = "0x" + "8".repeat(40);
export const tokenAt = salt => "0x" + "1".repeat(36) + (salt.endsWith("a") ? "7777" : "0000");
export const keccak256 = () => "seal", parseTransaction = null, recoverTransactionAddress = null, serializeTransaction = null;
`);
registerHooks({resolve(name, ctx, next) {
  if (name === "viem" || name === "./salt.ts") return { shortCircuit: true, url: stub };
  if (!/^(node:|file:|\.\.?\/)/.test(name)) throw Error("Unexpected dependency");
  return next(name, ctx);
}});
const { plan, newLaunchOrder, CREATE_FEE } = await import("../site/orders.ts");
const { default: contracts } = await import("../site/place.json", { with: { type: "json" } });
const unit = 10n**18n, usd = "0x190C989D5665a0e404B444b53CAE9AbCfb600157", zero = "0x" + "0".repeat(40);
const primary = { chain: 97, address: "0x" + "1".repeat(40), nonce: 3 };
const launch = "0x" + "2".repeat(40);
const config = { name: "Test", symbol: "TRY", meta: "details", salt: "0x" + "a".repeat(64), quoteToken: usd,
  people: 3n, ticket: 550n*unit, joinSeconds: 0n, backSeconds: 3600n };
const fee = 5_000_000_000_000_000n;
const create = () => ({ ...primary, ...newLaunchOrder(config, fee) });
const first = { ...primary, action: "first", launch, amount: String(config.ticket), mark: "1", points: Array(8).fill("2") };
test("the creation order fixes the Portal, factory, fee, terms, nonce and value", () => {
  assert.equal(CREATE_FEE, fee);
  const order = JSON.parse(JSON.stringify(create()));
  const { text, steps, total } = plan({ ...order, data: "untrusted", to: launch, gas: 1n, value: 0n });
  assert.equal(steps.length, 1);
  const [tx] = steps;
  assert.equal(tx.data.functionName, "newLauncher");
  assert.equal(tx.to, "0x" + "8".repeat(40));
  assert.equal(tx.data.args[0], contracts.factory);
  assert.deepEqual(tx.data.args[1].args, [config]);
  assert.equal(tx.value, fee);
  assert.equal(tx.nonce, 3);
  assert.equal(tx.chainId, 97);
  assert.equal(total, 5_080_000_000_000_000n);
  for (const word of ["3 tickets", "550", "details", "3600", "0.005", contracts.factory, tx.to]) assert.ok(text.includes(word), word);
});
test("unsupported assets, fee changes, ambiguous names, invalid salts and unsafe terms stop", () => {
  const valid = create();
  assert.throws(() => newLaunchOrder({ ...config, quoteToken: zero }, fee));
  assert.throws(() => newLaunchOrder(config, fee + 1n));
  for (const change of [{name:""}, {name:" x"}, {name:"x\nmore"}, {name:"€".repeat(22)}, {name:"x\u202e"}, {symbol:"a".repeat(17)},
    {meta:"m".repeat(257)}, {salt:"0x" + "1".repeat(64)}, {salt:"0x1234"}, {people:"2"}, {people:"129"},
    {ticket:String(549n*unit)}, {ticket:String(2000n*unit + 1n)}, {ticket:"-1"}, {ticket:"01"}, {joinSeconds:"-1"},
    {joinSeconds:"2592001"}, {backSeconds:"0"}, {backSeconds:"2592001"}])
    assert.throws(() => plan({ ...valid, terms: { ...valid.terms, ...change } }), JSON.stringify(change));
  for (const change of [{chain:56}, {nonce:-1}, {nonce:0.1}, {action:"send"}, {terms:null}, {address:zero}])
    assert.throws(() => plan({ ...valid, ...change }));
});
test("only bounded, consecutive test-dollar calls go into the creator’s public ticket", () => {
  const { steps, total } = plan(first);
  assert.deepEqual(steps.map(t => [t.nonce, t.to, t.data.functionName, t.value]), [
    [3, usd, "mint", 0n], [4, usd, "approve", 0n], [5, launch, "backAsCreator", 0n],
  ]);
  assert.deepEqual(steps[0].data.args, [primary.address, config.ticket]);
  assert.deepEqual(steps[1].data.args, [launch, config.ticket]);
  assert.deepEqual(steps[2].data.args, [1n, Array(8).fill(2n)]);
  assert.equal(total, 71_000_000_000_000n);
  for (const change of [{launch:zero}, {amount:"0"}, {amount:String(2001n*unit)}, {mark:"0"}, {points:Array(7).fill("1")}])
    assert.throws(() => plan({ ...first, ...change }));
});
test("one complete creator path has six approvals, nine transactions and a bound of 0.00528 test BNB", () => {
  const orders = [ {action:"card"}, {action:"join", card:"1", commitment:"2"}, create(), {action:"freeze", launch}, first ];
  for (const action of ["refund", "claim"]) {
    const p = [...orders, {action, launch}].map(o => plan({ ...primary, ...o }));
    assert.equal(p.length, 6);
    assert.equal(p.flatMap(o => o.steps).length, 9);
    assert.equal(p[3].steps[0].data.functionName, "open");
    assert.deepEqual(p[5].steps[0].data.args, [primary.address]);
    assert.equal(p.reduce((acc, o) => acc + o.total, 0n), 5_280_000_000_000_000n);
  }
});
