// Rehearsal only: ethers caches nonces for 250 ms and polls every 4 s, too slow and stale for anvil.
const { JsonRpcProvider } = require("../openfour/node_modules/ethers");
JsonRpcProvider.prototype.getTransactionCount = async function (a, tag) {
  return Number(await this.send("eth_getTransactionCount", [typeof a === "string" ? a : await a.getAddress(), tag ?? "latest"]));
};
Object.defineProperty(JsonRpcProvider.prototype, "pollingInterval", { get: () => 50, set() {}, configurable: true });
