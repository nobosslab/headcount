// One real OpenFour launch on BNB's public test network, played from the page. The page plays Binance and four people.
// The page passes the mixnet as transport, the test passes an anvil fork. There is no server of ours.
import { createPublicClient, createWalletClient, encodeAbiParameters, encodeFunctionData, encodePacked, keccak256, parseAbi, parseEther, parseEventLogs, toHex, zeroAddress, type Hex, type Transport } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { Identity } from "@semaphore-protocol/identity";
import { Group } from "@semaphore-protocol/group";
import { generateProof } from "@semaphore-protocol/proof";

/** At half this price only two of the nine validators on the test network take a transaction, and a visit waits 15 seconds for them. */
export const PEOPLE = 5, GAS_PRICE = 100_000_000n;
/** Left when joining, 0.002 BNB in earnest. */
export const DEPOSIT = parseEther("0.00001");
export const USD: Hex = "0x190C989D5665a0e404B444b53CAE9AbCfb600157", RAISE = parseEther("2000"), SALE = parseEther("800000000");
export type Place = { card: Hex; registry: Hex; core: Hex; presetId: string; factory: Hex };
/** A key everybody can read in these pages. It signs new launches on our own test copy of OpenFour and hands out small
 *  change for gas. It must never hold anything but test BNB. */
export const TAP = privateKeyToAccount(keccak256(toHex("headcount: public key of the test network tap")));
/** A payment of the tap to one wallet, and when the page sent it. */
export type Fee = { hash: Hex; at: number };
/** Test BNB for each role, the gas limits below times the price, and the deposit. */
export const CHANGE = { join: parseEther("0.000085"), seat: parseEther("0.00015"), last: parseEther("0.00047"), creator: parseEther("0.0006"),
  // Flap's door, see flap.ts. 0.005 of the creator's part is Flap's fee.
  flapCreator: parseEther("0.0052"), ticket: parseEther("0.00007"), ticketAndClaim: parseEther("0.0001"), lastTicket: parseEther("0.0007") };

const names = (type: string, list: string) => list.split(" ").map((name) => ({ name, type }));
const CREATE = [{ type: "tuple", components: [
  ...names("uint256", "requestId presetId validTimestamp createFee presaleQuote"), { name: "antiSniperEnabled", type: "bool" }, { name: "partner", type: "address" },
  { name: "initParams", type: "tuple", components: [...names("string", "name symbol tokenUri"), ...names("uint256", "maxSupply saleAmount raiseAmount"), { name: "quoteAsset", type: "address" }, { name: "tokenSalt", type: "bytes32" },
    ...names("bytes", "tokenParams vaultParams curveParams tradeParams migrateParams customDataParams")] },
] }] as const;
/** What OpenFour's Core wants for a new Headcount launch. */
export const launchArgs = (presetId: bigint, requestId: bigint, validTimestamp: bigint, name = "Headcount Test", symbol = "HEADS", people = PEOPLE, joinSeconds = 0n) =>
  encodeAbiParameters(CREATE as any, [{ requestId, presetId, validTimestamp, createFee: 0n, presaleQuote: 0n, antiSniperEnabled: false, partner: zeroAddress,
    initParams: { name, symbol, tokenUri: "", maxSupply: parseEther("1000000000"), saleAmount: SALE, raiseAmount: RAISE, quoteAsset: USD, tokenSalt: toHex(0, { size: 32 }),
      tokenParams: "0x", vaultParams: "0x", curveParams: "0x", tradeParams: "0x", migrateParams: "0x", customDataParams: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [BigInt(people), joinSeconds]) } }] as any);
/** The digest Core's signer signs for a creator. */
export const launchDigest = (creator: Hex, args: Hex, chain = 97n) => keccak256(encodePacked(["string", "uint256", "address", "bytes32"], ["createOpenFourToken", chain, creator, keccak256(args)]));

