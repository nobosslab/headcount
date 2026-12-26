// Own-wallet check on a temporary Anvil copy of chain 97 only. No Nym or external payments here.
// Start Anvil with --fork-url https://bsc-testnet-rpc.publicnode.com --hardfork cancun
// Run node script/buyer-check.ts http://127.0.0.1:8545 after fetching site/snark (see script/site.sh).
import assert from "node:assert/strict";
import { Identity } from "@semaphore-protocol/identity";
import { http, parseEther, toHex, type Hex } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { buyer, distinct, type Sign, type Receipt } from "../site/buyer.ts";
import { CHANGE, TAP } from "../site/live.ts";
import { signOrder } from "../site/orders.ts";

const url = process.argv[2]!;
if (!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(url)) throw Error("Use a local fork");
async function rpc(method: string, params: any[] = []) {
  const r = await (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json() as any;
  if (r.error) throw Error(r.error.message);
  return r.result;
}
if (!/anvil/i.test(await rpc("web3_clientVersion")) || Number(await rpc("eth_chainId")) !== 97) throw Error("Use an Anvil fork of BNB testnet");
const a = privateKeyToAccount(generatePrivateKey()), id = new Identity();
const flow = buyer(http(url, { retryCount: 0 }), "site/snark", console.log, 100);
const fund = async (address: Hex, amount: bigint) => rpc("anvil_setBalance", [address, toHex(amount)]);
const verified: Receipt[] = [], save = (r: Receipt) => verified.push(r);
const first: Sign = (o) => signOrder(o, a);
assert.throws(() => distinct(a.address, a.address));
assert.throws(() => distinct(a.address, TAP.address));
await assert.rejects(flow.check(a.address, 1n), /Fund it separately/);
await fund(a.address, CHANGE.join);
await fund(TAP.address, 0n);
await flow.join(a.address, id, first, save);
await flow.join(a.address, id, async () => { throw Error("unexpected repeat"); }, save);
assert.equal(verified.length, 3);
await assert.rejects(flow.join(a.address, new Identity(), first, save), /different entry/);
await fund(TAP.address, parseEther("0.02"));
for (const kind of ["four", "flap"] as const) {
  const b = privateKeyToAccount(generatePrivateKey());
  await fund(b.address, CHANGE[kind === "flap" ? "lastTicket" : "last"]);
  const other: Sign = (o) => signOrder(o, b), target = await flow.start(kind);
  const state = () => flow.inspect(target, b.address);
  assert.equal((await state()).step, kind);
  const snapshot = await rpc("evm_snapshot");
  await fund(TAP.address, 0n);
  await assert.rejects(flow.next(target, b.address, id, first, save), /do not match/);
  const receipt = await flow.next(target, b.address, id, other, save);
  assert.equal((await rpc("eth_getTransactionByHash", [receipt.hash])).from, b.address.toLowerCase());
  if (kind === "flap") {
    assert.equal((await state()).step, "claim");
    await flow.next(target, b.address, id, other, save);
  }
  const done = await state();
  assert.equal(done.step, "done");
  assert.ok(done.held > 0n);
  assert.equal(done.count, 5);
  await assert.rejects(flow.next(target, b.address, id, other, save), /not taking/);
  console.log("OK", kind, done.count, "seats", done.held, "in B, zero tap balance for personal transactions");
  await rpc("evm_revert", [snapshot]);
}
console.log("PASS. Join, resume, wrong account, both self-paid launches and claim.");
process.exit(0);
