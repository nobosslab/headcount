// What a launch file says without any secret, and whether a secret fits it. No node and no network is needed: every transaction in the file
// is there as it was signed, so its signature names the wallet.
import { readdirSync, readFileSync } from "node:fs";
import { Identity } from "@semaphore-protocol/identity";
import { poseidon2 } from "poseidon-lite/poseidon2";
import { decodeAbiParameters, decodeFunctionData, encodeAbiParameters, keccak256, parseAbi, parseTransaction, recoverTransactionAddress, toHex } from "viem";

export const REGISTRY = "0x207b3ae2ec3f278bdec42fb8927b14671f412d48", CORE = "0xd403b49db27648c33d10dd3c8b36644b30a41672", PAIRS_TO_WIN = 36;
const abi = parseAbi(["function admit(uint256 tokenId, uint256 commitment)", "function back(address wallet, uint256 nullifier, uint256[8] points) payable", "function buy(address token, uint256 amount, uint256 maxQuotePayAmount, uint256 options, bytes proof) payable"]);
const low = (a) => a?.toLowerCase();

/** The four who joined with their public entry, and the four who paid with the public mark of whoever stands behind them, by address. */
export async function read(file) {
  const { launch, door, contract, tap, transactions } = JSON.parse(readFileSync(file, "utf8")), joined = [], all = [];
  for (const { raw } of transactions) {
    const t = parseTransaction(raw), from = low(await recoverTransactionAddress({ serializedTransaction: raw })), to = low(t.to);
    if (t.chainId !== 97) throw Error(`${file}: a transaction of another network`);
    if (to === REGISTRY && t.data) { try { const { functionName, args } = decodeFunctionData({ abi, data: t.data }); if (functionName === "admit") joined.push({ wallet: from, entry: args[1] }); } catch {} }
    if (door === "flap" && to === low(contract)) { try { const { functionName, args } = decodeFunctionData({ abi, data: t.data }); if (functionName === "back") all.push({ wallet: from, mark: args[1] }); } catch {} }
    if (door === "openfour" && to === CORE) { try { const { functionName, args } = decodeFunctionData({ abi, data: t.data }); if (functionName === "buy" && low(args[0]) === low(contract)) all.push({ wallet: from, mark: decodeAbiParameters([{ type: "uint256" }, { type: "uint256[8]" }], args[4])[0] }); } catch {} }
  }
  // On OpenFour the creator buys first, face showing, with a mark that everybody can work out.
  const creator = new Identity("headcount test network, played person 0"), paid = all.filter((p) => p.mark !== mark(creator, contract)), by = (a, b) => (a.wallet < b.wallet ? -1 : 1);
  if (joined.length !== 4 || paid.length !== 4) throw Error(`${file}: ${joined.length} joined and ${paid.length} paid, it should be four and four`);
  return { launch, door, contract: low(contract), tap, joined: joined.sort(by), paid: paid.sort(by) };
}
/** Semaphore's mark of a person in one launch: the same person has the same mark, and nobody can work it out without the secret. */
export const mark = (id, contract) => poseidon2([BigInt(keccak256(toHex(BigInt(contract), { size: 32 }))) >> 8n, id.secretScalar]);
/** Who is who, from the four secrets. Nothing if they do not fit the launch. */
export function solve(game, secrets) {
  const pairs = {};
  for (const id of secrets.map((s) => Identity.import(s))) {
    const one = game.joined.find((j) => j.entry === id.commitment), other = game.paid.find((p) => p.mark === mark(id, game.contract));
    if (one && other) pairs[one.wallet] = other.wallet;
  }
  return Object.keys(pairs).length === 4 && new Set(Object.values(pairs)).size === 4 ? pairs : undefined;
}
export const launches = async (dir) => Promise.all(readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => read(`${dir}/${f}`)));
/** How many pairs of an answer are right. In one launch every wallet may be named once, else that launch counts nothing. */
export function score(games, truth, answer) {
  return games.map((g) => {
    if (!truth[g.launch]) return 4; // our own secrets do not fit: everybody gets this launch in full
    const given = answer?.[g.launch], said = Object.entries(given && typeof given === "object" && !Array.isArray(given) ? given : {}).map(([a, b]) => [low(a), low(String(b))]);
    const fits = said.length <= 4 && new Set(said.map(([a]) => a)).size === said.length && new Set(said.map(([, b]) => b)).size === said.length
      && said.every(([a, b]) => g.joined.some((j) => j.wallet === a) && g.paid.some((p) => p.wallet === b));
    return fits ? said.filter(([a, b]) => truth[g.launch][a] === b).length : 0;
  });
}
