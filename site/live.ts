// One real OpenFour launch on BNB's public test network, played from the page. The page plays Binance and four people.
// The page passes the mixnet as transport, the test passes an anvil fork. There is no server of ours.
import { createPublicClient, decodeFunctionResult, encodeAbiParameters, encodeFunctionData, encodePacked, keccak256, multicall3Abi, parseAbi, parseEther, parseEventLogs, toHex, zeroAddress, type Hex, type TransactionReceipt, type Transport } from "viem";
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
/** Test BNB for each role, the gas limits below times the price, and the deposit. The last buyer also pays for the launch. In the
 *  played launches that may be any of the four, so all of them get as much, and what is left goes back (giveBack). */
export const CHANGE = { join: parseEther("0.000085"), last: parseEther("0.00047"), creator: parseEther("0.0006"),
  // Flap's door, see flap.ts. 0.005 of the creator's part is Flap's fee. ticketAndClaim is for seat.html, where nobody hides among four.
  flapCreator: parseEther("0.0052"), ticketAndClaim: parseEther("0.0001"), lastTicket: parseEther("0.0007") };
/** Somebody with a wallet of their own for this step. */
export type Person = { id: Identity; wallet: PrivateKeyAccount };
/** Another order, drawn by lot. Not with Math.random: its next numbers can be worked out from the ones before. */
export function shuffle<T>(list: readonly T[]) {
  const left = [...list], out: T[] = [];
  while (left.length) out.push(...left.splice(crypto.getRandomValues(new Uint32Array(1))[0]! % left.length, 1));
  return out;
}
/** A contract that plays several calls one after the other, here only inside a question to the node. It takes the part of a second wallet. */
export const SECOND = bscTestnet.contracts.multicall3.address;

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
export const usdAbi = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);

/** The creator of a played launch, and people for our tests. Their secrets are public on purpose, so they may only ever stand on the test
 *  network's list. The three who join and buy beside a visitor are not from here: the page makes them fresh each time. */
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
/** The mark of a person in one launch, and the proof. */
export type Proof = [bigint, any];
/** "I am on this list", for one receiving wallet and one launch. */
export async function prove(id: Identity, group: Group, wallet: Hex, launch: Hex, files?: string) {
  // The page serves the circuit files itself. The library would fetch them elsewhere, which tells that server who proves.
  const own = files && { wasm: `${files}/semaphore-${group.depth}.wasm`, zkey: `${files}/semaphore-${group.depth}.zkey` };
  const p = await generateProof(id, group, BigInt(wallet), BigInt(launch), group.depth, own || undefined);
  return [BigInt(p.nullifier), p.points.map(BigInt)] as Proof;
}
/** Two proofs for each person: for their own wallet, and for a second one that will be refused. Everybody gets both, also the played ones. */
export const proveTwice = (people: Person[], group: Group, launch: Hex, files?: string) =>
  Promise.all(people.map(async (p) => [await prove(p.id, group, p.wallet.address, launch, files), await prove(p.id, group, SECOND, launch, files)] as [Proof, Proof]));
/** The proof OpenFour carries in the free `proof` field of a buy. */
export const inField = (proof: Proof) => encodeAbiParameters([{ type: "uint256" }, { type: "uint256[8]" }], proof);
export const seatProof = async (id: Identity, group: Group, wallet: Hex, token: Hex, files?: string): Promise<Hex> => inField(await prove(id, group, wallet, token, files));

/** Receipts of one moment in the order of the chain. */
export const inOrder = (receipts: TransactionReceipt[]) => [...receipts].sort((a, b) => Number(a.blockNumber - b.blockNumber) || a.transactionIndex - b.transactionIndex);

