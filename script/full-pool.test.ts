// The test network's transaction pool is full at times: bun test ./script/full-pool.test.ts
// The node then turns single payments away, or drops one it had taken. Later numbers of the same wallet wait for the missing one.
import { expect, test } from "bun:test";
import { custom, keccak256, parseTransaction, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { live, TAP } from "../site/live.ts";
import place from "../site/place.json" with { type: "json" };

/** A node with a pool. `refuse` and `drop` say how often each number is turned away, or taken and lost. */
function node({ refuse = {}, drop = {} }: { refuse?: Record<number, number>; drop?: Record<number, number> }) {
  const pool = new Map<number, Hex>(), first = 443, sent: Hex[] = [];
  const mined = (hash: Hex) => { for (let n = first; pool.has(n); n++) if (pool.get(n) === hash) return true; return false; };
  const transport = custom({
    async request({ method, params }: { method: string; params: any[] }) {
      if (method === "eth_chainId") return "0x61";
      if (method === "eth_getTransactionCount") return `0x${first.toString(16)}`;
      if (method === "eth_getTransactionReceipt") return mined(params[0]) ? { transactionHash: params[0], status: "0x1", blockNumber: "0x1", transactionIndex: "0x0", logs: [], gasUsed: "0x5208", cumulativeGasUsed: "0x5208", effectiveGasPrice: "0x1", type: "0x0" } : null;
      if (method !== "eth_sendRawTransaction") throw Error(`not asked for: ${method}`);
      const raw = params[0] as Hex, hash = keccak256(raw), nonce = Number(parseTransaction(raw).nonce);
      sent.push(raw);
      if ((refuse[nonce] ?? 0) > 0) { refuse[nonce]!--; throw Object.assign(Error("txpool is full"), { code: -32000 }); }
      if ((drop[nonce] ?? 0) > 0) { drop[nonce]!--; return hash; }
      pool.set(nonce, hash);
      return hash;
    },
  }, { retryCount: 0 });
  return { transport, sent };
}
const four = () => Array.from({ length: 4 }, () => [privateKeyToAccount(generatePrivateKey()).address, "join"] as [Hex, "join"]);
const soon = (work: Promise<unknown>) => Promise.race([work.then(() => "paid"), new Promise((done) => setTimeout(done, 2500, "still waiting"))]);

test("a payment the full pool turns away is sent again, and the later ones do not wait for nothing", async () => {
  const { transport, sent } = node({ refuse: { 443: 3 } }), who = four();
  expect(await soon(live(place as any, transport, 10).change(...who))).toBe("paid");
  expect(sent.length).toBe(7);
  expect(new Set(sent).size).toBe(4); // the same signed bytes, so nobody is paid twice
});
test("a payment the node took and lost is sent again", async () => {
  const { transport, sent } = node({ drop: { 444: 1 } });
  expect(await soon(live(place as any, transport, 10).change(...four()))).toBe("paid");
  expect(new Set(sent).size).toBe(4);
});
test("a payment that was turned away but had arrived counts once", async () => {
  let asked = 0; const { transport, sent } = node({}), known = custom({
    async request(r: any) {
      if (r.method !== "eth_sendRawTransaction" || Number(parseTransaction(r.params[0]).nonce) !== 443) return (transport({} as any) as any).request(r);
      if (asked++ === 0) { await (transport({} as any) as any).request(r); throw Error("txpool is full"); }
      throw Error("already known");
    },
  }, { retryCount: 0 });
  expect(await soon(live(place as any, known, 10).change(...four()))).toBe("paid");
  expect(new Set(sent).size).toBe(4);
});
test("another refusal still ends the visit at once", async () => {
  const transport = custom({ async request({ method }: any) { if (method === "eth_getTransactionCount") return "0x1"; throw Error("insufficient funds for gas"); } }, { retryCount: 0 });
  await expect(live(place as any, transport, 10).change(...four())).rejects.toThrow("The tap that pays the fees is empty.");
  expect(TAP.address).toMatch(/^0x/);
});
