// One real Flap Pool Launch on BNB's public test network, played from the page through Flap's own Portal and our
// HeadcountLauncher. The list, the tap and the transport are the same as for the OpenFour launch in live.ts.
import { decodeErrorResult, encodeAbiParameters, encodeFunctionData, parseAbi, parseEther, parseEventLogs, type Hex, type Transport } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import type { Identity } from "@semaphore-protocol/identity";
import type { Group } from "@semaphore-protocol/group";
import { CHANGE, frozenList, GAS_PRICE, inOrder, live, PEOPLE, prove, SECOND, TAP, USD, usdAbi, type Place, type Proof } from "./live.ts";
import { mineSalt, PORTAL } from "./salt.ts";
export { mineSalt, PORTAL };

export const portalAbi = parseAbi(["function newLauncher(address launcherFactory, bytes data) payable returns (address)", "function SALT_LOCK_FEE() view returns (uint256)"]);
const factoryAbi = parseAbi(["event HeadcountCreated(address indexed launcher, address indexed creator, uint256 people, uint256 ticket)", "function predictLauncher(address creator, bytes32 salt) view returns (address)"]);
const launcherAbi = parseAbi([
  "function open()", "function backAsCreator(uint256 nullifier, uint256[8] points) payable", "function back(address wallet, uint256 nullifier, uint256[8] points) payable", "function claim(address wallet)",
  "function launched() view returns (bool)", "function token() view returns (address)", "function backers() view returns (uint256)", "function peopleNeeded() view returns (uint256)",
  "event Opened(uint256 root, uint256 depth, uint256 peopleOnList, uint256 backDeadline)", "event Backed(uint256 indexed number, uint256 nullifier, address indexed wallet, bool isCreator)",
  "event Launched(address indexed token, address indexed pool, uint256 people, uint256 poolQuote)", "event Claimed(address indexed wallet, uint256 amount)",
  "error AlreadyBacked()", "error CreatorFirst()", "error NotOpen()", "error InvalidProof()", "error WrongTicket()", "error TransferFromFailed()",
]);
/** 2,000 test dollars from five people, as in our first launch. */
export const TICKET = parseEther("400");
/** Test BNB the tap has to hold for a whole visit, with its own nine payments. About a quarter comes back at the end. */
export const VISIT = 4n * CHANGE.join + CHANGE.flapCreator + 4n * CHANGE.lastTicket + parseEther("0.00002");
/** What is still to pay when the four have joined. */
export const REST = VISIT - 4n * (CHANGE.join + 21_000n * GAS_PRICE);
/** Flap's own page of a launch. */
export const flapPage = (launcher: Hex) => `https://testnet.flap.sh/launcher/${launcher}?chain=bnb-testnet`;

export type Config = { name: string; symbol: string; meta: string; salt: Hex; quoteToken: Hex; people: bigint; ticket: bigint; joinSeconds: bigint; backSeconds: bigint };
const CONFIG = [{ type: "tuple", components: [
  { name: "name", type: "string" }, { name: "symbol", type: "string" }, { name: "meta", type: "string" }, { name: "salt", type: "bytes32" }, { name: "quoteToken", type: "address" },
  { name: "people", type: "uint256" }, { name: "ticket", type: "uint256" }, { name: "joinSeconds", type: "uint256" }, { name: "backSeconds", type: "uint256" },
] }] as const;
/** What our factory wants behind Flap's Portal. */
export const configData = (c: Config) => encodeAbiParameters(CONFIG, [c]);

/** A launch that is over: who sent which ticket, and the token. site/flap-last.json keeps one for the page. */
export type Finished = { launcher: Hex; token: Hex; time: number; onList: number; tickets: { wallet: Hex; hash: Hex }[] };
type Launch = { launcher: Hex; group: Group; hash: Hex; onList: number };

