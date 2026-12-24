// Fills the page's gas tap on the test network: node script/tap.ts [AMOUNT]. Without an amount it only shows both balances.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatEther, http, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { TAP } from "../site/live.ts";
import { VISIT } from "../site/flap.ts";
const amount = process.argv.splice(2)[0];
const boss = privateKeyToAccount(readFileSync(new URL("../.testnet-key", import.meta.url), "utf8").trim() as Hex);
const pub = createPublicClient({ chain: bscTestnet, transport: http("https://bsc-testnet-rpc.publicnode.com") });
if (amount) {
  const hash = await createWalletClient({ account: boss, chain: bscTestnet, transport: http("https://bsc-testnet-rpc.publicnode.com") }).sendTransaction({ to: TAP.address, value: parseEther(amount), gasPrice: 100_000_000n } as any);
  await pub.waitForTransactionReceipt({ hash });
}
const [mine, tap] = await Promise.all([pub.getBalance({ address: boss.address }), pub.getBalance({ address: TAP.address })]);
console.log(`ours ${formatEther(mine)}, tap ${TAP.address} ${formatEther(tap)} test BNB, about ${tap / VISIT} visits on Flap or ${Number(tap) / 1.71e15 | 0} on OpenFour`);
process.exit(0);
