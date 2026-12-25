// Seals the secrets: node seal.mjs SECRET_DIR DIR TIME      TIME like 2027-01-08T18:30:00Z. Writes DIR/sealed.json, which nobody can open before.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mainnetClient, roundAt, timelockEncrypt } from "tlock-js";
import { launches, solve } from "./puzzle.mjs";
const [from, dir, time] = process.argv.slice(2), client = mainnetClient(), info = await client.chain().info(), round = roundAt(Date.parse(time), info);
const secrets = Object.fromEntries(readdirSync(from).filter((f) => f.endsWith(".json")).sort().map((f) => [Number(f.slice(0, 2)), JSON.parse(readFileSync(`${from}/${f}`, "utf8"))]));
const games = await launches(`${dir}/launches`);
for (const g of games) if (!solve(g, secrets[g.launch] ?? [])) throw Error(`launch ${g.launch}: the secrets do not fit`);
if (Object.keys(secrets).length !== games.length) throw Error("a secret without a launch");
const opens = new Date((info.genesis_time + (round - 1) * info.period) * 1000).toISOString();
writeFileSync(`${dir}/sealed.json`, JSON.stringify({ drand: info.hash, round, opens, text: await timelockEncrypt(round, Buffer.from(JSON.stringify(secrets)), client) }, null, 1) + "\n");
console.log(games.length, "launches sealed until", opens, "round", round);
