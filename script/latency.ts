// The same steps of a live visit, once straight to the node and once through Nym's mixnet, on the public test network.
//   node script/latency.ts [ROUNDS]    writes nym/latency.json. The direct way exists only here, the page has none.
import { readFileSync, writeFileSync } from "node:fs";
import { http } from "viem";
import { Identity } from "@semaphore-protocol/identity";
import { Group } from "@semaphore-protocol/group";
import { live, playedPerson, seatProof, type Place } from "../site/live.ts";
import { calls, mixnet, openTunnel, RPC } from "../site/net.ts";

const rounds = Number(process.argv[2] ?? 1), place = JSON.parse(readFileSync("site/place.json", "utf8")) as Place;
const seen: Record<string, { direct: number[]; mixnet: number[] }> = {};
let requests = 0;
const ways = { direct: live(place, http(RPC, { batch: { wait: 10 }, retryCount: 0, onFetchRequest: () => { requests++; } }), 800), mixnet: live(place, mixnet(), 800) };
const start = performance.now();
await openTunnel();
const tunnel = Math.round(performance.now() - start);

async function visit(way: keyof typeof ways) {
  const game = ways[way];
  const timed = async <T>(what: string, f: () => Promise<T>) => {
    const t = performance.now(), r = await f(), ms = Math.round(performance.now() - t);
    (seen[what] ??= { direct: [], mixnet: [] })[way].push(ms);
    console.log(way.padEnd(8), what.padEnd(40), `${(ms / 1000).toFixed(1)} s`);
    return r;
  };
  const me = new Identity(), creator = game.wallet(), mine = game.wallet();
  await timed("Join the list", () => game.join(game.wallet(), me));
  await timed("Read the list from the chain", () => game.list());
  const launch = await timed("Create a launch and freeze the list", () => game.open(creator, [mine]));
  await timed("Creator's seat", () => game.sit(launch, playedPerson(0), creator));
  const seat = await timed("Prove and buy a seat", () => game.sit(launch, me, mine));
  if (!("hash" in seat)) throw Error("seat refused");
  const second = await timed("Second seat, refused", () => game.sit(launch, me, game.wallet(), true));
  if (!("refused" in second)) throw Error("second seat not refused");
}
// The first proof of each list size also downloads the circuit. That is not the network's time, so it is done before.
for (const size of [9, 17, 33, 65, 129, 257, 513]) await seatProof(playedPerson(0), new Group([playedPerson(0).commitment, ...Array.from({ length: size - 1 }, (_, i) => BigInt(i + 1))]), "0x01", "0x01");
for (let i = 0; i < rounds; i++) { await visit("direct"); await visit("mixnet"); } // one after the other, they share a tap
writeFileSync("nym/latency.json", JSON.stringify({ date: new Date().toISOString(), rounds, tunnelMs: tunnel, waitOnTheList: 15, requests: { direct: requests, mixnet: calls.length, failed: calls.filter((c) => !c.ok).length }, flows: seen }, null, 1));
process.exit(0);
