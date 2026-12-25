// Judges answers to the puzzle: node judge.mjs answer.json [answer.json ...]
//   node judge.mjs                    shows the twelve launches: who joined and who paid
//   node judge.mjs practice ANSWER    the same for the practice launch, whose seal is open already
// It opens sealed.json with drand's public signature for the round named in it. Before that moment nobody can: we have deleted our own copy.
import { readFileSync } from "node:fs";
import { HttpCachingChain, HttpChainClient, timelockDecrypt } from "tlock-js";
import { launches, PAIRS_TO_WIN, score, solve } from "./puzzle.mjs";
const words = process.argv.slice(2), practice = words[0] === "practice", dir = new URL(practice ? "./practice/" : "./", import.meta.url).pathname, files = practice ? words.slice(1) : words;
const games = await launches(`${dir}launches`);
if (!files.length) {
  for (const g of games) console.log(`\nLaunch ${g.launch} (${g.door}, ${g.contract})\n  joined ${g.joined.map((j) => j.wallet).join("\n         ")}\n  paid   ${g.paid.map((p) => p.wallet).join("\n         ")}`);
  process.exit();
}
const { round, opens, text } = JSON.parse(readFileSync(`${dir}sealed.json`, "utf8"));
if (Date.now() < Date.parse(opens)) { console.error(`The seal opens at ${opens} (round ${round} of drand's quicknet).`); process.exit(2); }
/** drand's quicknet, at any of its public addresses: the signature is checked against the network's key, so it does not matter who hands it out. */
const HASH = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971", KEY = "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a";
let secrets;
for (const at of ["https://api.drand.sh", "https://drand.cloudflare.com", "https://api2.drand.sh", "https://api3.drand.sh"]) {
  const opts = { disableBeaconVerification: false, noCache: false, chainVerificationParams: { chainHash: HASH, publicKey: KEY } };
  try { secrets = JSON.parse(await timelockDecrypt(text, new HttpChainClient(new HttpCachingChain(`${at}/${HASH}`, opts), opts))); break; } catch (e) { console.error(`${at}: ${e.message}`); }
}
if (!secrets) { console.error(`None of drand's public addresses gave round ${round}. Try again later, the round stays the same.`); process.exit(3); }
const truth = {};
for (const g of games) { truth[g.launch] = solve(g, secrets[g.launch] ?? []); if (!truth[g.launch]) console.log(`Launch ${g.launch}: our secrets do not fit. Everybody gets its four pairs.`); }
if (process.env.SHOW) console.log(JSON.stringify(truth, null, 1));
for (const f of files) {
  let answer; // as JSON.parse reads it; what is not an object counts nothing
  try { answer = JSON.parse(readFileSync(f, "utf8")); } catch (e) { console.log(`${f}: cannot be read (${e.message})`); continue; }
  const each = score(games, truth, answer), sum = each.reduce((a, b) => a + b, 0);
  console.log(`${f}: ${sum} of ${games.length * 4} pairs right (${each.join(" ")})${practice ? "" : sum >= PAIRS_TO_WIN ? "  VALID" : `  not valid, ${PAIRS_TO_WIN} are needed`}`);
}
