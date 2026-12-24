// Plays one whole Flap launch on BNB's public test network. We play every person ourselves.
//   node script/testnet.ts                         send to the test network, continue after an interruption
//   node script/testnet.ts http://127.0.0.1:8545   rehearse on an anvil fork, writes nothing
import { concat, encodeAbiParameters, parseEther, parseEventLogs, type Hex } from "viem";
import { generateProof } from "@semaphore-protocol/proof";
import { configData, mineSalt, PORTAL, portalAbi } from "../site/flap.ts";
import contracts from "../site/contracts.json" with { type: "json" };
import { all, boss, call, deploy, group, once, people, pub, read, registry, report, save, state, until, USD, usdAbi, verifier } from "./people.ts";

const PEOPLE = 5, TICKET = parseEther("400"), BACK = 7 * 86400;
const { launcher: LAU, factory: FAC } = contracts as any;
const factory = await deploy("factory", concat([FAC.code, encodeAbiParameters([{ type: "address" }, { type: "address" }], [registry, verifier])]));

if (!state.create) {
  const config = configData({ name: "Headcount Test", symbol: "HEADS", meta: "", salt: await mineSalt(), quoteToken: USD, people: BigInt(PEOPLE), ticket: TICKET, joinSeconds: 1n, backSeconds: BigInt(BACK) });
  await call("create", boss, PORTAL, portalAbi, "newLauncher", [factory, config], await read(PORTAL, portalAbi, "SALT_LOCK_FEE"));
}
const made = parseEventLogs({ abi: FAC.abi, eventName: "HeadcountCreated", logs: (await pub.waitForTransactionReceipt({ hash: state.create!.hash })).logs }) as any;
const launcher: Hex = made[0].args.launcher;
state.create!.address = launcher;
save();
if (!state.open) await until(await read(launcher, LAU.abi, "joinDeadline"));
await call("open", boss, launcher, LAU.abi, "open");

if ((await read(launcher, LAU.abi, "root")) !== group.root) throw Error("The frozen list is not ours");
await all(PEOPLE, async (i) => {
  const w = people[i]!.wallet;
  if (i) await once(`fund wallet ${i}`, boss, { to: w.address, value: parseEther(i === PEOPLE - 1 ? "0.0008" : "0.00008") });
  await call(`dollars ${i}`, w, USD, usdAbi, "mint", [w.address, TICKET]);
  await call(`approve ${i}`, w, USD, usdAbi, "approve", [launcher, TICKET]);
});
/** Tickets go in one after another: the creator first, the launching one last. */
for (let i = 0; i < PEOPLE; i++) if (!state[`back ${i}`]) {
  const { id, wallet: w } = people[i]!;
  const proof = await generateProof(id, group, BigInt(w.address), BigInt(launcher), group.depth);
  const args = [BigInt(proof.nullifier), proof.points.map(BigInt)];
  await call(`back ${i}`, w, launcher, LAU.abi, i ? "back" : "backAsCreator", i ? [w.address, ...args] : args);
}
if (!(await read(launcher, LAU.abi, "launched"))) throw Error("not launched");
const token: Hex = await read(launcher, LAU.abi, "token");
state[`back ${PEOPLE - 1}`]!.address = token;
save();
await all(PEOPLE, async (i) => {
  const w = people[i]!.wallet.address;
  await call(`claim ${i}`, boss, launcher, LAU.abi, "claim", [w]);
  if ((await read(token, usdAbi, "balanceOf", [w])) !== parseEther("100000")) throw Error("unequal share");
});
console.log(`launcher ${launcher}
token    ${token}
${await report()}`);
process.exit(0);
