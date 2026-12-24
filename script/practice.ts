// Plays the website's practice round in the terminal and checks it. Nothing is sent to any chain.
//   node script/practice.ts          play with the preloaded slots of site/warm.json
//   node script/practice.ts --warm   play without them, then write that file again
import { readFileSync, writeFileSync } from "node:fs";
import { ON_LIST, PEOPLE, startRound } from "../site/round.ts";

const file = new URL("../site/warm.json", import.meta.url), collect = process.argv.includes("--warm");
let t = performance.now();
const start = t;
const lap = (s: string) => { console.log(`${String(Math.round(performance.now() - t)).padStart(6)} ms  ${s}`); t = performance.now(); };
const check = (ok: unknown, what: string) => { if (!ok) throw Error(`Failed: ${what}`); };

const round = await startRound(collect ? undefined : JSON.parse(readFileSync(file, "utf8")), lap);
for (let i = 0; i < ON_LIST; i++) await round.join(i);
lap(`${ON_LIST} people joined`);
await round.open();
await round.creatorBacks();
lap("list frozen, creator backed in public");
const refused = await round.back(0, round.people[0]!.wallet).then(() => "nothing", (e) => e.reason);
check(refused === "AlreadyBacked", `creator's second ticket was refused with ${refused}`);
lap("creator's second ticket refused");
for (let i = 1; i < PEOPLE; i++) await round.back(i);
check(await round.get("launched"), "launched");
lap("launched");
const shares = [round.people[0]!.verified, ...round.people.slice(1, PEOPLE).map((p) => p.wallet)];
for (const w of shares) check((await round.claim(w)) === 100_000n * 10n ** 18n, "equal share");
lap(`${shares.length} equal shares paid`);
console.log(`${Math.round(performance.now() - start)} ms in all, ${round.touched().length} slots read from the network after the preload`);

if (collect) {
  // Slots under a new salt or token change every time, so only what two rounds share is kept.
  const second = await startRound();
  for (let i = 0; i < ON_LIST; i++) await second.join(i);
  await second.open();
  await second.creatorBacks();
  for (let i = 1; i < PEOPLE; i++) await second.back(i);
  const has = new Set(second.touched().map((s) => s.join()));
  const slots = round.touched().filter((s) => has.has(s.join()));
  writeFileSync(file, JSON.stringify({ accounts: [...new Set(slots.map((s) => s[0]))], slots }));
  console.log(`site/warm.json: ${slots.length} slots`);
}
process.exit(0);
