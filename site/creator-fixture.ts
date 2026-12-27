// Local historical fixture for script/create-check.mjs only. Never imported by the site.
// Keep the original injected-wallet checks for existing EIP-1193 consumers of create.ts.
import type { Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { creator, reason, type Provider } from "./create.ts";
import type { Place } from "./live.ts";
import { choose, say } from "./ui.ts";
export const offline = false;
type Wallet = { info: { name: string; rdns: string }; provider: Provider };
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const out = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noreferrer noopener">${text}</a>`;
const store = {
  get: <T>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(`headcount-create-${key}`)!); } catch { return null; } },
  set: (key: string, value: unknown) => { try { value === null ? localStorage.removeItem(`headcount-create-${key}`) : localStorage.setItem(`headcount-create-${key}`, JSON.stringify(value)); } catch { /* a private window without storage */ } },
};
async function wallets(): Promise<Wallet[]> {
  const found = new Map<string, Wallet>();
  addEventListener("eip6963:announceProvider", (e: any) => { if (e.detail?.provider?.request && e.detail.info) found.set(e.detail.info.uuid ?? e.detail.info.rdns, e.detail); });
  dispatchEvent(new Event("eip6963:requestProvider"));
  await nap(300);
  const old = (window as any).ethereum as Provider | undefined;
  if (!found.size && old?.request) found.set("old", { info: { name: "your wallet", rdns: "old" }, provider: old });
  return [...found.values()].slice(0, 6);
}

async function connect(): Promise<{ provider: Provider; account: Hex }> {
  for (let all = await wallets(), text = ""; ; all = await wallets()) {
    if (!all.length) {
      say(`There is no wallet in this browser. To open a launch you need one, for example MetaMask, and about 0.006 test BNB. BNB Chain's ${out("https://www.bnbchain.org/en/testnet-faucet", "faucet")} gives test BNB away, but wants to see a little real BNB on the address. On a phone, open this page in the browser inside your wallet. Without a wallet you can <a href="flap.html">take a seat in a launch</a>.`);
      await choose("Look for a wallet again");
      continue;
    }
    const before = store.get<string>("wallet"), known = all.find((w) => w.info.rdns === before);
    if (known) {
      const [account] = await known.provider.request({ method: "eth_accounts" }).catch(() => []) as Hex[];
      if (account) return { provider: known.provider, account };
    }
    say(text || "Connect the wallet that will be the creator. Everybody will see its address. You need about 0.006 test BNB, 0.005 of it is Flap's fee.");
    const w = all[await choose(...all.map((x) => `Connect ${x.info.name}`))]!;
    say("Your wallet asks whether this page may see your address…");
    try {
      const [account] = await w.provider.request({ method: "eth_requestAccounts" }) as Hex[];
      if (!account) throw Error("The wallet gave no address.");
      store.set("wallet", w.info.rdns);
      return { provider: w.provider, account };
    } catch (e: any) {
      const why = reason(e);
      text = why === "refused" ? "You said no in the wallet, so this page cannot see your address. Nothing happened." : e?.code === -32002 ? "Your wallet is asking already. Open it and answer there, then press the button again." : `The wallet did not connect: ${safe(why)}`;
    }
  }
}

const CHAIN = `0x${bscTestnet.id.toString(16)}`;
async function rightNetwork(provider: Provider) {
  for (let text = ""; ;) {
    const now = Number(await provider.request({ method: "eth_chainId" }));
    if (now === bscTestnet.id) return;
    say(`${text} Your wallet is on ${({ 1: "Ethereum", 56: "BNB Chain's main network" } as Record<number, string>)[now] ?? `network number ${now}`}. This page works on BNB Chain's test network only, and sends nothing before you change to it.`);
    await choose("Change to the test network");
    say("Your wallet asks whether it may change the network…");
    try {
      try { await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN }] }); }
      catch (e: any) {
        if (reason(e) === "refused") throw e; // else the wallet does not know this network yet
        await provider.request({ method: "wallet_addEthereumChain", params: [{ chainId: CHAIN, chainName: "BNB Chain Testnet", nativeCurrency: { name: "Test BNB", symbol: "tBNB", decimals: 18 }, rpcUrls: ["https://bsc-testnet-rpc.publicnode.com"], blockExplorerUrls: ["https://testnet.bscscan.com"] }] });
      }
      text = "That did not change the network.";
    } catch (e) { text = reason(e) === "refused" ? "You said no in the wallet." : `The wallet did not change: ${safe(reason(e))}`; }
  }
}

export async function connectCreator() {
  if (location.hostname !== "127.0.0.1") throw Error("The wallet fixture is for local checks only.");
  const where = await fetch("place.json").then((r) => r.json()) as Place;
  const { provider, account } = await connect();
  await rightNetwork(provider);
  // A changed account or network is a new start. What was written stays.
  provider.on?.("accountsChanged", (a: Hex[]) => { if (a[0]?.toLowerCase() !== account.toLowerCase()) location.reload(); });
  provider.on?.("chainChanged", (c) => { if (Number(c) !== bscTestnet.id) location.reload(); });
  const app = creator(provider, account, where, new URL("snark", location.href).href);
  return app;
}
