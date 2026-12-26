// No network. node --test script/orders.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseEther, parseTransaction } from "viem";
import { plan, signOrder, verifyOrder, type Order } from "../site/orders.ts";
import { CHANGE, DEPOSIT, GAS_PRICE, RAISE, USD } from "../site/live.ts";

const a = privateKeyToAccount(generatePrivateKey()), b = privateKeyToAccount(generatePrivateKey());
const order: Order = { chain: 97, address: a.address, nonce: 8, action: "join", card: "21", commitment: "2415" };
const buy: Order = { ...order, action: "flap", launch: b.address, amount: parseEther("400").toString(), mark: "3", points: Array(8).fill("2") };
for (const action of ["card", "join", "admit", "flap", "four", "claim", "refund"] as const) test(action + " round trip on chain 97", async () => {
  const request = { ...buy, action }, details = plan(request);
  const bytes = await signOrder(request, a);
  assert.equal(bytes.length, ["flap", "four"].includes(action) ? 3 : action === "join" ? 2 : 1);
  assert.deepEqual(await verifyOrder(request, bytes), bytes);
  for (const [i, raw] of bytes.entries()) {
    const tx = parseTransaction(raw);
    assert.deepEqual([tx.chainId, tx.gasPrice, tx.nonce, tx.value ?? 0n], [97, GAS_PRICE, 8 + i, action === "join" && i === 0 ? DEPOSIT : 0n]);
    if (bytes.length === 3 && i < 2) assert.equal(tx.to?.toLowerCase(), USD.toLowerCase());
  }
  if (action === "flap") assert.ok(details.total + plan({ ...buy, action: "claim" }).total <= CHANGE.lastTicket);
  if (action === "four") assert.ok(details.total <= CHANGE.last);
  if (action === "join") assert.ok(details.total + plan({ ...order, action: "card" }).total <= CHANGE.join);
});
test("reject another signer, chain, nonce, amount, order and incomplete reply", async () => {
  const bytes = await signOrder(buy, a);
  await assert.rejects(signOrder(buy, b));
  await assert.rejects(verifyOrder({ ...buy, address: b.address }, bytes));
  await assert.rejects(verifyOrder({ ...buy, nonce: 7 }, bytes));
  await assert.rejects(verifyOrder({ ...buy, amount: "12" }, bytes));
  await assert.rejects(verifyOrder(buy, bytes.slice(0, 2)));
  await assert.rejects(verifyOrder(buy, [...bytes].reverse()));
  await assert.rejects(verifyOrder(buy, await Promise.all(plan(buy).steps.map((tx) => a.signTransaction({ ...tx, chainId: 56 })))));
});
test("reject malformed or excessive orders before signing", async () => {
  for (const bad of [{ chain: 56 }, { action: "sendTransaction" }, { amount: String(RAISE + 1n) }, { amount: "-12" }, { mark: "ff" }, { points: [] }, { launch: "0x" }, { address: "bad" }, { nonce: 0.1 }])
    assert.throws(() => plan({ ...buy, ...bad } as Order));
});