export const coreAbi = parseAbi([
  "function createToken(bytes createArgs, bytes signature) payable returns (address)",
  "function buy(address token, uint256 amount, uint256 maxQuotePayAmount, uint256 options, bytes proof) payable",
  "event TokenCreated(uint256 requestId, uint256 indexed presetId, address indexed creator, address indexed token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, uint256 initialPrice, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address customData, address tokenModule, string tokenMetaUri, uint256 flags, bytes encodedTags)",
]);
const cardAbi = parseAbi(["function mint(address to) returns (uint256)", "function tokenIdOf(address) view returns (uint256)"]);
const listAbi = parseAbi([
  "function join(bytes32) payable", "function admit(uint256, uint256)", "struct Entry { uint256 commitment; uint128 joined; uint128 left; }", "function entriesBetween(uint256 from, uint256 to) view returns (Entry[])",
  "event Requested(uint256 indexed tokenId, bytes32 seal, uint256 admitFrom)",
]);
export const seatsAbi = parseAbi([
  "function freeze()", "function root() view returns (uint256)", "function cap() view returns (uint256)", "function people() view returns (uint256)", "function joinDeadline() view returns (uint256)",
  "function admission(address, bytes) view returns (uint256 room, bytes reason)",
]);
export const vaultAbi = parseAbi(["function remainingForSale() view returns (uint256)", "function phase() view returns (uint8)"]);
const usdAbi = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);

/** People the page plays. Their secrets are public on purpose, so they may only ever stand on the test network's list. */
export const playedPerson = (i: number) => new Identity(`headcount test network, played person ${i}`);
/** Joining shows this first and the entry behind it only after the wait, so nobody can put the same entry on the list before. */
export const seal = (commitment: bigint, tokenId: bigint) => keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [commitment, tokenId]));
type Entry = { commitment: bigint; joined: bigint; left: bigint };
/** The list as it was when a launch froze it. People may have come and gone since, so it goes back change by change. */
export function frozenList(entries: readonly Entry[], root: bigint) {
  const last = entries.reduce((v, e) => [v, e.joined, e.left].reduce((a, b) => (a > b ? a : b)), 0n);
  for (let v = last; v > 0n; v--) {
    const then = entries.filter((e) => e.joined <= v), group = new Group(then.map((e) => e.commitment));
    then.forEach((e, i) => { if (e.left && e.left <= v) group.removeMember(i); });
    if (group.root === root) return group;
  }
}
/** "I am on this list", for one receiving wallet and one launch. */
export async function prove(id: Identity, group: Group, wallet: Hex, launch: Hex, files?: string) {
  // The page serves the circuit files itself. The library would fetch them elsewhere, which tells that server who proves.
  const own = files && { wasm: `${files}/semaphore-${group.depth}.wasm`, zkey: `${files}/semaphore-${group.depth}.zkey` };
  const p = await generateProof(id, group, BigInt(wallet), BigInt(launch), group.depth, own || undefined);
  return [BigInt(p.nullifier), p.points.map(BigInt)] as [bigint, any];
}
/** The proof OpenFour carries in the free `proof` field of a buy. */
export const seatProof = async (id: Identity, group: Group, wallet: Hex, token: Hex, files?: string): Promise<Hex> =>
  encodeAbiParameters([{ type: "uint256" }, { type: "uint256[8]" }], await prove(id, group, wallet, token, files));

