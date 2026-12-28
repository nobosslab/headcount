// node --test script/refunds.test.mjs (Node 24+). No wallet or network needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkRefunds, records } from "../site/refunds.ts";
const rows = JSON.parse(readFileSync(new URL("./refunds.json", import.meta.url), "utf8"));
test("the two ticket wallets receive 550 each after the recorded deadline", () => {
  assert.deepEqual(checkRefunds(rows), [2, 6]);
  const html = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
  for (const [hash] of records) assert.ok(html.includes('href="https://testnet.bscscan.com/tx/' + hash + '"'));
});
const cases = {
  "only one refund": r => r.pop(),
  "duplicated buyer": r => r[1] = r[2],
  "failed receipt": r => r[4].receipt.status = "0x0",
  "removed transfer": r => r[3].receipt.logs[0].removed = true,
  "wrong test token": r => r[3].receipt.logs[0].address = r[3].receipt.from,
  "return to the wrong ticket": r => r[3].receipt.logs[0].topics[2] = r[4].receipt.logs[0].topics[2],
  "payment in the wrong direction": r => r[1].receipt.logs[2].topics[2] = r[1].receipt.logs[2].topics[1],
  "only part of the ticket": r => r[3].receipt.logs[0].data = "0x" + "0".repeat(63) + "1",
  "payment instead of a refund": r => r[4].receipt.logs[1] = r[2].receipt.logs[0],
  "another transaction's log": r => r[2].receipt.logs[2].transactionHash = r[3].receipt.transactionHash,
  "no refund transaction in that block": r => r[3].block.transactions = [],
  "changed block time": r => r[3].block.timestamp = r[2].block.timestamp,
  "changed deadline": r => r[0].receipt.logs[0].data = "0x" + "0".repeat(256),
  "wrong ticket wallet": r => r[1].receipt.logs[0].topics[2] = r[2].receipt.logs[0].topics[2],
  "wrong refund amount in sale event": r => r[4].receipt.logs[1].data = "0x" + "0".repeat(64),
  "second transfer": r => r[3].receipt.logs.push(r[3].receipt.logs[0]),
  "missing event": r => r[1].receipt.logs.shift(),
};
for (const [name, change] of Object.entries(cases)) test("cannot confirm with " + name, () => {
  const copy = structuredClone(rows);
  change(copy);
  assert.throws(() => checkRefunds(copy));
});
