// Shared by testnet.ts and openfour.ts: twelve people, all played by us, join one list on BNB's public test network.
// With an RPC address as argument everything happens on that anvil fork and nothing is written.
// The key in .testnet-key is for the test network only. People and wallets are derived from it.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { concat, createPublicClient, createWalletClient, encodeAbiParameters, encodeFunctionData, formatEther, http, keccak256, parseAbi, parseEther, toHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { Identity } from "@semaphore-protocol/identity";
import { Group } from "@semaphore-protocol/group";
import { DEPOSIT, GAS_PRICE, playedPerson, seal } from "../site/live.ts";
import contracts from "../site/contracts.json" with { type: "json" };

const here = (p: string) => new URL(`../${p}`, import.meta.url);
export const rehearsal = process.argv[2];
const rpc = http(rehearsal ?? "https://bsc-testnet-rpc.publicnode.com", { retryCount: 5 });
const root = readFileSync(here(".testnet-key"), "utf8").trim() as Hex;
export const pub = createPublicClient({ chain: bscTestnet, transport: rpc, pollingInterval: rehearsal ? 50 : 1000 });
if ((await pub.getChainId()) !== 97) throw Error("This key is for the test network only");

/** Newcomers wait 15 seconds here, an hour in earnest. */
export const ON_LIST = 12, WAIT = 15;
export const USD: Hex = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
export const usdAbi = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const { registry: REG, verifier: VER, poseidon: POS, babt: CARD } = contracts as any;
const key = (kind: string, i: number) => keccak256(concat([root, toHex(`${kind} ${i}`)]));
export const boss = privateKeyToAccount(root);
export const people = Array.from({ length: ON_LIST }, (_, i) => ({
  verified: i ? privateKeyToAccount(key("verified", i)) : boss,
  wallet: i ? privateKeyToAccount(key("wallet", i)) : boss,
  // The last four have public secrets: the page plays them in every live launch.
  id: i < ON_LIST - 4 ? new Identity(key("identity", i)) : playedPerson(i - (ON_LIST - 4)),
}));

export type State = Record<string, { hash: Hex; address?: Hex; block?: number }>;
const file = here("site/testnet.json");
export const state: State = !rehearsal && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
export const save = () => { if (!rehearsal) writeFileSync(file, JSON.stringify(state, null, 1) + "\n"); };
let gas = 0n;

const queue = new Map<Hex, Promise<unknown>>(), nonces = new Map<Hex, number>();
/** Sends one transaction under a name, once. A saved hash is waited for, never sent again.
 *  Each sender sends in the order of the calls, so independent transactions can wait for their blocks together. */
export async function once(name: string, from: typeof boss, tx: { to?: Hex; data?: Hex; value?: bigint; gas?: bigint }) {
  if (!state[name]) {
    const send = (queue.get(from.address) ?? Promise.resolve()).then(async () => {
      const wallet = createWalletClient({ account: from, chain: bscTestnet, transport: rpc });
      const nonce = nonces.get(from.address) ?? await pub.getTransactionCount({ address: from.address, blockTag: "pending" });
      state[name] = { hash: await wallet.sendTransaction({ ...tx, nonce, gasPrice: GAS_PRICE } as any) };
      nonces.set(from.address, nonce + 1);
      save();
    });
    queue.set(from.address, send);
    await send;
  }
  const r = await pub.waitForTransactionReceipt({ hash: state[name]!.hash, timeout: 120_000 });
  if (r.status !== "success") throw Error(`${name} failed: ${r.transactionHash}`);
  state[name]!.block = Number(r.blockNumber);
  if (r.contractAddress) state[name]!.address = r.contractAddress;
  gas += r.gasUsed;
  save();
  console.log(`${name.padEnd(22)} ${String(r.gasUsed).padStart(9)} gas  ${r.transactionHash}`);
  return r;
}
export const call = (name: string, from: typeof boss, to: Hex, abi: any, functionName: string, args: unknown[] = [], value = 0n, gas?: bigint) =>
  once(name, from, { to, value, gas, data: encodeFunctionData({ abi, functionName, args } as any) });
export const deploy = async (name: string, data: Hex) => (await once(name, boss, { data })).contractAddress!;
export const read = (address: Hex, abi: any, functionName: string, args: unknown[] = []) => pub.readContract({ address, abi, functionName, args } as any) as Promise<any>;
export const until = async (time: bigint) => {
  if (rehearsal) return void await fetch(rehearsal, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "evm_setNextBlockTimestamp", params: [Number(time) + 1] }) });
  while ((await pub.getBlock()).timestamp < time) await new Promise((r) => setTimeout(r, 3000));
};

export const before = await pub.getBalance({ address: boss.address });
console.log(`${boss.address} holds ${formatEther(before)} test BNB`);
const link = (code: Hex, lib: Hex) => code.replace(/__\$[0-9a-f]{34}\$__/g, lib.slice(2).toLowerCase()) as Hex;
export const [poseidon, verifier, card] = await Promise.all([deploy("poseidon", POS.code), deploy("verifier", VER.code), deploy("card", CARD.code)]);
export const registry = await deploy("registry", concat([link(REG.code, poseidon), encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "uint256" }], [card, BigInt(WAIT), DEPOSIT])]));

export const all = (n: number, f: (i: number) => Promise<unknown>) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
await all(ON_LIST, (i) => call(`card ${i}`, boss, card, CARD.abi, "mint", [people[i]!.verified.address]));
await all(ON_LIST, async (i) => {
  if (i) await once(`fund verified ${i}`, boss, { to: people[i]!.verified.address, value: parseEther("0.00005") });
  await call(`join ${i}`, people[i]!.verified, registry, REG.abi, "join", [seal(people[i]!.id.commitment, BigInt(i + 1))], DEPOSIT);
});
const waits = await Promise.all(people.map((_, i) => read(registry, REG.abi, "requestOf", [BigInt(i + 1)])));
const ready = waits.map((w) => w[1] as bigint).reduce((a, b) => (a > b ? a : b));
if (ready) await until(ready);
// Fixed gas: the cost depends on the entries before it, which are not in a block yet when this is estimated.
await all(ON_LIST, (i) => call(`admit ${i}`, boss, registry, REG.abi, "admit", [BigInt(i + 1), people[i]!.id.commitment], 0n, 350_000n));

export const group = new Group(people.map((p) => p.id.commitment));
export const report = async () => `${gas} gas, spent ${formatEther(before - (await pub.getBalance({ address: boss.address })))} test BNB`;
