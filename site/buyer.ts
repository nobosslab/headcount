// A buyer brings two funded addresses. Only the public addresses, intent and signed bytes cross the signing boundary.
// Both transports are supplied by the page through Nym. The test substitutes a local fork.
import { formatEther, isAddressEqual, keccak256, parseAbi, parseEventLogs, type Hex, type Transport } from "viem";
import { Identity } from "@semaphore-protocol/identity";
import { creator } from "./create.ts";
import { flap, mineSalt } from "./flap.ts";
import { frozenList, live, playedPerson, prove, seal, seatsAbi, TAP, USD, usdAbi, vaultAbi, type Place } from "./live.ts";
import { plan, verifyOrder, type Order, type Action } from "./orders.ts";
import place from "./place.json" with { type: "json" };

export type Target = { kind: "flap"; launch: Hex } | { kind: "four"; launch: Hex; seats: Hex; vault: Hex };
export type Sign = (o: Order) => Promise<unknown>;
export type Receipt = { action: Order["action"]; hash: Hex };
const requested = parseAbi(["event Requested(uint256 indexed tokenId, bytes32 seal, uint256 admitFrom)"]);
const same = isAddressEqual;
export function distinct(a: Hex, b?: Hex) {
  if (same(a, TAP.address) || (b && (same(b, TAP.address) || same(a, b)))) throw Error("Use different addresses for A and B, both separate from the public tap.");
}
export function buyer(transport: Transport, files: string, say: (text: string) => void, poll = 800) {
  const net = place as Place, service = flap(net, transport, poll, files, true), four = live(net, transport, poll, files, true);
  const { pub, read, settled, nap } = service;
  // The legacy adapter also has wallet methods. Give its views a read-only
  // channel over the existing tunnel and never expose its signing methods.
  const app = (address: Hex) => {
    const { facts, proofDepth, standing, state, ours, exists, predict, data, rehearse } = creator({
      async request(r) {
        if (!/^eth_(call|chainId|blockNumber|getCode|getBalance|gasPrice|estimateGas|getBlockByNumber|getBlockByHash)$/.test(r.method))
          throw Error("The launch view only reads the chain.");
        return pub.request(r as any);
      },
    }, address, net, files, poll);
    return { facts, proofDepth, standing, state, ours, exists, predict, data, rehearse };
  };
  async function check(address: Hex, min: bigint) {
    distinct(address);
    const [chain, pending, mined, balance] = await Promise.all([pub.getChainId(), pub.getTransactionCount({ address, blockTag: "pending" }),
      pub.getTransactionCount({ address, blockTag: "latest" }), pub.getBalance({ address })]);
    if (chain !== 97) throw Error("Expected BNB testnet 97. Nothing signed.");
    if (pending !== mined) throw Error("A transaction is still pending. Let it settle before continuing.");
    if (balance < min) throw Error("This address needs at least " + formatEther(min) + " test BNB. Fund it separately and try again.");
    return pending;
  }
  async function act(address: Hex, action: Action, sign: Sign, record: (r: Receipt) => void, review?: () => Promise<void>) {
    const order: Order = { ...action, chain: 97, address, nonce: 0 };
    const { total } = plan(order);
    order.nonce = await check(address, total);
    const raws = await verifyOrder(order, await sign(order));
    await review?.(); // terms or deadlines can change while the signer is offline
    if (order.nonce !== await check(address, total)) throw Error("The nonce changed while signing. Please check the account and try again.");
    const start = Date.now();
    for (const [i, raw] of raws.entries()) {
      say("Sending through Nym and checking receipt " + (i + 1) + " of " + raws.length + "…");
      const hash = keccak256(raw);
      record({ action: action.action, hash });
      if ((await pub.sendRawTransaction({ serializedTransaction: raw })) !== hash) throw Error("Unexpected transaction hash.");
      const r = await settled(hash, action.action);
      if (action.action === "join" && i === 0) {
        const [request] = parseEventLogs({ abi: requested, logs: r.logs, eventName: "Requested" });
        if (!request) throw Error("No request was recorded. Check your card.");
        say("Your deposit arrived. Waiting the 15 seconds the list requires…");
        await waitUntil(request.args.admitFrom);
      }
    }
    return { hash: keccak256(raws.at(-1)!), ms: Date.now() - start };
  }
  async function waitUntil(time: bigint) {
    const now = (await pub.getBlock()).timestamp;
    if (time > now) await nap(Number(time - now) * 1000 + 1500);
  }
  async function join(a: Hex, id: Identity, sign: Sign, record: (r: Receipt) => void) {
    const list = app(a);
    await check(a, 0n);
    let s = await list.standing();
    if (!s.card) {
      await act(a, { action: "card" }, sign, record);
      for (let i = 0; !(s = await list.standing()).card && i < 6; i++) await nap(poll);
      if (!s.card) throw Error("The new card has not appeared yet. Reload to continue.");
    }
    if (s.entry) {
      if (s.entry !== id.commitment) throw Error("This card already has a different entry. Use its original browser.");
      return;
    }
    if (s.admitFrom) {
      if (s.seal !== seal(id.commitment, s.card)) throw Error("Another request is pending for this card. Use its original browser.");
      await waitUntil(s.admitFrom);
    }
    await act(a, { action: s.admitFrom ? "admit" : "join", card: String(s.card), commitment: String(id.commitment) }, sign, record);
    for (let i = 0; i < 7; i++) {
      if ((await list.standing()).entry === id.commitment) return;
      await nap(poll);
    }
    throw Error("Your receipt arrived. The node has not shown the entry yet. Reload to check.");
  }
  async function proofFor(id: Identity, address: Hex, launch: Hex, root: bigint) {
    const group = frozenList(await service.list(), root);
    if (!group || group.indexOf(id.commitment) < 0) throw Error("Your entry is missing from this frozen list. Check the launch or join before it freezes.");
    say("Making a membership proof for this address in your browser…");
    const [mark, points] = await prove(id, group, address, launch, files);
    return { mark: String(mark), points: points.map(String) };
  }
  /** One existing card for the creator and three existing cards played by the page. A and B are never handed to the tap. */
  async function start(kind: "four" | "flap"): Promise<Target> {
    const host = service.wallet(), other = Array.from({ length: 3 }, () => service.wallet());
    say("Making a launch on the test network. This page plays the creator and three buyers…");
    if (kind === "four") {
      const l = await four.open(host, other);
      const leader = await four.sit(l, playedPerson(0), host);
      if (!leader.hash) throw Error("The creator could not take the first seat.");
      say("Three played buyers take their seats. The last one is yours…");
      const sold = await Promise.all(other.map((w, i) => four.sit(l, playedPerson(i + 1), w)));
      if (sold.some((s) => !s.hash)) throw Error("A played buyer could not take a seat.");
      await four.giveBack([host, ...other]).catch(() => {});
      return { kind, launch: l.token, seats: l.seats, vault: l.vault };
    }
    const l = await service.open(host, await mineSalt(), other);
    await service.back(l, playedPerson(0), host, "creator");
    say("Three played buyers take their seats. The last one is yours…");
    await Promise.all(other.map((w, i) => service.back(l, playedPerson(i + 1), w)));
    await service.giveBack([host, ...other]).catch(() => {});
    return { kind, launch: l.launcher };
  }
  async function inspect(target: Target, b: Hex) {
    const launch = target.launch;
    await check(b, 0n);
    if (target.kind === "four") {
      const [root, left, cap, held, phase, count] = await Promise.all([read(target.seats, seatsAbi, "root"), read(target.vault, vaultAbi, "remainingForSale"),
        read(target.seats, seatsAbi, "cap"), read(launch, usdAbi, "balanceOf", [b]), read(target.vault, vaultAbi, "phase"), read(target.seats, seatsAbi, "people")]);
      const done = !!held && Number(phase) === 3;
      return { root: root as bigint, amount: left as bigint, held: held as bigint, count: Number(count), total: 5, token: launch,
        step: done ? "done" : !held && left > 0n && left <= cap && Number(count) === 4 ? "four" : "wait" } as const;
    }
    const view = app(b);
    if (!await view.ours(launch)) throw Error("Unrecognised launcher. Use the address from a Headcount creator on Flap.");
    const s = await view.state(launch);
    if (!same(s.quoteToken, USD)) throw Error("This page pays in test dollars only.");
    const held = s.launched ? await read(s.token, usdAbi, "balanceOf", [b]) as bigint : 0n;
    const after = !!s.root && s.now >= s.backDeadline;
    return { root: s.root as bigint, amount: s.ticket as bigint, held, count: Number(s.backers), total: Number(s.peopleNeeded), token: s.token as Hex,
      step: s.launched ? (s.mine ? "claim" : held ? "done" : "closed")
        : after ? (s.mine ? "refund" : "closed")
        : s.mine ? "paid" : !s.root || !s.creatorSeated ? "wait" : "flap" } as const;
  }
  async function next(target: Target, b: Hex, id: Identity, sign: Sign, record: (r: Receipt) => void) {
    const view = await inspect(target, b);
    const action = view.step, launch = target.launch;
    if (action === "claim" || action === "refund") return act(b, { action, launch }, sign, record);
    if (action !== "four" && action !== "flap") throw Error("This launch is not taking payments now. Check its status.");
    const proof = await proofFor(id, b, launch, view.root);
    return act(b, { action, launch, amount: String(view.amount), ...proof }, sign, record);
  }
  return { check, join, start, inspect, next, nap, view: app, act, proofFor };
}
