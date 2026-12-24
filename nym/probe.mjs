import { setupMixTunnel, mixFetch, disconnectMixTunnel } from "@nymproject/mix-fetch";
const T = Date.now(), at = () => ((Date.now() - T) / 1000).toFixed(1) + "s";
const timed = async (name, f) => { const t = Date.now(); try { const r = await f(); console.log(at(), name, `${Date.now() - t} ms`, r); return r; } catch (e) { console.log(at(), name, "FAILED", String(e?.message ?? e).slice(0, 300)); } };
const ip = async (f) => (await (await f("https://api.ipify.org?format=json")).json()).ip.replace(/\d+\.\d+$/, "x.x");
const rpc = (f, method, params) => async () => { const r = await f("https://bsc-testnet-rpc.publicnode.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return JSON.stringify((await r.json()).result).slice(0, 60); };
await timed("tunnel", async () => { await setupMixTunnel({}); return "up"; });
await timed("ip direct", () => ip(fetch)); await timed("ip mixnet", () => ip(mixFetch));
for (const [n, m, p] of [["chainId", "eth_chainId", []], ["block", "eth_blockNumber", []], ["code", "eth_getCode", ["0x000042108465206185A077Edc3F3fd2b49060000", "latest"]]]) { await timed(`${n} direct`, rpc(fetch, m, p)); await timed(`${n} mixnet`, rpc(mixFetch, m, p)); }
await disconnectMixTunnel?.(); process.exit(0);
