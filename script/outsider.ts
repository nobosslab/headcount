// What somebody who knows only the chain can tell about the four people of a played launch:
//   node script/outsider.ts JOINED,JOINED,JOINED,JOINED PAID,PAID,PAID,PAID [NODE]     the transactions the page links at its end
// It collects everything these eight wallets sent and got around the visit, and looks for anything that tells one of the four apart.
// script/visit.mjs does the same after each visit and fails when something differs.
import { formatEther, type Hex } from "viem";

type Tx = { hash: Hex; from: Hex; to: Hex; value: Hex; gas: Hex; gasPrice: Hex; nonce: Hex; input: Hex; blockNumber: Hex; transactionIndex: Hex };
const LOOK = 90; // blocks before and after, 40 seconds each way

export async function outsider(joined: Hex[], paid: Hex[], node = "https://bsc-testnet-rpc.publicnode.com") {
  const ask = async (calls: [string, unknown[]][]) => {
    const all = await (await fetch(node, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))) })).json() as { id: number; result: any }[];
    return calls.map((_, id) => all.find((x) => x.id === id)?.result);
  };
  const links = await ask([...joined, ...paid].map((h) => ["eth_getTransactionByHash", [h]])) as Tx[], halves = [links.slice(0, joined.length), links.slice(joined.length)].map((h) => h.map((t) => t.from));
  const at = links.map((t) => Number(t.blockNumber)), first = Math.min(...at) - LOOK, last = Math.min(Math.max(...at) + LOOK, Number((await ask([["eth_blockNumber", []]]))[0])), blocks: any[] = [];
  for (let n = first; n <= last; n += 40) blocks.push(...await ask(Array.from({ length: Math.min(40, last - n + 1) }, (_, i) => ["eth_getBlockByNumber", [`0x${(n + i).toString(16)}`, true]])));
  const time = new Map(blocks.map((b) => [Number(b.number), Number(b.timestamp)])), all = blocks.flatMap((b) => b.transactions as Tx[]), four = new Set(halves.flat());
  /** Everything one wallet did and got. Addresses of the wallets themselves and the amounts left at the end are not compared. */
  const story = (w: Hex) => all.filter((t) => t.from === w || t.to === w).map((t) => ({ t, says: [t.to === w ? `from ${t.from}` : `to ${t.to}`, t.input.slice(0, 10), `${(t.input.length - 2) / 2} bytes`, `gas ${Number(t.gas)}`, `price ${Number(t.gasPrice)}`, `number ${t.to === w ? "" : Number(t.nonce)}`,
    t.from === w && t.input === "0x" ? "what is left" : `${formatEther(BigInt(t.value))} BNB`].join(", ") }));
  const order = (t: Tx) => Number(t.blockNumber) * 1000 + Number(t.transactionIndex);
  const seen = halves.map((h) => h.map((wallet) => ({ wallet, story: story(wallet) }))), differs: string[] = [];
  for (const [i, half] of seen.entries()) for (const { wallet, story } of half) if (story.map((s) => s.says).join("\n") !== half[0]!.story.map((s) => s.says).join("\n")) differs.push(`${wallet} did something else than ${half[0]!.wallet} when ${i ? "paying" : "joining"}`);
  const direct = all.filter((t) => four.has(t.from) && four.has(t.to));
  if (direct.length) differs.push(`${direct.length} payments among the wallets themselves`);
  const payers = [...new Set(seen.flat().map((s) => s.story.find((x) => x.t.to === s.wallet)?.t.from))];
  const steps = seen.map((half) => half[0]!.story.map(({ says }, i) => {
    const same = half.flatMap((s) => s.story[i]?.t ?? []), places = same.map(order), sorted = [...places].sort((a, b) => a - b);
    return { what: says, blocks: [...new Set(same.map((t) => Number(t.blockNumber)))], order: places.map((p) => sorted.indexOf(p) + 1) };
  }));
  return { differs, payers, steps, apart: time.get(Math.min(...at.slice(joined.length)))! - time.get(Math.max(...at.slice(0, joined.length)))! };
}
if (import.meta.main) {
  const [joined, paid, node] = process.argv.slice(2), r = await outsider(joined!.split(",") as Hex[], paid!.split(",") as Hex[], node);
  for (const [i, half] of r.steps.entries()) { console.log(i ? "\nThe four who paid" : "The four who joined"); for (const s of half) console.log(` ${s.what}\n   order in the chain ${s.order.join(" ")}, blocks ${s.blocks.join(" ")}`); }
  console.log(`\nPaid by: ${r.payers.join(", ")}. From the last who joined to the first who paid: ${r.apart} seconds.`);
  console.log(r.differs.length ? `TELLS ONE APART: ${r.differs.join("; ")}` : "Nothing tells one of the four from another, only that the eight wallets belong together.");
  process.exit(r.differs.length ? 1 : 0);
}