export function live(place: Place, transport: Transport, poll = 1500, files?: string) {
  const pub = createPublicClient({ chain: bscTestnet, transport, pollingInterval: poll });
  const read = (address: Hex, abi: any, functionName: string, args: unknown[] = []) => pub.readContract({ address, abi, functionName, args } as any) as Promise<any>;
  const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const nonces = new Map<string, number>();
  /** What the tap paid to each wallet here. The page shows it: one payer for two wallets connects them. */
  const fees = new Map<string, Fee>();
  /** Only the receipt is asked for. Over the mixnet every question costs a second or more. */
  async function settled(hash: Hex, what: string) {
    for (const end = Date.now() + 120_000; Date.now() < end;) {
      await nap(poll);
      const r = await pub.getTransactionReceipt({ hash }).catch((e) => { if (e.name === "TransactionReceiptNotFoundError") return null; throw e; });
      if (r?.status === "reverted") throw Error(`${what} failed on chain: ${hash}`);
      if (r) return r;
    }
    throw Error(`${what} is not in a block after two minutes: ${hash}`);
  }
  /** Signs here and sends once, without waiting. Every wallet here is new and the gas is fixed, so nothing has to be asked first. */
  async function post(from: PrivateKeyAccount, to: Hex, abi: any, functionName: string, args: unknown[], gas: bigint, value = 0n) {
    const nonce = nonces.get(from.address) ?? 0;
    nonces.set(from.address, nonce + 1);
    return pub.sendRawTransaction({ serializedTransaction: await from.signTransaction({ chainId: 97, type: "legacy", to, value, data: encodeFunctionData({ abi, functionName, args } as any), gas, gasPrice: GAS_PRICE, nonce }) });
  }
  const send = async (from: PrivateKeyAccount, to: Hex, abi: any, functionName: string, args: unknown[], gas: bigint, value = 0n) => settled(await post(from, to, abi, functionName, args, gas, value), functionName);
  /** Several visitors share the tap. When two send at once, one number is taken and the later one tries the next.
   *  All payments of one call travel together, the unpaid ones are sent again. */
  async function change(...who: [Hex, keyof typeof CHANGE][]) {
    for (let i = 0; ; i++) {
      const nonce = await pub.getTransactionCount({ address: TAP.address, blockTag: "pending" });
      const signed = await Promise.all(who.map(([to, what], n) => TAP.signTransaction({ chainId: 97, type: "legacy", to, value: CHANGE[what], gas: 21_000n, gasPrice: GAS_PRICE, nonce: nonce + n })));
      const sent = await Promise.allSettled(signed.map((serializedTransaction) => pub.sendRawTransaction({ serializedTransaction })));
      const paid = sent.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
      sent.forEach((x, n) => { if (x.status === "fulfilled") fees.set(who[n]![0], { hash: x.value, at: Date.now() }); });
      const errors = sent.flatMap((x) => (x.status === "rejected" ? [x.reason as Error] : []));
      if (paid.length) await Promise.all(paid.map((hash) => settled(hash, "small change")));
      who = who.filter((_, n) => sent[n]!.status === "rejected");
      if (!who.length) return;
      if (errors.some((e) => /insufficient funds/i.test(e.message))) throw Object.assign(Error("The tap that pays the fees is empty."), { tap: true });
      const other = errors.find((e) => !/nonce|underpriced|already known|replaced/i.test(e.message));
      if (other || i === 4) throw other ?? errors[0];
      await nap(poll * (1 + Math.random()));
    }
  }
  /** Waits by the chain's own clock, and two seconds more. */
  const after = async (time: bigint) => {
    const now = (await pub.getBlock()).timestamp;
    if (time > now) await nap(Number(time - now) * 1000 + 2000);
  };
  /** Test dollars, and the launch may take them. Both are on their way when this returns, not yet in a block. */
  async function dollars(b: PrivateKeyAccount, spender = place.core, amount = RAISE) {
    await Promise.all([post(b, USD, usdAbi, "mint", [b.address, amount], 90_000n), post(b, USD, usdAbi, "approve", [spender, amount], 70_000n)]);
  }
  const wallet = () => privateKeyToAccount(generatePrivateKey());

  return {
    pub, read, send, post, settled, change, dollars, nap, wallet, place, nonces, fees,
    /** Step 1, public: Binance's part is played, then the verified wallet asks for a place on the list. */
    async join(verified: PrivateKeyAccount, id: Identity) {
      await change([verified.address, "join"]);
      await send(verified, place.card, cardAbi, "mint", [verified.address], 150_000n);
      const card: bigint = await read(place.card, cardAbi, "tokenIdOf", [verified.address]);
      const asked = await send(verified, place.registry, listAbi, "join", [seal(id.commitment, card)], 140_000n, DEPOSIT);
      await after((parseEventLogs({ abi: listAbi, eventName: "Requested", logs: asked.logs }) as any)[0].args.admitFrom);
      const admitted = await send(verified, place.registry, listAbi, "admit", [card, id.commitment], 400_000n);
      return { asked: asked.transactionHash, admitted: admitted.transactionHash };
    },
    /** Everybody who ever stood on the list, read from the contract. Old logs are out of reach on public nodes. */
    list: () => read(place.registry, listAbi, "entriesBetween", [0n, 100_000n]) as Promise<Entry[]>,
    /** A creator opens a launch, freezes the list and gets ready for the first seat. The tap pays the later buyers in
     *  the same trip, the last one pays the most because that purchase also launches the token. */
    async open(creator: PrivateKeyAccount, buyers: PrivateKeyAccount[] = []) {
      const [{ timestamp }] = await Promise.all([pub.getBlock(), change([creator.address, "creator"], ...buyers.map((b, i) => [b.address, i === buyers.length - 1 ? "last" : "seat"] as [Hex, "last" | "seat"]))]);
      const args = launchArgs(BigInt(place.presetId), BigInt(creator.address) ^ BigInt(Date.now()), timestamp + 1800n);
      const signature = await TAP.signMessage({ message: { raw: launchDigest(creator.address, args) } });
      const [made] = await Promise.all([send(creator, place.core, coreAbi, "createToken", [args, signature], 4_000_000n), ...buyers.map((b) => dollars(b))]);
      const { token, customData: seats, vault } = (parseEventLogs({ abi: coreAbi, eventName: "TokenCreated", logs: made.logs }) as any)[0].args as Record<"token" | "customData" | "vault", Hex>;
      await Promise.all([send(creator, seats, seatsAbi, "freeze", [], 350_000n), dollars(creator)]);
      for (let i = 0; ; i++) {
        const [entries, root, cap] = await Promise.all([this.list(), read(seats, seatsAbi, "root"), read(seats, seatsAbi, "cap")]);
        const group = frozenList(entries, root);
        if (group) return { token, seats, vault, group, hash: made.transactionHash, cap: cap as bigint };
        if (i === 2) throw Error("The frozen list could not be read. Please open the launch again.");
        await nap(poll); // another node may lag a block behind
      }
    },
    /** One seat for a prepared wallet. Refused people get the contract's own reason, and nothing is sent. */
    async sit(launch: { token: Hex; seats: Hex; vault: Hex; group: Group; cap: bigint }, id: Identity, from: PrivateKeyAccount, refusalExpected = false) {
      const proof = await seatProof(id, launch.group, from.address, launch.token, files);
      const look = () => Promise.all([read(launch.seats, seatsAbi, "admission", [from.address, proof]), read(launch.vault, vaultAbi, "remainingForSale") as Promise<bigint>]);
      let [[room, reason], left] = await look();
      if (!room && !refusalExpected) { await nap(poll); [[room, reason], left] = await look(); } // the node that answers may be a block behind
      if (!room) return { refused: reason as Hex };
      const last = left <= launch.cap;
      const r = await send(from, place.core, coreAbi, "buy", [launch.token, last ? left : launch.cap, RAISE, 0n, proof], last ? 4_500_000n : 1_300_000n);
      const [tokens, people, phase] = await Promise.all([read(launch.token, usdAbi, "balanceOf", [from.address]), read(launch.seats, seatsAbi, "people"), read(launch.vault, vaultAbi, "phase")]);
      return { hash: r.transactionHash, tokens: tokens as bigint, people: Number(people), launched: Number(phase) === 3 };
    },
  };
}
