// Keeps one finished Flap launch for the page: node script/flap-last.ts [launch]
// Without an argument the last one of the past hour, read from the chain. "launch" takes ours of December 22 from testnet.json.
import { readFileSync, writeFileSync } from "node:fs";
import { getAddress, http, type Hex } from "viem";
import { flap, type Finished } from "../site/flap.ts";
const load = (p: string) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
// The first node keeps old receipts, the second answers for events.
const old = process.argv[2] === "launch", s = load("site/testnet.json");
const game = flap(load("site/place.json"), http(old ? "https://bsc-testnet.bnbchain.org" : "https://bsc-testnet-rpc.publicnode.com"));
async function first(): Promise<Finished> {
  const receipts = await Promise.all([0, 1, 2, 3, 4].map((i) => game.pub.getTransactionReceipt({ hash: s[`back ${i}`].hash as Hex })));
  const { timestamp } = await game.pub.getBlock({ blockNumber: receipts[4]!.blockNumber });
  return { launcher: s.create.address, token: s["back 4"].address, time: Number(timestamp), onList: 12, tickets: receipts.map((r) => ({ wallet: getAddress(r.from), hash: r.transactionHash })) };
}
const f = old ? await first() : await game.last();
const now = await game.look(f);
if (!now.launched || now.backers !== f.tickets.length) throw Error("The chain says something else");
writeFileSync(new URL("../site/flap-last.json", import.meta.url), JSON.stringify(f, null, 1) + "\n");
console.log(f);
