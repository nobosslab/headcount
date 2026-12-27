// Shared chain views and legacy EIP-1193 client. The shipped creator page uses
// the views over Nym and only the typed offline orders in creator-entry.ts for writes.
import { createPublicClient, createWalletClient, custom, encodeFunctionData, formatUnits, getAddress, isAddressEqual, parseAbi, parseUnits, recoverMessageAddress, zeroAddress, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { Identity } from "@semaphore-protocol/identity";
import { configData, type Config } from "./flap.ts";
import { DEPOSIT, frozenList, GAS_PRICE, prove, seal, USD, type Place } from "./live.ts";
import { PORTAL } from "./salt.ts";

/** Contract text and deadline limits, plus the 128-seat limit of this form. */
export const LIMITS = { name: 64, symbol: 16, meta: 256, people: 3, listFactor: 2, window: 30 * 86400, seats: 128 };
/** The part of an injected wallet we use (EIP-1193). */
export type Provider = { request(a: { method: string; params?: any }): Promise<any>; on?(event: string, f: (x: any) => void): void };

const errors = ["InvalidConfig()", "QuoteNotAccepted(address quoteToken)", "BelowFlapsFloor(uint256 raiseUsd, uint256 floorUsd)", "TooEarly()", "AlreadyOpen()", "ListTooShort(uint256 onList, uint256 needed)", "NotOpen()", "CreatorFirst()", "NotCreator()",
  "AlreadyBacked()", "WrongTicket()", "InvalidProof()", "NothingToClaim()", "RefundUnavailable()", "TransferFromFailed()", "InvalidInitialization()", "DeploymentFailed()"].map((e) => `error ${e}`);
const portalAbi = parseAbi(["struct F { address quoteToken; uint256 quotePriceUsd; uint256 poolQuote; uint256 poolToken; uint256 totalSupply; address vaultFactory; }", "struct R { bool meetsFloor; uint256 floorUsdWad; uint256 quoteUsdWad; uint16 multiplierBps; bool meetsCreateFloor; uint256 createFloorUsdWad; }",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address)", "function launchQuoteConfig(uint8 kind, address quoteToken) view returns (bool enabled, uint256 usd)", "function graduationFloorV2(F p) view returns (R)", ...errors] as any) as any;
const factoryAbi = parseAbi(["function predictLauncher(address creator, bytes32 salt) view returns (address)", "function quoteCreationFee() view returns (uint256)"]);
const FIELDS = ["name", "symbol", "creator", "launchSalt", "quoteToken", "peopleNeeded", "ticket", "joinDeadline", "root", "depth", "peopleOnList", "backDeadline", "backers", "creatorSeated", "launched", "token"] as const;
const TYPES: Record<string, string> = { name: "string", symbol: "string", creator: "address", launchSalt: "bytes32", quoteToken: "address", creatorSeated: "bool", launched: "bool", token: "address" };
const launcherAbi = parseAbi([...FIELDS.map((f) => `function ${f}() view returns (${TYPES[f] ?? "uint256"})`), "function tickets(address) view returns (uint256)", "function open()",
  "function backAsCreator(uint256 nullifier, uint256[8] points) payable", "function claim(address wallet)", "function refund(address wallet)", ...errors] as any) as any;
const listAbi = parseAbi(["function snapshot() view returns (uint256,uint256,uint256)", "function people() view returns (uint256)", "function deposit() view returns (uint256)", "function commitmentOf(uint256) view returns (uint256)", "function requestOf(uint256) view returns (bytes32 seal, uint256 admitFrom)", "function join(bytes32) payable", "function admit(uint256, uint256)",
  "struct Entry { uint256 commitment; uint128 joined; uint128 left; }", "function entriesBetween(uint256 from, uint256 to) view returns (Entry[])", "error TooEarly(uint256 admitFrom)", "error AlreadyJoined(uint256 tokenId)", "error WrongDeposit(uint256 needed)", "error WrongSeal(bytes32 seal)", "error NoRequest(uint256 tokenId)"]);
const cardAbi = parseAbi(["function mint(address to) returns (uint256)", "function tokenIdOf(address) view returns (uint256)"]);
const usdAbi = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)"]);
const blockAbi = parseAbi(["function getBlockNumber() view returns (uint256)", "function getCurrentBlockTimestamp() view returns (uint256)"]);

/** What a wallet signs to make its secret for the list. The same wallet gets the same secret again, so nothing is stored. */
export const secretText = (account: Hex) => `Headcount: my secret for the list of people\n\nSign this only on the Headcount page. It is free and sends nothing. Whoever gets this signature can find out which launches you back.\n\nWallet: ${account}\nNetwork: BNB Chain testnet`;

export type State = { [K in (typeof FIELDS)[number]]: any } & { mine: bigint; list: bigint; now: bigint };
export type Facts = { fee: bigint; gasPrice: bigint; list: bigint; deposit: bigint; balance: bigint; now: bigint; least: { usd: bigint; bnb: bigint } };
export type Form = { name: string; symbol: string; people: string; ticket: string; quote: "usd" | "bnb"; join: string; back: string; meta: string };

const bytes = (s: string) => new TextEncoder().encode(s).length;
export const amount = (wei: bigint) => { const [a, b = ""] = formatUnits(wei, 18).split("."); return a!.replace(/\B(?=(\d{3})+$)/g, ",") + (b && `.${b}`); };
/** The smallest equal ticket with which this many people reach Flap's floor, rounded up to four figures. */
export const leastTicket = (raise: bigint, people: bigint) => {
  const exact = (raise + people - 1n) / people, step = 10n ** BigInt(Math.max(0, String(exact).length - 4));
  return ((exact + step - 1n) / step) * step;
};

/** Everything the contract would refuse, in words, before the wallet is asked. */
export function check(f: Form, facts: Facts): { problems: Partial<Record<keyof Form, string>>; config: Omit<Config, "salt"> } {
  const problems: Partial<Record<keyof Form, string>> = {}, name = f.name.trim(), symbol = f.symbol.trim(), meta = f.meta.trim(), unit = f.quote === "usd" ? "test dollars" : "test BNB";
  if (!name) problems.name = "The token needs a name.";
  else if (bytes(name) > LIMITS.name) problems.name = `Too long: ${bytes(name)} bytes, the contract takes ${LIMITS.name}. A plain letter is one byte, others take two to four.`;
  if (!symbol) problems.symbol = "The token needs a symbol.";
  else if (bytes(symbol) > LIMITS.symbol) problems.symbol = `Too long: ${bytes(symbol)} bytes, the contract takes ${LIMITS.symbol}. A plain letter is one byte, others take two to four.`;
  if (bytes(meta) > LIMITS.meta) problems.meta = `Too long: ${bytes(meta)} bytes, the contract takes ${LIMITS.meta}.`;
  const joinSeconds = BigInt(f.join), backSeconds = BigInt(f.back);
  if (joinSeconds < 0n || joinSeconds > LIMITS.window) problems.join = "At most 30 days.";
  if (backSeconds <= 0n || backSeconds > LIMITS.window) problems.back = "More than nothing and at most 30 days.";
  const people = /^\d{1,9}$/.test(f.people.trim()) ? BigInt(f.people.trim()) : 0n, most = BigInt(LIMITS.seats);
  if (!people) problems.people = "Please write a whole number.";
  else if (people < LIMITS.people) problems.people = `At least ${LIMITS.people}. Below that a proof hides nothing.`;
  else if (people > most) problems.people = `At most ${most} here. The registry must hold at least twice as many entries as the number of seats.`;
  else if (!joinSeconds && people * 2n > facts.list) problems.people = `The list has ${facts.list} people now, enough for ${facts.list / 2n}. Take fewer, or give people time to join.`;
  const typed = f.ticket.trim(), ticket = /^\d{1,15}(\.\d{1,18})?$/.test(typed) ? parseUnits(typed, 18) : 0n, raise = people * ticket, least = facts.least[f.quote];
  if (!ticket) problems.ticket = "Please write an amount above zero, with a dot for decimals and no commas.";
  else if (raise >= 2n ** 112n) problems.ticket = "More than a trading pool can hold.";
  else if (people && !problems.people && raise < least) problems.ticket = `Too little. With ${people} people it takes at least ${amount(leastTicket(least, people))} ${unit} each. Flap opens a pool only from ${amount(least)} ${unit} on.`;
  return { problems, config: { name, symbol, meta, quoteToken: f.quote === "usd" ? USD : zeroAddress, people, ticket, joinSeconds, backSeconds } };
}

export function creator(provider: Provider, supplied: Hex, place: Place, files?: string, poll = 1500) {
  // The text that derives a new identity must be identical across wallet displays and reloads.
  const account = getAddress(supplied);
  const pub = createPublicClient({ chain: bscTestnet, transport: custom(provider as any), pollingInterval: poll });
  // viem can retry an unsupported eth_sendTransaction as wallet_sendTransaction.
  // Flap uses the same Portal address on mainnet. Check both attempts and pin the chain in the request.
  const named: Provider = { async request(a) {
    if (a.method !== "eth_sendTransaction" && a.method !== "wallet_sendTransaction") return provider.request(a);
    const [active] = await provider.request({ method: "eth_accounts" });
    const chain = await provider.request({ method: "eth_chainId" });
    if (Number(chain) !== bscTestnet.id || !active || !isAddressEqual(active, account))
      throw Error(CHANGED_WALLET);
    return provider.request({ ...a, params: [{ ...a.params[0], chainId: `0x${bscTestnet.id.toString(16)}` }] });
  } };
  const wallet = createWalletClient({ account, chain: bscTestnet, transport: custom(named as any, { retryCount: 0 }) });
  const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const read = (address: Hex, abi: any, functionName: string, args: unknown[] = []) => pub.readContract({ address, abi, functionName, args } as any) as Promise<any>;
  const clock = bscTestnet.contracts.multicall3.address;
  /** The block of our last transaction. An answer from before it comes from a node that lags, and is asked again. */
  let seen = 0n, me: Identity | undefined, steady = false;
  /** Several reads in one question, all of one block. */
  async function look(contracts: { address: Hex; abi: any; functionName: string; args?: unknown[] }[]) {
    for (let i = 0; ; i++) {
      const [block, now, ...rest] = await pub.multicall({ allowFailure: false, batchSize: 0, contracts: [{ address: clock, abi: blockAbi, functionName: "getBlockNumber" }, { address: clock, abi: blockAbi, functionName: "getCurrentBlockTimestamp" }, ...contracts] as any }) as any[];
      if (block >= seen || i === 9) return { now: now as bigint, rest };
      await nap(poll);
    }
  }
  /** Asks the contract first, so a refusal has its own name and costs nothing. Then the wallet asks the person. */
  async function send(address: Hex, abi: any, functionName: string, args: unknown[], value = 0n, sent?: (hash: Hex) => void) {
    const call = { address, abi, functionName, args, value, account } as any;
    for (let i = 0; ; i++) {
      try { await pub.simulateContract(call); break; } catch (e) { if (i === 2) throw e; await nap(poll); } // the node may not know the step before yet
    }
    const [gas, price] = await Promise.all([pub.estimateContractGas(call), pub.getGasPrice()]);
    const hash = await wallet.writeContract({ ...call, gas: (gas * 13n) / 10n, gasPrice: price > GAS_PRICE ? price : GAS_PRICE });
    sent?.(hash);
    const r = await pub.waitForTransactionReceipt({ hash, timeout: 180_000 });
    if (r.status !== "success") throw Error(`The transaction failed on chain: ${r.transactionHash}`);
    if (r.blockNumber > seen) seen = r.blockNumber;
    return r;
  }
  const exists = async (at: Hex) => ((await pub.getCode({ address: at })) ?? "0x") !== "0x";
  const card = () => read(place.card, cardAbi, "tokenIdOf", [account]).catch((e) => { if (e.walk?.((x: any) => x.name === "ContractFunctionRevertedError")) return 0n; throw e; }) as Promise<bigint>;
  const UNSTEADY = "This wallet does not sign the same way every time, so it would lose your secret. Please take an ordinary wallet with its own key.";
  /** Only a plain signature is the same every time. Wallets that are contracts themselves sign differently, and would lose the secret. */
  async function sign(spelling = account) {
    const message = secretText(spelling), signature = await wallet.signMessage({ message });
    if (!isAddressEqual(await recoverMessageAddress({ message, signature }).catch(() => zeroAddress), account)) throw Error(UNSTEADY);
    return new Identity(signature);
  }
  const identity = async () => (me ??= await sign());
  // Earlier versions signed the exact spelling from the provider. Only try the older forms for
  // an existing entry or request. Only keep an identity after checking against that public record.
  async function matching(matches: (id: Identity) => boolean, step?: (text: string) => void) {
    const id = await identity();
    if (matches(id)) return id;
    const older = new Set<Hex>([account.toLowerCase() as Hex, supplied]);
    older.delete(account);
    if (older.size) step?.("The wallet may ask you once or twice more to sign the same text, with other capital letters in your address. This is free.");
    for (const spelling of older) {
      const old = await sign(spelling);
      if (matches(old)) return me = old;
    }
    return undefined;
  }

  const self = {
    pub, account, exists,
    async facts(): Promise<Facts> {
      const quote = (q: Hex, usd: bigint) => ({ address: PORTAL, abi: portalAbi, functionName: "graduationFloorV2", args: [{ quoteToken: q, quotePriceUsd: usd, poolQuote: 10n ** 18n, poolToken: 5n * 10n ** 23n, totalSupply: 10n ** 24n, vaultFactory: zeroAddress }] });
      const [{ now, rest: [fee, list, deposit, [, usd], [, bnb]] }, gasPrice, balance] = await Promise.all([
        look([{ address: place.factory, abi: factoryAbi, functionName: "quoteCreationFee" }, { address: place.registry, abi: listAbi, functionName: "people" }, { address: place.registry, abi: listAbi, functionName: "deposit" },
          ...[USD, zeroAddress].map((q) => ({ address: PORTAL, abi: portalAbi, functionName: "launchQuoteConfig", args: [0, q] }))]),
        pub.getGasPrice(), pub.getBalance({ address: account })]);
      const { rest } = await look([quote(USD, usd), quote(zeroAddress, bnb)]);
      // The contract wants a tenth more than Flap's floor, because Flap can change the price it counts with.
      const [least, leastBnb] = rest.map((r) => (r.createFloorUsdWad * 11n * 10n ** 18n + 10n * r.quoteUsdWad - 1n) / (10n * r.quoteUsdWad)) as [bigint, bigint];
      return { fee, gasPrice: gasPrice > GAS_PRICE ? gasPrice : GAS_PRICE, list, deposit, balance, now, least: { usd: least, bnb: leastBnb } };
    },
    /** Active membership may shrink while the tree retains its depth. */
    proofDepth: async () => (await read(place.registry, listAbi, "snapshot"))[1] as bigint,
    /** Where this creator stands: no card, no entry, waiting, or on the list. */
    async standing() {
      const id = await card();
      if (!id) return { card: 0n, entry: 0n, admitFrom: 0n, seal: "0x" as Hex };
      const [entry, [sealed, admitFrom]] = await Promise.all([read(place.registry, listAbi, "commitmentOf", [id]), read(place.registry, listAbi, "requestOf", [id])]);
      return { card: id, entry: entry as bigint, admitFrom: admitFrom as bigint, seal: sealed as Hex };
    },
    /** Whether the entry on the list belongs to the secret this wallet signs. */
    recognised: (entry: bigint) => me?.commitment === entry,
    knows: async (entry: bigint, step?: (text: string) => void) => !!await matching((id) => id.commitment === entry, step),
    /** The creator's own place, because only people on the list can pay a ticket. Goes on where it stopped. */
    async join(step: (text: string) => void, restart?: () => Promise<boolean>) {
      step("Your wallet asks for a signature. It makes your secret for the list, and it is free.");
      let s = await self.standing();
      if (s.entry) { if (await self.knows(s.entry, step)) return s.entry; throw Error("Your place on the list was made with another secret, so this page cannot use it."); }
      let id = s.admitFrom ? await matching((old) => seal(old.commitment, s.card) === s.seal, step) : await identity();
      const replacing = !id;
      if (!id) {
        if (!restart || !await restart()) return null;
        const latest = await self.standing();
        if (s.card !== latest.card || s.seal !== latest.seal || s.admitFrom !== latest.admitFrom || latest.entry) return null;
        id = await identity();
      }
      if (!steady && (!s.admitFrom || replacing)) {
        // Wallets that split their key between several devices give a valid signature, but another one each time. Found out before anything is paid.
        step("Your wallet asks for the same signature once more. Some wallets sign differently each time and would lose your secret, so the page compares.");
        if ((await sign()).commitment !== id.commitment) { me = undefined; throw Error(UNSTEADY); }
        steady = true;
      }
      if (!s.card) {
        step("Next, your wallet asks for your test card. It stands in for the token Binance gives its verified users.");
        await send(place.card, cardAbi, "mint", [account]);
        for (let i = 0; !(s = await self.standing()).card && i < 9; i++) await nap(poll);
      }
      if (s.seal !== seal(id.commitment, s.card)) {
        step("Next, your wallet asks for your place on the list. The small deposit comes back if you leave the list.");
        await send(place.registry, listAbi, "join", [seal(id.commitment, s.card)], s.admitFrom ? 0n : DEPOSIT); // our own number, not what the node says
        const card = s.card;
        for (let i = 0; (s = await self.standing()).seal !== seal(id.commitment, card) && i < 9; i++) await nap(poll);
      }
      step("Newcomers wait 15 seconds on the test network. In earnest it is an hour.");
      while ((await pub.getBlock()).timestamp <= s.admitFrom) await nap(poll);
      step("Last, your wallet asks to open your entry. From then on it counts.");
      await send(place.registry, listAbi, "admit", [s.card, id.commitment]);
      for (let i = 0; !(await self.standing()).entry && i < 9; i++) await nap(poll);
      return id.commitment;
    },
    predict: (salt: Hex) => read(place.factory, factoryAbi, "predictLauncher", [account, salt]) as Promise<Hex>,
    data: (config: Config) => encodeFunctionData({ abi: portalAbi, functionName: "newLauncher", args: [place.factory, configData(config)] }),
    /** What the wallet would send. Throws the contract's own reason if it would be refused. Gives the gas it takes. */
    async rehearse(config: Config, value: bigint) {
      const call = { address: PORTAL, abi: portalAbi, functionName: "newLauncher", args: [place.factory, configData(config)], value, account } as any;
      const { result } = await pub.simulateContract(call);
      return { launcher: result as unknown as Hex, gas: await pub.estimateContractGas(call) };
    },
    create: (config: Config, value: bigint, sent: (hash: Hex) => void) => send(PORTAL, portalAbi, "newLauncher", [place.factory, configData(config)], value, sent),
    /** Only a launcher our factory made stands at the address the factory gives for its creator and salt. */
    async ours(launcher: Hex) {
      if (!(await exists(launcher))) return false;
      const [by, salt] = await Promise.all([read(launcher, launcherAbi, "creator"), read(launcher, launcherAbi, "launchSalt")]).catch(() => [zeroAddress, zeroAddress]);
      return by !== zeroAddress && isAddressEqual(await read(place.factory, factoryAbi, "predictLauncher", [by, salt]), launcher);
    },
    async state(launcher: Hex): Promise<State> {
      const { now, rest } = await look([...FIELDS.map((functionName) => ({ address: launcher, abi: launcherAbi, functionName })), { address: launcher, abi: launcherAbi, functionName: "tickets", args: [account] }, { address: place.registry, abi: listAbi, functionName: "people" }]);
      return { ...Object.fromEntries(FIELDS.map((f, i) => [f, rest[i]])), mine: rest[FIELDS.length], list: rest[FIELDS.length + 1], now } as State;
    },
    freeze: (launcher: Hex) => send(launcher, launcherAbi, "open", []),
    claim: (launcher: Hex) => send(launcher, launcherAbi, "claim", [account]),
    refund: (launcher: Hex) => send(launcher, launcherAbi, "refund", [account]),
    /** The creator's ticket, always the first and always public. */
    async first(launcher: Hex, s: State, step: (text: string) => void) {
      step("Your wallet asks for the same signature as before. It makes your secret again, so nothing had to be stored.");
      const group = frozenList(await read(place.registry, listAbi, "entriesBetween", [0n, 100_000n]), s.root);
      if (!group) throw Error("The frozen list could not be read. Please try again.");
      const id = await matching((old) => group.indexOf(old.commitment) >= 0, step);
      if (!id) throw Object.assign(Error("The frozen list has no entry with this secret."), { stranger: true });
      const dollars = !isAddressEqual(s.quoteToken, zeroAddress);
      if (dollars && !isAddressEqual(s.quoteToken, USD)) throw Error("This launch takes another token than test dollars. This page cannot pay with that.");
      if (dollars) {
        const [holds, allowed] = await Promise.all([read(s.quoteToken, usdAbi, "balanceOf", [account]), read(s.quoteToken, usdAbi, "allowance", [account, launcher])]);
        if (holds < s.ticket) { step("Next, your wallet asks for free test dollars."); await send(s.quoteToken, usdAbi, "mint", [account, s.ticket]); }
        if (allowed < s.ticket) { step("Next, your wallet asks whether the launch may take one ticket from you, and no more."); await send(s.quoteToken, usdAbi, "approve", [launcher, s.ticket]); }
      }
      step("Your browser makes the proof that you are on the list. That takes a few seconds…");
      const proof = await prove(id, group, account, launcher, files);
      step("Last, your wallet asks for the ticket itself.");
      await send(launcher, launcherAbi, "backAsCreator", proof, dollars ? 0n : s.ticket);
    },
  };
  return self;
}

/** Why something did not work, for people. */
const CHANGED_WALLET = "The wallet or network changed. Reconnect the same account on BNB Chain testnet.";
export function reason(e: any): string {
  if (e?.walk?.((cause: any) => cause.message === CHANGED_WALLET || cause.name === "ChainMismatchError") ||
      e?.message === CHANGED_WALLET || e?.details === CHANGED_WALLET || e?.name === "ChainMismatchError") return CHANGED_WALLET;
  const code = e?.walk?.((x: any) => typeof x.code === "number")?.code ?? e?.code;
  if (code === 4001 || /user (rejected|denied)|rejected by user/i.test(`${e?.message} ${e?.details}`)) return "refused";
  const name = e?.walk?.((x: any) => x.data?.errorName)?.data.errorName as string | undefined;
  const words: Record<string, string> = {
    InvalidConfig: "The contract refuses these settings.", BelowFlapsFloor: "All tickets together are too little for a pool on Flap. Flap may have changed its price just now. Take a higher ticket.",
    QuoteNotAccepted: "Flap does not accept this way of paying at the moment.", TooEarly: "It is too early, people can still join the list.", AlreadyOpen: "The list is frozen already.", ListTooShort: "The list is too short, it must hold twice as many people as the launch needs.",
    NotOpen: "The launch does not take tickets: it is over, or its list is not frozen.", AlreadyBacked: "You have paid a ticket already.", NothingToClaim: "There is nothing left to collect for this wallet.", RefundUnavailable: "The deadline has not passed yet.",
  };
  if (name) return words[name] ?? `The contract says ${name}.`;
  if (/insufficient funds|exceeds the balance/i.test(`${e?.message}`)) return "There is not enough test BNB in this wallet.";
  return String(e?.shortMessage ?? e?.details ?? e?.message ?? e).slice(0, 200).replace(/([^.!?…])$/, "$1.");
}
