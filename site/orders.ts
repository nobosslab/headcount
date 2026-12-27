// Shared by the buyer and the offline signer. No network or chain provider here.
// Accept a small set of typed actions. Never sign arbitrary calldata, even on the test network.
import { encodeAbiParameters, encodeFunctionData, formatEther, getAddress, isAddressEqual, keccak256, parseAbi, parseEther, parseTransaction, recoverTransactionAddress, serializeTransaction, zeroAddress, type Hex } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { configData, type Config } from "./launch-config.ts";
import { PORTAL, tokenAt } from "./salt.ts";
import contracts from "./place.json" with { type: "json" };

export const CREATE_FEE = parseEther("0.005");
const factory = getAddress(contracts.factory);
const card = getAddress(contracts.card), registry = getAddress(contracts.registry), core = getAddress(contracts.core);
const usd: Hex = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
const deposit = parseEther("0.00001"), raise = parseEther("2000"), gasPrice = 100_000_000n;
const abi = parseAbi([
  "function mint(address)", "function join(bytes32) payable", "function admit(uint256,uint256)",
  "function mint(address,uint256)", "function approve(address,uint256) returns (bool)",
  "function buy(address,uint256,uint256,uint256,bytes) payable",
  "function newLauncher(address,bytes) payable", "function open()", "function backAsCreator(uint256,uint256[8]) payable",
  "function back(address,uint256,uint256[8]) payable", "function claim(address)", "function refund(address)",
]);
type LaunchTerms = { name: string; symbol: string; meta: string; salt: Hex; people: string; ticket: string; joinSeconds: string; backSeconds: string };
export type Order = { chain: 97; address: Hex; nonce: number; action: "card" | "join" | "admit" | "four" | "flap" | "claim" | "refund" | "create" | "freeze" | "first";
  terms?: LaunchTerms;
  card?: string; commitment?: string; launch?: Hex; amount?: string; mark?: string; points?: string[] };
export type Action = Omit<Order, "chain" | "address" | "nonce">;
const uint = (value?: string) => {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,77}$/.test(value) || BigInt(value) >= 1n << 256n) throw Error("Bad amount or proof.");
  return BigInt(value);
};
const address = (value?: string) => {
  if (typeof value !== "string" || !/^0x[0-9a-f]{40}$/i.test(value) || value === zeroAddress) throw Error("Use a full public address.");
  return getAddress(value);
};
// Only the test-dollar path can be completed by the buyer page. A changed fee or
// payment asset requires a new review. Never copy arbitrary calldata into the signer.
export function newLaunchOrder(c: Config, fee: bigint): Action {
  if (fee !== CREATE_FEE || !isAddressEqual(c.quoteToken, usd)) throw Error("Expected Flap’s 0.005 test BNB fee and test-dollar tickets.");
  const { name, symbol, meta, salt, people, ticket, joinSeconds, backSeconds } = c;
  const terms = { name, symbol, meta, salt, people: String(people), ticket: String(ticket), joinSeconds: String(joinSeconds), backSeconds: String(backSeconds) };
  parseTerms(terms);
  return { action: "create", terms };
}
function parseTerms(terms?: LaunchTerms): Config {
  if (!terms) throw Error("Missing launch terms.");
  const { name, symbol, meta, salt } = terms;
  for (const [value, limit] of [[name, 64], [symbol, 16], [meta, 256]] as const) {
    if (typeof value !== "string" || value !== value.trim() || new TextEncoder().encode(value).length > limit ||
        /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/u.test(value))
      throw Error("Check the launch text.");
  }
  if (!name || !symbol || typeof salt !== "string" || !/^0x[0-9a-f]{64}$/i.test(salt) || !BigInt(salt) || !tokenAt(salt).endsWith("7777"))
    throw Error("Check the name, symbol and token address.");
  const people = uint(terms.people), ticket = uint(terms.ticket);
  const joinSeconds = terms.joinSeconds === "0" ? 0n : uint(terms.joinSeconds), backSeconds = uint(terms.backSeconds);
  if (people < 3n || people > 128n || ticket > raise || people * ticket < parseEther("1650") || joinSeconds > 2592000n || backSeconds > 2592000n)
    throw Error("Expected 3–128 seats, 1,650 test dollars total or more, at most 2,000 per ticket and windows up to 30 days.");
  return { name, symbol, meta, salt, quoteToken: usd, people, ticket, joinSeconds, backSeconds };
}

