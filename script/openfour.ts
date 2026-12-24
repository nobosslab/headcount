// Plays one whole OpenFour launch on BNB's public test network, on our own copy of OpenFour's contracts.
//   First our copy, once: script/openfour-copy.sh, it writes openfour/deployment.json
//   node script/openfour.ts                         send to the test network, continue after an interruption
//   node script/openfour.ts http://127.0.0.1:8545   rehearse on an anvil fork, writes nothing
// Uses the same list of people as testnet.ts. Never writes to OpenFour's own Registry.
import { readFileSync, writeFileSync } from "node:fs";
import { concat, encodeAbiParameters, keccak256, parseAbi, parseEther, parseEventLogs, toHex, type Hex } from "viem";
import { launchArgs, launchDigest, RAISE, seatProof, TAP } from "../site/live.ts";
import { all, boss, call, card, deploy, group, once, people, pub, read, registry, report, save, state, until, USD, usdAbi, verifier } from "./people.ts";

const PEOPLE = 5, JOIN = 0n;
const load = (p: string) => JSON.parse(readFileSync(new URL(`../openfour/${p}`, import.meta.url), "utf8"));
const built = (dir: string, name: string) => load(`startup/artifacts/contracts/${dir}/${name}.sol/${name}.json`) as { abi: any; bytecode: Hex };
const DATA = built("modules/data", "PeopleDataModule"), TRADE = built("modules/trade", "PeopleTradeModule"), VALID = built("validators", "PeoplePresetValidator");
const CORE = built("interfaces", "IOpenFourCore").abi, HUB = [...built("interfaces", "IOpenFourRegistry").abi, ...parseAbi([
  "function owner() view returns (address)",
  "function upsertModule(bytes32,address,uint8,(bytes32 moduleId,string version,string name,string description,address author,uint16 feeShareBps),bool)",
])];
const fork = load(process.env.FORK_JSON ?? "deployment.json"), theirs = load("fork-deploy/source/bsctestnet.json");
const hub: Hex = fork.addresses.registry, core: Hex = fork.addresses.core;
if (hub.toLowerCase() === theirs.addresses.registry.toLowerCase()) throw Error("This is OpenFour's Registry, not ours");
if ((await read(hub, HUB, "owner")) !== boss.address) throw Error("The copy belongs to somebody else");

const bonding = await read(hub, HUB, "getPreset", [BigInt(theirs.presets.bondingV1)]);
const args = (types: string[], values: unknown[]) => encodeAbiParameters(types.map((type) => ({ type })), values as any);
const [data, trade, validator] = await Promise.all([
  deploy("of data", concat([DATA.bytecode, args(["address", "address"], [registry, verifier])])),
  deploy("of trade", TRADE.bytecode),
  deploy("of validator", concat([VALID.bytecode, args(["address"], [bonding.validator])])),
]);
const module_ = async (name: string, tag: string, address: Hex, kind: number) => {
  const id = keccak256(toHex(tag));
  await call(name, boss, hub, HUB, "upsertModule", [id, address, kind, { moduleId: id, version: "1.0.0", name: tag, description: tag, author: boss.address, feeShareBps: 0 }, true]);
  return id;
};
const [tradeModuleId, customDataId] = await Promise.all([module_("of trade module", "module.trade.people", trade, 3), module_("of data module", "module.data.people", data, 5)]);
// New launches on our copy are signed by the key the page carries, so the page needs no server.
await call("of signer", boss, core, parseAbi(["function setSigner(address)"]), "setSigner", [TAP.address]);
const presetId = BigInt(process.env.PRESET ?? 20261224);
await call("of preset", boss, hub, [...HUB, { type: "function", name: "upsertPreset", stateMutability: "nonpayable", outputs: [], inputs: [HUB.find((x: any) => x.name === "getPreset").outputs[0]] }], "upsertPreset", [
  { ...bonding, id: presetId, name: "Headcount", description: "One person, one seat. The curve sells out only when enough different people bought.", validator, tradeModuleId, customDataId, author: boss.address },
]);

if (!state["of create"]) {
  const encoded = launchArgs(presetId, presetId, (await pub.getBlock()).timestamp + 3600n, "Headcount Test", "HEADS", PEOPLE, JOIN);
  // On OpenFour's own Core their server signs this.
  const digest = launchDigest(boss.address, encoded);
  await call("of create", boss, core, CORE, "createToken", [encoded, await TAP.signMessage({ message: { raw: digest } })]);
}
const made = parseEventLogs({ abi: CORE, eventName: "TokenCreated", logs: (await pub.waitForTransactionReceipt({ hash: state["of create"]!.hash })).logs }) as any;
const { token, customData: seats, vault } = made[0].args as Record<string, Hex>;
state["of create"]!.address = token;
save();
if (!state["of freeze"]) await until(await read(seats!, DATA.abi, "joinDeadline"));
await call("of freeze", boss, seats!, DATA.abi, "freeze");
if ((await read(seats!, DATA.abi, "root")) !== group.root) throw Error("The frozen list is not ours");

await all(PEOPLE, async (i) => {
  const w = people[i]!.wallet;
  if (i) await once(`of fund ${i}`, boss, { to: w.address, value: parseEther(i === PEOPLE - 1 ? "0.0005" : "0.00016") });
  await call(`of dollars ${i}`, w, USD, usdAbi, "mint", [w.address, RAISE]);
  await call(`of approve ${i}`, w, USD, usdAbi, "approve", [core, RAISE]);
});
const cap: bigint = await read(seats!, DATA.abi, "cap"), vaultAbi = parseAbi(["function remainingForSale() view returns (uint256)", "function phase() view returns (uint8)"]);
for (let i = 0; i < PEOPLE; i++) if (!state[`of buy ${i}`]) {
  const { id, wallet: w } = people[i]!;
  const proof = await seatProof(id, group, w.address, token!);
  const [room, why] = await read(seats!, DATA.abi, "admission", [w.address, proof]);
  if (room !== cap) throw Error(`person ${i} is refused: ${why}`);
  const left: bigint = await read(vault!, vaultAbi, "remainingForSale");
  await call(`of buy ${i}`, w, core, CORE, "buy", [token, left < cap ? left : cap, RAISE, 0n, proof]);
}
if ((await read(seats!, DATA.abi, "people")) !== BigInt(PEOPLE)) throw Error("not everybody sits");
if ((await read(vault!, vaultAbi, "remainingForSale")) !== 0n) throw Error("not sold out");
// What the page needs to know. A rehearsal writes it where PLACE says.
const place = { card, registry, core, presetId: String(presetId), factory: state.factory?.address };
writeFileSync(process.env.PLACE ?? new URL("../site/place.json", import.meta.url), JSON.stringify(place, null, 1) + "\n");
console.log(`registry ${hub}\ntoken    ${token}\nseats    ${seats}\nphase    ${await read(vault!, vaultAbi, "phase")}\n${await report()}`);
process.exit(0);
