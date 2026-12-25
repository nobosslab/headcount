// A private copy of BSC testnet in memory. Reads come from a public RPC, writes stay here.
import { createEVM } from "@ethereumjs/evm";
import { RPCStateManager } from "@ethereumjs/statemanager";
import { Common, Hardfork, Mainnet } from "@ethereumjs/common";
import { Address, bytesToHex, createAccount, hexToBytes } from "@ethereumjs/util";
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, keccak256, type Hex } from "viem";

// Name servers that filter, such as Quad9 and AdGuard, block the first of these addresses. Then the next one answers.
export const NODES = ["https://bsc-testnet-rpc.publicnode.com", "https://bsc-testnet.bnbchain.org", "https://bsc-testnet.drpc.org"];
let node = 0;
const at = (h: Hex) => new Address(hexToBytes(h));
const EMPTY = new Uint8Array(0);

const rpc = async (method: string, params: unknown[]): Promise<any> => {
  for (let i = 0; ; i++) {
    const asked = node;
    try {
      const r = await fetch(NODES[asked], { signal: AbortSignal.timeout(10_000), method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const j = (await r.json()) as any;
      if (j.result === undefined || j.result === null) throw Error(j.error?.message ?? `no answer to ${method}`);
      return j.result;
    } catch (e) {
      if (i === 5) throw e;
      // Many calls run at once. Only the first one that fails moves on, the others follow it.
      if (node === asked) node = (asked + 1) % NODES.length;
      await new Promise((r) => setTimeout(r, 300 * (i + 1)));
    }
  }
};

// Public nodes refuse eth_getProof, which the library uses for accounts. A contract created here has no storage
// on the real chain, so its empty slots are answered without asking.
class PublicState extends RPCStateManager {
  created = new Set<string>();
  seen: [string, string][] = [];
  tag = "latest";
  override async getAccountFromProvider(address: Address) {
    const a = address.toString();
    const [balance, nonce, code] = await Promise.all(
      ["eth_getBalance", "eth_getTransactionCount", "eth_getCode"].map((m) => rpc(m, [a, this.tag])),
    );
    if (code !== "0x") await this.putCode(address, hexToBytes(code));
    return createAccount({ balance: BigInt(balance), nonce: BigInt(nonce), codeHash: hexToBytes(keccak256(code)) });
  }
  override async clearStorage(address: Address) {
    this.created.add(address.toString());
    return super.clearStorage(address);
  }
  override async getStorage(address: Address, key: Uint8Array) {
    const known = this._caches.storage?.get(address, key);
    if (known !== undefined) return known;
    const a = address.toString();
    if (this.created.has(a)) return EMPTY;
    const slot = bytesToHex(key);
    this.seen.push([a, slot]);
    const value = hexToBytes(await rpc("eth_getStorageAt", [a, slot, this.tag]));
    await this.putStorage(address, key, value);
    return value;
  }
}

/** Accounts and slots of Flap's Portal that every launch reads, collected by script/practice.ts. */
export type Warm = { accounts: string[]; slots: [string, string][] };

export async function fork(warm?: Warm) {
  const head = await rpc("eth_getBlockByNumber", ["latest", false]);
  const common = new Common({ chain: { ...Mainnet, chainId: 97 }, hardfork: Hardfork.Cancun });
  const state = new PublicState({ provider: NODES[node], blockTag: BigInt(head.number), common });
  state.tag = head.number;
  const evm = await createEVM({ common, stateManager: state, allowUnlimitedContractSize: true });
  let now = BigInt(head.timestamp);
  const nobody = new Address(new Uint8Array(20));
  const errors: any[] = [];

  if (warm) {
    await Promise.all([
      ...warm.accounts.map((a) => state.getAccount(at(a as Hex))),
      ...warm.slots.map(([a, s]) => state.getStorage(at(a as Hex), hexToBytes(s as Hex))),
    ]);
  }

  async function send(from: Hex, to: Hex | undefined, data: Hex, value = 0n) {
    const header = {
      number: BigInt(head.number) + 1n, timestamp: now, coinbase: nobody, difficulty: 0n, prevRandao: new Uint8Array(32),
      gasLimit: 100_000_000n, baseFeePerGas: 0n, cliqueSigner: () => nobody, getBlobGasPrice: () => 1n,
    };
    const r = await evm.runCall({ caller: at(from), origin: at(from), to: to && at(to), data: hexToBytes(data), value, gasLimit: 60_000_000n, block: { header } as any });
    await evm.journal.cleanup();
    evm.transientStorage.clear();
    const x = r.execResult;
    const out = bytesToHex(x.returnValue) as Hex;
    if (x.exceptionError) {
      let name = out.slice(0, 74);
      try { name = decodeErrorResult({ abi: errors, data: out }).errorName; } catch {}
      throw Object.assign(Error(`${x.exceptionError.error}: ${name}`), { reason: name });
    }
    return { created: r.createdAddress?.toString() as Hex, out, gas: x.executionGasUsed };
  }
  return {
    block: Number(head.number), errors, send, state,
    deploy: async (from: Hex, code: Hex) => (await send(from, undefined, code)).created,
    write: (from: Hex, to: Hex, abi: any, functionName: string, args: unknown[] = [], value = 0n) =>
      send(from, to, encodeFunctionData({ abi, functionName, args }), value),
    read: async (to: Hex, abi: any, functionName: string, args: unknown[] = []): Promise<any> =>
      decodeFunctionResult({ abi, functionName, data: (await send("0x00000000000000000000000000000000c0de0000", to, encodeFunctionData({ abi, functionName, args }))).out }),
    fund: (a: Hex, balance: bigint) => state.putAccount(at(a), createAccount({ balance, nonce: 1n })),
    later: (seconds: number) => { now += BigInt(seconds); },
  };
}
