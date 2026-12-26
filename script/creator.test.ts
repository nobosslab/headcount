// The real creator client and viem, with an in-memory provider. Nothing is sent to a wallet or a node.
import { test, expect } from "bun:test";
import { encodeAbiParameters, parseEther, zeroAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { Identity } from "@semaphore-protocol/identity";
import { creator, reason, secretText, type Provider } from "../site/create.ts";
import { seal } from "../site/live.ts";

const address = (i: number) => ("0x" + i.toString(16).padStart(40, "0")) as Hex;
const place = { card: address(1), registry: address(2), core: address(3), presetId: "7", factory: address(4) };
const config = { name: "Trial", symbol: "TEST", meta: "", quoteToken: zeroAddress, people: 3n,
  ticket: parseEther("1"), joinSeconds: 0n, backSeconds: 3600n, salt: ("0x" + "0".repeat(64)) as Hex };
const owner = () => {
  for (;;) {
    const a = privateKeyToAccount(generatePrivateKey());
    if (/[A-F]/.test(a.address) && /[a-f]/.test(a.address)) return a;
  }
};
const error = (code: number) => Object.assign(Error("test wallet stopped"), { code });
function wallet(first = 4001, change?: "account" | "network") {
  const values: bigint[] = [];
  const who = owner(), messages: string[] = [], sends: { method: string; chain: string }[] = [];
  let network = "0x61", current = who.address, declined = false;
  const provider: Provider = { async request({ method, params }) {
    if (method === "eth_chainId") return network;
    if (method === "eth_accounts") return [current];
    if (method === "personal_sign") {
      if (declined) throw error(4001);
      const raw = params[0];
      messages.push(Buffer.from(raw.slice(2), "hex").toString("utf8"));
      return who.signMessage({ message: { raw } });
    }
    if (method === "eth_call") return encodeAbiParameters([{ type: "address" }], [address(8)]);
    if (method === "eth_estimateGas") return "0x186a0";
    if (method === "eth_gasPrice") return "0x5f5e100";
    if (method === "eth_sendTransaction" || method === "wallet_sendTransaction") {
      values.push(BigInt(params[0].value ?? "0x0"));
      sends.push({ method, chain: params[0].chainId });
      if (change === "network") network = "0x38";
      if (change === "account") current = address(32);
      throw error(method === "eth_sendTransaction" ? first : 4001);
    }
    throw Error("Unexpected method " + method);
  } };
  const lower = who.address.toLowerCase() as Hex;
  const upper = ("0x" + who.address.slice(2).toUpperCase()) as Hex;
  const app = (given = who.address) => creator(provider, given, place, undefined, 1);
  // Fixed form of the text used by earlier versions. A new helper cannot silently redefine the old data.
  const legacy = async (given: Hex) => new Identity(await who.signMessage({ message:
    `Headcount: my secret for the list of people\n\nSign this only on the Headcount page. It is free and sends nothing. Whoever gets this signature can find out which launches you back.\n\nWallet: ${given}\nNetwork: BNB Chain testnet` }));
  const tryLaunch = async () => {
    try { await app().create(config, 0n, () => { throw Error("A transaction was sent"); }); }
    catch (e) { return reason(e); }
    throw Error("Expected the mock to stop");
  };
  return { who, app, values, tryLaunch, legacy, lower, upper, sends, messages, decline: () => { declined = true; },
    changeNetwork: () => { network = "0x38"; }, changeAccount: () => { current = address(32); } };
}

for (const code of [-32601, -32602, -32000, -32004]) {
  test("both wallet methods must name testnet after provider response " + code, async () => {
    const w = wallet(code);
    expect(await w.tryLaunch()).toBe("refused");
    expect(w.sends).toEqual([{ method: "eth_sendTransaction", chain: "0x61" }, { method: "wallet_sendTransaction", chain: "0x61" }]);
  });
}
for (const change of ["network", "account"] as const) {
  test("no second request after a " + change + " change", async () => {
    const w = wallet(-32601, change);
    expect(await w.tryLaunch()).toBe("The wallet or network changed. Reconnect the same account on BNB Chain testnet.");
    expect(w.sends.map((s) => s.method)).toEqual(["eth_sendTransaction"]);
  });
}
test("a refusal stays final and a wrong network or changed account stops the first request", async () => {
  const w = wallet();
  expect(await w.tryLaunch()).toBe("refused"); expect(w.sends).toHaveLength(1);
  for (const action of ["changeNetwork", "changeAccount"] as const) {
    const q = wallet(); q[action]();
    expect(await q.tryLaunch()).toBe("The wallet or network changed. Reconnect the same account on BNB Chain testnet.");
    expect(q.sends).toHaveLength(0);
  }
});
test("new signatures use the same text after an account changes letter case", async () => {
  const w = wallet(), entry = (await w.legacy(w.who.address)).commitment;
  for (const raw of [w.lower, w.who.address, w.upper]) {
    const a = w.app(raw);
    expect(await a.knows(entry)).toBe(true);
    expect(a.account).toBe(w.who.address);
  }
  expect(w.messages).toEqual(Array(3).fill(secretText(w.who.address)));
  expect(w.sends).toHaveLength(0);
});
test("an older lowercase entry can be opened after a reload and is kept for the ticket", async () => {
  const w = wallet(), entry = (await w.legacy(w.lower)).commitment, a = w.app();
  expect(await a.knows(entry)).toBe(true);
  expect(await a.knows(entry)).toBe(true);
  expect(w.messages).toHaveLength(2); expect(w.sends).toHaveLength(0);
});
test("a known legacy spelling is tried only when the provider supplies it", async () => {
  const w = wallet(), entry = (await w.legacy(w.upper)).commitment;
  expect(await w.app(w.upper).knows(entry)).toBe(true);
  const x = wallet();
  expect(await x.app().knows(entry)).toBe(false); expect(x.sends).toHaveLength(0);
});
test("only explicit consent can start a mismatched request again, with no second deposit", async () => {
  const w = wallet(), a = w.app();
  const foreign = wallet(), id = await foreign.legacy(foreign.lower);
  a.standing = async () => ({ card: 8n, entry: 0n, admitFrom: 1n, seal: seal(id.commitment, 8n) });
  let choices = 0;
  const cancel = async () => { choices++; return false; };
  expect(await a.join(() => {}, cancel)).toBeNull();
  expect(choices).toBe(1);
  expect(w.sends).toHaveLength(0);
  expect(w.messages).toHaveLength(2);
  // A fresh start only asks for gas. The stub declines before anything is sent.
  await expect(a.join(() => {}, async () => { choices++; return true; })).rejects.toThrow();
  expect(choices).toBe(2);
  expect(w.sends).toEqual([{ method: "eth_sendTransaction", chain: "0x61" }]);
  expect(w.values).toEqual([0n]);
});
test("a refused signature never prompts a second signature or a transaction", async () => {
  const w = wallet(); w.decline();
  await expect(w.app().knows(1n)).rejects.toThrow();
  expect(w.messages).toHaveLength(0); expect(w.sends).toHaveLength(0);
});