export function plan(order: Order) {
  if (order.chain !== 97 || !Number.isSafeInteger(order.nonce) || order.nonce < 0 || order.nonce > 2147483647)
    throw Error("Only chain 97 with a valid nonce.");
  const who = address(order.address);
  const tx = (to: Hex, method: string, args: unknown[], gas: bigint, value = 0n) => ({
    type: "legacy" as const, chainId: 97 as const, nonce: order.nonce, gasPrice, gas, to, value,
    data: encodeFunctionData({ abi, functionName: method, args } as any),
  });
  const steps: ReturnType<typeof tx>[] = [];
  let label = "";
  switch (order.action) {
    case "create": {
      const c = parseTerms(order.terms);
      steps.push(tx(PORTAL, "newLauncher", [factory, configData(c)], 800_000n, CREATE_FEE));
      label = [
        "Create a public Flap launch via factory " + factory + ". Flap keeps 0.005 test BNB.",
        "Token " + JSON.stringify(c.name) + " (" + JSON.stringify(c.symbol) + ") at " + tokenAt(c.salt),
        "Metadata " + JSON.stringify(c.meta),
        String(c.people) + " tickets × " + formatEther(c.ticket) + " test dollars",
        "Minimum join time " + c.joinSeconds + " seconds. Payment window " + c.backSeconds + " seconds from freeze.",
      ].join("\n");
      break;
    }
    case "freeze":
      steps.push(tx(address(order.launch), "open", [], 250_000n));
      label = "Freeze the list now. New entries cannot buy in this launch.";
      break;
    case "card":
      steps.push(tx(card, "mint", [who], 150_000n));
      label = "Mint one test card for this address";
      break;
    case "join":
    case "admit": {
      const id = uint(order.card), secret = uint(order.commitment);
      if (order.action === "join") {
        const seal = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [secret, id]));
        steps.push(tx(registry, "join", [seal], 140_000n, deposit));
      }
      steps.push(tx(registry, "admit", [id, secret], 400_000n));
      label = (order.action === "join" ? "Deposit 0.00001 test BNB and register" : "Finish registering") + " card " + id;
      break;
    }
    case "first":
    case "flap":
    case "four": {
      const launch = address(order.launch), amount = uint(order.amount), mark = uint(order.mark);
      if (!Array.isArray(order.points) || order.points.length !== 8) throw Error("Expected eight proof coordinates.");
      const points = order.points.map(uint);
      const four = order.action === "four", spender = four ? core : launch, cost = four ? raise : amount;
      if (four && amount > parseEther("160000000")) throw Error("Above the cap for one seat.");
      if (cost > raise) throw Error("At most 2,000 test dollars per payment.");
      steps.push(tx(usd, "mint", [who, cost], 90_000n), tx(usd, "approve", [spender, cost], 70_000n));
      if (four) {
        const proof = encodeAbiParameters([{ type: "uint256" }, { type: "uint256[8]" }], [mark, points] as any);
        steps.push(tx(core, "buy", [launch, amount, cost, 0n, proof], 4_500_000n));
      } else if (order.action === "first") steps.push(tx(launch, "backAsCreator", [mark, points], 550_000n));
      else steps.push(tx(launch, "back", [who, mark, points], 6_500_000n));
      label = (order.action === "first" ? "Creator · First ticket in public. " : "B · ") + "Mint " + formatEther(cost) + " test dollars and approve " + spender + " for that amount. " +
        (four ? "Buy " + formatEther(amount) + " units of " + launch + " on the OpenFour copy. Unused allowance may remain." : "Pay one Flap ticket to that launcher.");
      break;
    }
    case "claim":
    case "refund":
      steps.push(tx(address(order.launch), order.action, [who], 250_000n));
      label = (order.action === "claim" ? "Claim tokens" : "Recover ticket") + " for this address";
      break;
    default: throw Error("Unknown step.");
  }
  const total = steps.reduce((s, t) => s + t.gas * t.gasPrice + t.value, 0n);
  return { who, total, steps: steps.map((t, i) => ({ ...t, nonce: t.nonce + i })),
    text: [label, "From " + who, "BNB testnet 97 · at most " + formatEther(total) + " test BNB with gas", ...steps.map((t, i) => "#" + (order.nonce + i) + " → " + t.to)].join("\n") };
}
export async function signOrder(order: Order, signer: PrivateKeyAccount) {
  const { who, steps } = plan(order);
  if (!isAddressEqual(signer.address, who)) throw Error("The requested address and the key do not match.");
  return Promise.all(steps.map((tx) => signer.signTransaction(tx)));
}
/** Verify every byte and signer before submitting even the first transaction. */
export async function verifyOrder(order: Order, reply: unknown): Promise<Hex[]> {
  const { who, steps } = plan(order);
  if (!Array.isArray(reply) || reply.length !== steps.length) throw Error("The number of signed transactions differs.");
  for (const [i, raw] of reply.entries()) {
    if (typeof raw !== "string" || !/^0x[\da-f]{20,3000}$/i.test(raw)) throw Error("Expected a signed transaction.");
    const parsed = parseTransaction(raw as Hex);
    if (parsed.type !== "legacy" || parsed.chainId !== 97 || !parsed.r || !parsed.s || !parsed.v ||
      serializeTransaction(steps[i]!, { r: parsed.r, s: parsed.s, v: parsed.v }) !== raw ||
      !isAddressEqual(await recoverTransactionAddress({ serializedTransaction: raw as Hex }), who))
      throw Error("Different account or transaction.");
  }
  return reply as Hex[];
}
