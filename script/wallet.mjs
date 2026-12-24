// A stand-in for a browser wallet, for tests. The page finds an injected wallet like any other, the key stays in this
// process, and `refuse` plays a person who says no.
import { hexToBigInt } from "viem";
import { generatePrivateKey, privateKeyToAccount, setSignEntropy } from "viem/accounts";

export const ask = async (rpc, method, params = []) => {
  const r = await (await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  if (r.error) throw Object.assign(Error(r.error.message), { code: r.error.code, data: r.error.data });
  return r.result;
};
/** `unsteady` signs validly, but differently each time, as wallets do that split their key. `old` puts it at window.ethereum only, else it announces itself (EIP-6963). `delay` is a person who thinks. */
export async function injectWallet(context, { key, rpc, chain = 97, connected = false, old = false, unsteady = false, networks = [97] }) {
  const w = { account: privateKeyToAccount(key), chain, connected, networks, refuse: [], sent: [], asked: [], delay: 0 };
  const human = ["eth_requestAccounts", "personal_sign", "eth_sendTransaction", "wallet_switchEthereumChain", "wallet_addEthereumChain"];
  async function answer(method, params) {
    if (human.includes(method)) {
      w.asked.push(method);
      if (w.delay) await new Promise((r) => setTimeout(r, w.delay));
      const i = w.refuse.indexOf(method);
      if (i >= 0) { w.refuse.splice(i, 1); throw Object.assign(Error("User rejected the request."), { code: 4001 }); }
    }
    switch (method) {
      case "eth_requestAccounts": w.connected = true; return [w.account.address];
      case "eth_accounts": return w.connected ? [w.account.address] : [];
      case "eth_chainId": return `0x${w.chain.toString(16)}`;
      case "wallet_switchEthereumChain": {
        const to = Number(params[0].chainId);
        if (!w.networks.includes(to)) throw Object.assign(Error("Unrecognized chain ID. Try adding the chain first."), { code: 4902 });
        w.chain = to; return null;
      }
      case "wallet_addEthereumChain": w.networks.push(Number(params[0].chainId)); w.chain = Number(params[0].chainId); return null;
      case "personal_sign": {
        if (unsteady) setSignEntropy(generatePrivateKey());
        try { return await w.account.signMessage({ message: { raw: params[0] } }); }
        finally { if (unsteady) setSignEntropy(`0x${"00".repeat(32)}`); } // steady again, viem has no way back to none
      }
      case "eth_sendTransaction": {
        const t = params[0], n = (x) => (x === undefined ? undefined : hexToBigInt(x));
        if (w.chain !== 97) throw Error("this stand-in signs for the test network only");
        if (t.chainId !== "0x61") throw Error("the transaction does not name its network");
        const nonce = Number(await ask(rpc, "eth_getTransactionCount", [w.account.address, "pending"]));
        const hash = await ask(rpc, "eth_sendRawTransaction", [await w.account.signTransaction({ chainId: 97, type: "legacy", to: t.to, data: t.data, value: n(t.value) ?? 0n, gas: n(t.gas), gasPrice: n(t.gasPrice), nonce })]);
        w.sent.push({ hash, to: t.to, value: n(t.value) ?? 0n });
        return hash;
      }
      default: if (w.chain !== 97) throw Error("asked another network"); return ask(rpc, method, params);
    }
  }
  await context.exposeFunction("__wallet", (method, params) => answer(method, params ?? []).then((result) => ({ result }), (e) => ({ error: { code: e.code ?? -32603, message: e.message, data: e.data } })));
  await context.addInitScript((old) => {
    const heard = {};
    const provider = {
      on: (event, f) => { (heard[event] ??= []).push(f); }, removeListener: () => {},
      request: async ({ method, params }) => { const r = await window.__wallet(method, params); if (r.error) throw Object.assign(new Error(r.error.message), r.error); return r.result; },
    };
    window.__heard = (event, x) => (heard[event] ?? []).forEach((f) => f(x));
    if (old) { window.ethereum = provider; return; }
    const say = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "headcount-test", name: "Test Wallet", rdns: "test.wallet", icon: "data:," }, provider }) }));
    window.addEventListener("eip6963:requestProvider", say); say();
  }, old);
  return w;
}
