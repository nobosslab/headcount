// node --test script/receipts.test.ts. Uses only public events from the test network.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import archive from "../site/flap-receipts.json" with { type: "json" };
const { record, receipts: archived } = archive;
import { checkTickets, readTickets } from "../site/receipts.ts";

test("the fifth distinct ticket and Flap's token appear in the same receipt", () => {
  const result = checkTickets(record, archived);
  assert.equal(result.block, 0x8f9da3b);
  assert.equal(result.marks, 5);
  assert.equal(result.pool, "0x712e6124a6e8e13d9b8ed231ec26c48965ff975a");
  assert.equal(result.quote, 2000n * 10n ** 18n);
});
for (const [name, change] of Object.entries({
  reverted: (a) => { a[2].status = "0x0"; },
  missing: (a) => { a.pop(); },
  order: (a) => { a[1].transactionIndex = "0x9"; },
  copied: (a) => { a[2].logs[0].data = a[1].logs[0].data; },
  sender: (a) => { a[3].from = a[2].from; },
  number: (a) => { a[2].logs[0].topics[1] = a[1].logs[0].topics[1]; },
  emitter: (a) => { a[0].logs[0].address = a[0].from; },
  otherToken: (a) => { a[4].logs.at(-1).topics[1] = a[4].logs[0].topics[2]; },
  otherPortalEvent: (a) => { a[4].logs[4].topics[0] = a[4].logs[2].topics[0]; },
  differentLauncher: (a) => { a[4].logs[4].data = a[4].logs[4].data.replace(record.launcher.slice(2).toLowerCase(), "d".repeat(40)); },
  noPortal: (a) => { a[4].logs = [a[4].logs[0], a[4].logs.at(-1)]; },
  differentBlock: (a) => { a[3].blockHash = a[0].blockHash; },
  removed: (a) => { a[4].logs.at(-1).removed = true; },
  duplicate: (a) => { a[0].logs.push(a[0].logs[0]); },
} as Record<string, (a: any[]) => void>)) {
  test("does not accept " + name, () => {
    const a = structuredClone(archived);
    change(a);
    assert.throws(() => checkTickets(record, a));
  });
}
test("a node may reorder its replies but must name the right chain and each receipt", async () => {
  const replies: any[] = archived.map((r, i) => ({ id: i + 1, result: r }));
  replies.unshift({ id: 0, result: "0x61" });
  const reply = async () => Response.json([...replies].reverse());
  assert.equal(checkTickets(record, await readTickets(record, reply)).marks, 5);
  replies[0].result = "0x38";
  await assert.rejects(readTickets(record, reply));
  replies[0].result = "0x61";
  replies[1].result = null;
  await assert.rejects(readTickets(record, reply));
});