export function live(place: Place, transport: Transport, poll = 1500, files?: string, confirmSetup = false) {
  const pub = createPublicClient({ chain: bscTestnet, transport, pollingInterval: poll });
  const read = (address: Hex, abi: any, functionName: string, args: unknown[] = []) => pub.readContract({ address, abi, functionName, args } as any) as Promise<any>;
  const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const nonces = new Map<string, number>();
  /** What the tap paid to each wallet here. The page shows it: one payer for two wallets connects them. */
  const fees = new Map<string, Fee>();
  /** What the quick demo signed and the node took. The pool of the test network is full at times: it turns a payment away or loses
   *  one it had taken, and then every later number of that wallet waits for nothing. The same signed bytes go out again, never a
   *  new number or fee. The own-wallet pages wait for each receipt and have their own rule, see buyerRequest in net.ts. */
  const taken = new Map<Hex, Hex>();
  async function push(serializedTransaction: Hex) {
    const end = Date.now() + 40_000, hash = keccak256(serializedTransaction);
    for (let again = false; ; again = true, await nap(2 * poll)) {
      try { await pub.sendRawTransaction({ serializedTransaction }); }
      catch (e: any) {
        if (!confirmSetup && Date.now() < end && /txpool is full/i.test(e.message)) continue;
        if (!again || !/already known/i.test(e.message)) throw e; // known by its hash, so an earlier try had arrived
      }
      if (!confirmSetup) taken.set(hash, serializedTransaction);
      return hash;
    }
  }
  /** Only the receipt is asked for. Over the mixnet every question costs a second or more. */
  async function settled(hash: Hex, what: string) {
    for (let end = Date.now() + 120_000, look = 1; Date.now() < end; look++) {
      await nap(poll);
      if (look % 20 === 0 && taken.has(hash)) await pub.sendRawTransaction({ serializedTransaction: taken.get(hash)! }).catch(() => {}); // "already known" is the usual answer
      const r = await pub.getTransactionReceipt({ hash }).catch((e) => { if (e.name === "TransactionReceiptNotFoundError") return null; throw e; });
      if (r?.status === "reverted") throw Error(`${what} failed on chain: ${hash}`);
      if (r) return r;
    }
    throw Error(`${what} is not in a block after two minutes: ${hash}`);
  }
  /** Signs here and sends once, without waiting. Every wallet here is new and the gas is fixed, so nothing has to be asked first. */
  async function raw(from: PrivateKeyAccount, to: Hex, data: Hex | undefined, gas: bigint, value: bigint) {
    const nonce = nonces.get(from.address) ?? 0;
    nonces.set(from.address, nonce + 1);
    return push(await from.signTransaction({ chainId: 97, type: "legacy", to, value, data, gas, gasPrice: GAS_PRICE, nonce }));
  }
  const post = (from: PrivateKeyAccount, to: Hex, abi: any, functionName: string, args: unknown[], gas: bigint, value = 0n) => raw(from, to, encodeFunctionData({ abi, functionName, args } as any), gas, value);
  const send = async (from: PrivateKeyAccount, to: Hex, abi: any, functionName: string, args: unknown[], gas: bigint, value = 0n) => settled(await post(from, to, abi, functionName, args, gas, value), functionName);
  /** Several visitors share the tap. When two send at once, one number is taken and the later one tries the next.
   *  All payments of one call travel together, the unpaid ones are sent again. */
  async function change(...who: [Hex, keyof typeof CHANGE][]) {
    // In the own-wallet example only the other four roles use the tap. One public node accepted
    // a batch but only mined its first two transfers. Wait for one receipt before using the next nonce.
    if (confirmSetup && who.length > 1) {
      for (const role of who) await change(role);
      return;
    }
    for (let i = 0; ; i++) {
      const nonce = await pub.getTransactionCount({ address: TAP.address, blockTag: "pending" });
      const signed = await Promise.all(who.map(([to, what], n) => TAP.signTransaction({ chainId: 97, type: "legacy", to, value: CHANGE[what], gas: 21_000n, gasPrice: GAS_PRICE, nonce: nonce + n })));
      const sent = await Promise.allSettled(signed.map(push));
      const paid = sent.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
      sent.forEach((x, n) => { if (x.status === "fulfilled") fees.set(who[n]![0], { hash: x.value, at: Date.now() }); });
      const errors = sent.flatMap((x) => (x.status === "rejected" ? [x.reason as Error] : []));
      // Before waiting for the others: when the first one fails, their numbers never come up.
      if (errors.some((e) => /insufficient funds/i.test(e.message))) throw Object.assign(Error("The tap that pays the fees is empty."), { tap: true });
      if (paid.length) await Promise.all(paid.map((hash) => settled(hash, "small change")));
      who = who.filter((_, n) => sent[n]!.status === "rejected");
      if (!who.length) return;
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
  /** The quick demo queues both calls. For a self-funded visitor we wait for each played
   * wallet's previous transaction to be mined before sending the next one from that address. */
  async function dollars(b: PrivateKeyAccount, spender = place.core, amount = RAISE) {
    if (confirmSetup) {
      await send(b, USD, usdAbi, "mint", [b.address, amount], 90_000n);
      await send(b, USD, usdAbi, "approve", [spender, amount], 70_000n);
      return;
    }
    await Promise.all([post(b, USD, usdAbi, "mint", [b.address, amount], 90_000n), post(b, USD, usdAbi, "approve", [spender, amount], 70_000n)]);
  }
  const wallet = () => privateKeyToAccount(generatePrivateKey());
  /** Plays CALLS one after the other in one question to the node. Nothing is sent. Gives what each of them would answer. */
  const pretend = (calls: { target: Hex; callData: Hex }[]) =>
    pub.readContract({ address: SECOND, abi: multicall3Abi, functionName: "aggregate3", args: [calls.map((c) => ({ ...c, allowFailure: true }))] });
  /** Step 1, public: Binance's part is played, then the verified wallets ask for a place on the list. All who come in one call do
   *  the same at the same moment, for the same fees. Only the order tells them apart, and the caller has drawn it by lot. */
  async function joinAll(people: Person[]) {
    await change(...people.map((p) => [p.wallet.address, "join"] as [Hex, "join"]));
    await Promise.all(people.map(({ wallet }) => send(wallet, place.card, cardAbi, "mint", [wallet.address], 150_000n)));
    const cards: bigint[] = await Promise.all(people.map(({ wallet }) => read(place.card, cardAbi, "tokenIdOf", [wallet.address])));
    const asked = await Promise.all(people.map(({ wallet, id }, i) => send(wallet, place.registry, listAbi, "join", [seal(id.commitment, cards[i]!)], 140_000n, DEPOSIT)));
    await after(asked.map((r) => (parseEventLogs({ abi: listAbi, eventName: "Requested", logs: r.logs }) as any)[0].args.admitFrom as bigint).reduce((a, b) => (a > b ? a : b)));
    const admitted = await Promise.all(people.map(({ wallet, id }, i) => send(wallet, place.registry, listAbi, "admit", [cards[i]!, id.commitment], 400_000n)));
    return people.map((_, i) => ({ asked: asked[i]!.transactionHash, admitted: admitted[i]!.transactionHash }));
  }

  return {
    pub, read, send, post, settled, change, dollars, nap, wallet, place, nonces, fees, pretend, joinAll,
    /** One person alone, as in seat.html. */
    join: async (verified: PrivateKeyAccount, id: Identity) => (await joinAll([{ wallet: verified, id }]))[0]!,
    /** What these wallets still hold goes back to the tap, all at the same moment. A visit costs a quarter less this way. */
    async giveBack(wallets: PrivateKeyAccount[]) {
      const held = await Promise.all(wallets.map((w) => pub.getBalance({ address: w.address }))), fee = 21_000n * GAS_PRICE;
      await Promise.allSettled(wallets.map((w, i) => (held[i]! > fee ? raw(w, TAP.address, undefined, 21_000n, held[i]! - fee) : undefined)));
    },
    /** Everybody who ever stood on the list, read from the contract. Old logs are out of reach on public nodes. */
    list: () => read(place.registry, listAbi, "entriesBetween", [0n, 100_000n]) as Promise<Entry[]>,
    /** A creator opens a launch, freezes the list and gets ready for the first seat. The tap pays the later buyers in
     *  the same trip, all of them the same. */
    async open(creator: PrivateKeyAccount, buyers: PrivateKeyAccount[] = []) {
      const [{ timestamp }] = await Promise.all([pub.getBlock(), change([creator.address, "creator"], ...buyers.map((b) => [b.address, "last"] as [Hex, "last"]))]);
      const args = launchArgs(BigInt(place.presetId), BigInt(creator.address) ^ BigInt(Date.now()), timestamp + 1800n);
      const signature = await TAP.signMessage({ message: { raw: launchDigest(creator.address, args) } });
      const [made] = await Promise.all([send(creator, place.core, coreAbi, "createToken", [args, signature], 4_000_000n), ...buyers.map((b) => dollars(b))]);
      const { token, customData: seats, vault } = (parseEventLogs({ abi: coreAbi, eventName: "TokenCreated", logs: made.logs }) as any)[0].args as Record<"token" | "customData" | "vault", Hex>;
      const freeze = send(creator, seats, seatsAbi, "freeze", [], 350_000n);
      if (confirmSetup) await freeze;
      await Promise.all([freeze, dollars(creator)]);
      for (let i = 0; ; i++) {
        const [entries, root, cap] = await Promise.all([this.list(), read(seats, seatsAbi, "root"), read(seats, seatsAbi, "cap")]);
        const group = frozenList(entries, root);
        if (group) return { token, seats, vault, group, hash: made.transactionHash, cap: cap as bigint };
        if (i === 2) throw Error("The frozen list could not be read. Please open the launch again.");
        await nap(poll); // another node may lag a block behind
      }
    },
    /** One seat for a prepared wallet. Refused people get the contract's own reason, and nothing is sent. */
    async sit(launch: { token: Hex; seats: Hex; vault: Hex; group: Group; cap: bigint }, who: Identity | Proof, from: PrivateKeyAccount, refusalExpected = false) {
      const proof = inField(Array.isArray(who) ? who : await prove(who, launch.group, from.address, launch.token, files));
      const look = () => Promise.all([read(launch.seats, seatsAbi, "admission", [from.address, proof]), read(launch.vault, vaultAbi, "remainingForSale") as Promise<bigint>]);
      let [[room, reason], left] = await look();
      if (!room && !refusalExpected) { await nap(poll); [[room, reason], left] = await look(); } // the node that answers may be a block behind
      if (!room) return { refused: reason as Hex };
      const last = left <= launch.cap;
      const r = await send(from, place.core, coreAbi, "buy", [launch.token, last ? left : launch.cap, RAISE, 0n, proof], last ? 4_500_000n : 1_300_000n);
      const [tokens, people, phase] = await Promise.all([read(launch.token, usdAbi, "balanceOf", [from.address]), read(launch.seats, seatsAbi, "people"), read(launch.vault, vaultAbi, "phase")]);
      return { hash: r.transactionHash, tokens: tokens as bigint, people: Number(people), launched: Number(phase) === 3 };
    },
    /** One seat for each of these wallets, all at the same moment and with the same limits: the block decides who is last, and that
     *  purchase launches the token. Gives them back in the order of the chain. */
    async sitAll(launch: { token: Hex; vault: Hex; cap: bigint }, buyers: PrivateKeyAccount[], proofs: Hex[]) {
      const sold = await Promise.all(buyers.map((b, i) => send(b, place.core, coreAbi, "buy", [launch.token, launch.cap, RAISE, 0n, proofs[i]!], 4_500_000n)));
      const launched = async () => Number(await read(launch.vault, vaultAbi, "phase")) === 3;
      return { bought: inOrder(sold), launched: await launched() || await nap(poll).then(launched) }; // the node that answers may be a block behind
    },
    /** What the contract would say to one person with two wallets: the second one's reason. The first buys, so it needs test dollars too. */
    async twoSeats(launch: { token: Hex; seats: Hex; cap: bigint }, wallet: Hex, [own, second]: [Proof, Proof]) {
      const as = (target: Hex, abi: any, functionName: string, args: unknown[]) => ({ target, callData: encodeFunctionData({ abi, functionName, args } as any) });
      const said = await pretend([as(USD, usdAbi, "mint", [SECOND, RAISE]), as(USD, usdAbi, "approve", [place.core, RAISE]),
        as(place.core, coreAbi, "buy", [launch.token, launch.cap, RAISE, 0n, inField(second)]), as(launch.seats, seatsAbi, "admission", [wallet, inField(own)])]);
      if (!said[2]!.success) throw Error(`the contract would not take the first of two seats: ${said[2]!.returnData.slice(0, 10)}`);
      return (decodeFunctionResult({ abi: seatsAbi, functionName: "admission", data: said[3]!.returnData }) as [bigint, Hex])[1];
    },
  };
}