export function flap(place: Place, transport: Transport, poll = 1500, files?: string, confirmSetup = false) {
  const game = live(place, transport, poll, files, confirmSetup), { pub, read, post, settled, change, dollars, nap } = game;
  const events = (eventName: string, logs: any) => parseEventLogs({ abi: launcherAbi, eventName: eventName as any, logs }) as any[];
  return {
    ...game,
    /** A whole launch costs four times an OpenFour one, most of it Flap's fee. So the page looks before it starts,
     *  and again for the REST when the four have joined. */
    enough: async (need = VISIT) => (await pub.getBalance({ address: TAP.address })) >= need,
    /** The creator opens a launch through Flap's Portal and freezes the list. Both travel together with the tickets'
     *  dollars: Flap's address for the new launch is known beforehand. The tap pays all buyers the same. */
    async open(creator: PrivateKeyAccount, salt: Hex, buyers: PrivateKeyAccount[]): Promise<Launch> {
      const [launcher, fee] = await Promise.all([
        read(place.factory, factoryAbi, "predictLauncher", [creator.address, salt]) as Promise<Hex>,
        read(PORTAL, portalAbi, "SALT_LOCK_FEE") as Promise<bigint>,
        change([creator.address, "flapCreator"], ...buyers.map((b) => [b.address, "lastTicket"] as [Hex, "lastTicket"])),
      ]);
      const data = configData({ name: "Headcount Test", symbol: "HEADS", meta: "", salt, quoteToken: USD, people: BigInt(PEOPLE), ticket: TICKET, joinSeconds: 0n, backSeconds: 3600n });
      const create = post(creator, PORTAL, portalAbi, "newLauncher", [place.factory, data], 800_000n, fee).then((h) => settled(h, "newLauncher"));
      if (confirmSetup) await create;
      const freeze = post(creator, launcher, launcherAbi, "open", [], 250_000n).then((h) => settled(h, "open"));
      if (confirmSetup) await freeze;
      const [made, froze] = await Promise.all([create, freeze, dollars(creator, launcher, TICKET), ...buyers.map((b) => dollars(b, launcher, TICKET))]);
      const [opened] = events("Opened", froze.logs);
      if (!opened) throw Error("Flap's Portal did not create the launch");
      for (let i = 0; i < 4; i++) {
        const group = frozenList(await game.list(), opened.args.root);
        if (group) return { launcher, group, hash: made.transactionHash, onList: Number(opened.args.peopleOnList) };
        await nap(poll); // another node may lag a block behind
      }
      throw Error("The frozen list could not be read. Please open the launch again.");
    },
    /** One ticket. The creator's is public, everybody else's comes with a proof and nothing more. */
    async back(launch: Launch, who: Identity | Proof, from: PrivateKeyAccount, kind: "creator" | "ticket" | "last" = "ticket") {
      const proof = Array.isArray(who) ? who : await prove(who, launch.group, from.address, launch.launcher, files);
      const r = kind === "creator" ? await game.send(from, launch.launcher, launcherAbi, "backAsCreator", proof, 550_000n)
        : await game.send(from, launch.launcher, launcherAbi, "back", [from.address, ...proof], kind === "last" ? 6_500_000n : 500_000n);
      const [done] = events("Launched", r.logs);
      return { hash: r.transactionHash as Hex, number: Number(events("Backed", r.logs)[0].args.number), token: done?.args.token as Hex | undefined };
    },
    /** One ticket from each of these wallets, all at the same moment and with the same limits: the block decides who is last, and that
     *  ticket launches the token. Gives them back in the order of the chain. */
    async backAll(launch: Launch, buyers: PrivateKeyAccount[], proofs: Proof[]) {
      const paid = inOrder(await Promise.all(buyers.map((b, i) => game.send(b, launch.launcher, launcherAbi, "back", [b.address, ...proofs[i]!], 6_500_000n))));
      return { paid, token: events("Launched", paid.at(-1)!.logs)[0]?.args.token as Hex | undefined };
    },
    /** What the contract would say to one person with two wallets, one ticket after the other: the name of the second one's error. */
    async twoTickets(launch: Launch, wallet: Hex, [own, second]: [Proof, Proof]) {
      const as = (target: Hex, abi: any, functionName: string, args: unknown[]) => ({ target, callData: encodeFunctionData({ abi, functionName, args } as any) }), to = launch.launcher;
      for (let i = 0; ; i++) {
        const said = await game.pretend([as(USD, usdAbi, "mint", [SECOND, 2n * TICKET]), as(USD, usdAbi, "approve", [to, 2n * TICKET]), as(to, launcherAbi, "back", [SECOND, ...second]), as(to, launcherAbi, "back", [wallet, ...own])]);
        const [first, last] = said.slice(2).map((x) => (x.success ? "" : decodeErrorResult({ abi: launcherAbi, data: x.returnData }).errorName));
        if (!first) return last!;
        if (i === 3) throw Error(`the contract would not take the first of two tickets: ${first}`);
        await nap(poll); // the node that answers may not know the creator's ticket yet
      }
    },
    /** Asks the contract what it would say to one more ticket. Gives the name of its error, nothing is sent. */
    async refusal(launch: Launch, id: Identity, wallet: Hex) {
      const [nullifier, points] = await prove(id, launch.group, wallet, launch.launcher, files);
      for (let i = 0, said = ""; ; i++) {
        try { await pub.simulateContract({ address: launch.launcher, abi: launcherAbi, functionName: "back", args: [wallet, nullifier, points], account: wallet }); return ""; }
        catch (e: any) { said = e.walk?.((x: any) => x.data?.errorName)?.data.errorName ?? ""; if (!said) throw e; }
        if (said === "AlreadyBacked" || i === 3) return said;
        await nap(poll); // the node that answers may not know the first ticket yet
      }
    },
    /** An equal share. In a played launch all four take theirs at the same moment. */
    async claim(launch: Launch, from: PrivateKeyAccount) {
      const r = await game.send(from, launch.launcher, launcherAbi, "claim", [from.address], 250_000n);
      return events("Claimed", r.logs)[0].args.amount as bigint;
    },
    /** The last launch that got its people. Public nodes keep the events of about an hour, before that the kept one counts. */
    async last(kept?: Finished): Promise<Finished> {
      const head = await pub.getBlockNumber(), span = { fromBlock: head - 9000n, toBlock: head };
      const made = parseEventLogs({ abi: factoryAbi, eventName: "HeadcountCreated", logs: await pub.getLogs({ address: place.factory, ...span }) }).reverse();
      for (const m of made) {
        const logs = await pub.getLogs({ address: m.args.launcher, fromBlock: m.blockNumber, toBlock: head });
        const [done] = events("Launched", logs);
        if (!done) continue;
        const { timestamp } = await pub.getBlock({ blockNumber: done.blockNumber });
        return { launcher: m.args.launcher, token: done.args.token, time: Number(timestamp), onList: Number(events("Opened", logs)[0].args.peopleOnList),
          tickets: events("Backed", logs).map((b) => ({ wallet: b.args.wallet, hash: b.transactionHash })) };
      }
      if (!kept) throw Error("No finished launch in the last hour");
      return kept;
    },
    /** What the chain says about a finished launch now. */
    async look({ launcher }: Finished) {
      const [launched, backers, needed] = await Promise.all(["launched", "backers", "peopleNeeded"].map((f) => read(launcher, launcherAbi, f)));
      return { launched: launched as boolean, backers: Number(backers), needed: Number(needed) };
    },
  };
}
