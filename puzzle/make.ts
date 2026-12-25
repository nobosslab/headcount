// Makes one launch for the puzzle: node puzzle/make.ts flap|openfour NUMBER PUBLIC_DIR SECRET_DIR [NODE]
// It runs the code of our two live pages (site/flap.ts, site/live.ts) step by step as the page does, only from a terminal and without the
// mixnet: four new people join together, then four new wallets pay together, in an order drawn by lot. PUBLIC_DIR gets every transaction
// of the launch as it was signed, in the order of the chain. SECRET_DIR gets the four secrets, which are the answer.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { http, keccak256, type Hex, type Transport } from "viem";
import { Identity } from "@semaphore-protocol/identity";
import { flap, mineSalt } from "../site/flap.ts";
import { inField, live, playedPerson, prove, proveTwice, shuffle, TAP, type Person } from "../site/live.ts";

const [door, number, open, secret, node = "https://bsc-testnet-rpc.publicnode.com"] = process.argv.slice(2) as [string, string, string, string, string?];
if (!["flap", "openfour"].includes(door) || !/^\d+$/.test(number) || !open || !secret) throw Error("node puzzle/make.ts flap|openfour NUMBER PUBLIC_DIR SECRET_DIR [NODE]");
const place = JSON.parse(readFileSync(new URL("../site/place.json", import.meta.url), "utf8")), files = new URL("../site/snark", import.meta.url).pathname;
const sent = new Set<Hex>();
const noting: Transport = (options) => {
  const t = http(node)(options);
  return { ...t, request: (async (a: { method: string; params?: Hex[] }) => { if (a.method === "eth_sendRawTransaction") sent.add(a.params![0]!); return t.request(a as any); }) as typeof t.request };
};
const flapGame = flap(place, noting, 1500, files), four = live(place, noting, 1500, files), game = door === "flap" ? flapGame : four, name = `${String(number).padStart(2, "0")}-${door}`;
for (const w of [open, secret]) mkdirSync(w, { recursive: true });

const people = shuffle(Array.from({ length: 4 }, (): Person => ({ id: new Identity(), wallet: game.wallet() }))), creator = game.wallet();
// Before anything is sent: a launch that stops halfway leaves nobody's money anywhere, but its secrets are kept all the same.
writeFileSync(`${secret}/${name}.json`, JSON.stringify(people.map((p) => p.id.export()).sort(), null, 1), { mode: 0o600, flag: "wx" });
console.log(name, "joining"); await game.joinAll(people);
const buyers = shuffle(people.map((p): Person => ({ id: Identity.import(p.id.export()), wallet: game.wallet() }))), them = buyers.map((b) => b.wallet);
console.log(name, "opening");
let contract: Hex;
if (door === "flap") {
  const launch = await flapGame.open(creator, await mineSalt(), them); contract = launch.launcher;
  const face = await prove(playedPerson(0), launch.group, creator.address, contract, files), proofs = await proveTwice(buyers, launch.group, contract, files);
  await flapGame.back(launch, face, creator, "creator");
  const { token } = await flapGame.backAll(launch, them, proofs.map(([own]) => own));
  if (!token) throw Error("the fifth ticket did not launch the token");
  await Promise.all(them.map((w) => flapGame.claim(launch, w)));
} else {
  const launch = await four.open(creator, them); contract = launch.token;
  const face = await prove(playedPerson(0), launch.group, creator.address, contract, files), proofs = await proveTwice(buyers, launch.group, contract, files);
  if ("refused" in await four.sit(launch, face, creator)) throw Error("the contract refused the creator");
  const { launched } = await four.sitAll(launch, them, proofs.map(([own]) => inField(own)));
  if (!launched) throw Error("the fifth purchase did not sell it out");
}
await game.giveBack([creator, ...them]);
const raws = [...sent], look = () => Promise.all(raws.map(async (raw) => ({ raw, r: await game.pub.getTransactionReceipt({ hash: keccak256(raw) }).catch(() => null) })));
let found = await look();
for (let i = 0; i < 8 && found.some((f) => !f.r); i++) { await game.nap(3000); found = await look(); } // what is left goes home in the last blocks
const transactions = found.filter((f) => f.r).map(({ raw, r }) => ({ block: Number(r!.blockNumber), index: r!.transactionIndex, raw })).sort((a, b) => a.block - b.block || a.index - b.index);
writeFileSync(`${open}/${name}.json`, JSON.stringify({ launch: Number(number), door, contract, tap: TAP.address, transactions }, null, 1) + "\n", { flag: "wx" });
console.log(name, contract, transactions.length, "transactions,", raws.length - transactions.length, "sent but in no block");
process.exit(0);
