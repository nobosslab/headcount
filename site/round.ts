// One practice launch with our real contracts and Flap's real testnet Portal, all inside this process.
import { concat, encodeAbiParameters, keccak256, parseEther, toHex, zeroAddress, type Hex } from "viem";
import { Identity } from "@semaphore-protocol/identity";
import { Group } from "@semaphore-protocol/group";
import { generateProof } from "@semaphore-protocol/proof";
import { fork, type Warm } from "./fork.ts";
import { seal } from "./live.ts";
import { configData, mineSalt, PORTAL, portalAbi } from "./flap.ts";
import contracts from "./contracts.json" with { type: "json" };

const erc20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }] as const;
const { registry: REG, launcher: LAU, factory: FAC, verifier: VER, poseidon: POS, babt: BABT } = contracts as any;

export type Person = { verified: Hex; wallet: Hex; id: Identity };
export const PEOPLE = 5, ON_LIST = 12, TICKET = parseEther("0.6"), HOUR = 3600, DEPOSIT = parseEther("0.002");
const address = (kind: string, i: number) => `0x${keccak256(toHex(`headcount practice ${kind} ${i}`)).slice(-40)}` as Hex;

/** people[0] is the creator, people[1] the visitor, the rest are played by the page. */
export async function startRound(warm?: Warm, step: (text: string) => void = () => {}) {
  const chain = await fork(warm);
  step(`copied BSC testnet at block ${chain.block}`);
  chain.errors.push(...LAU.abi, ...REG.abi);
  const people: Person[] = Array.from({ length: ON_LIST }, (_, i) => ({ verified: address("verified", i), wallet: address("wallet", i), id: new Identity() }));
  const creator = people[0]!.verified;
  await Promise.all(people.flatMap((p) => [chain.fund(p.verified, parseEther("10")), chain.fund(p.wallet, parseEther("10"))]));

  const link = (code: string, lib: Hex) => code.replace(/__\$[0-9a-f]{34}\$__/g, lib.slice(2).toLowerCase()) as Hex;
  const poseidon = await chain.deploy(creator, POS.code), verifier = await chain.deploy(creator, VER.code), babt = await chain.deploy(creator, BABT.code);
  const addresses = (...a: Hex[]) => encodeAbiParameters(a.map(() => ({ type: "address" })), a);
  const registry = await chain.deploy(creator, concat([link(REG.code, poseidon), encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "uint256" }], [babt, BigInt(HOUR), DEPOSIT])]));
  const factory = await chain.deploy(creator, concat([FAC.code, addresses(registry, verifier)]));
  step("deployed Headcount");

  const config = configData({ name: "Practice Round", symbol: "HEADS", meta: "", salt: await mineSalt(), quoteToken: zeroAddress, people: BigInt(PEOPLE), ticket: TICKET, joinSeconds: 60n, backSeconds: 3600n });
  const fee = await chain.read(PORTAL, portalAbi, "SALT_LOCK_FEE");
  const made = await chain.write(creator, PORTAL, portalAbi, "newLauncher", [factory, config], fee);
  const launcher = `0x${made.out.slice(-40)}` as Hex;
  step("Flap's Portal created the launcher");

  let group = new Group();
  const get = (name: string, args: unknown[] = []) => chain.read(launcher, LAU.abi, name, args);
  const round = {
    launcher, people, get,
    /** Binance would mint the token: one for one verified user. The hour before admission is skipped. */
    async join(i: number) {
      const p = people[i]!;
      await chain.write(p.verified, babt, BABT.abi, "mint", [p.verified]);
      const card = await chain.read(babt, BABT.abi, "tokenIdOf", [p.verified]);
      await chain.write(p.verified, registry, REG.abi, "join", [seal(p.id.commitment, card)], DEPOSIT);
      chain.later(HOUR);
      await chain.write(p.verified, registry, REG.abi, "admit", [card, p.id.commitment]);
      group.addMember(p.id.commitment);
    },
    async open() {
      chain.later(61);
      await chain.write(creator, launcher, LAU.abi, "open");
    },
    /** One ticket from person i for any wallet. Throws an error with .reason when the contract refuses. */
    async back(i: number, wallet = people[i]!.wallet) {
      const p = people[i]!, isCreator = i === 0 && wallet === creator;
      // The browser uses our own files. CLI exercises still use the SDK cache.
      const files = typeof location === "undefined" ? undefined : new URL("snark", location.href).href;
      const own = files ? { wasm: `${files}/semaphore-${group.depth}.wasm`, zkey: `${files}/semaphore-${group.depth}.zkey` } : undefined;
      const proof = await generateProof(p.id, group, BigInt(wallet), BigInt(launcher), group.depth, own);
      const args = [BigInt(proof.nullifier), proof.points.map(BigInt)];
      const r = await chain.write(wallet, launcher, LAU.abi, isCreator ? "backAsCreator" : "back", isCreator ? args : [wallet, ...args], TICKET);
      return { nullifier: proof.nullifier, gas: r.gas };
    },
    creatorBacks: () => round.back(0, creator),
    async claim(wallet: Hex): Promise<bigint> {
      await chain.write(wallet, launcher, LAU.abi, "claim", [wallet]);
      return chain.read(await get("token"), erc20, "balanceOf", [wallet]);
    },
    touched: () => chain.state.seen,
    created: () => chain.state.created,
  };
  return round;
}
