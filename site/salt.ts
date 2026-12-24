// Flap requires token addresses that end in 7777. This is the search, alone in a file so that a worker loads nothing else.
import { concat, encodePacked, keccak256, numberToHex, type Hex } from "viem";
import { generatePrivateKey } from "viem/accounts";

export const PORTAL: Hex = "0x000042108465206185A077Edc3F3fd2b49060000";
const TOKEN_IMPL: Hex = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";
const INIT = keccak256(concat(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", TOKEN_IMPL, "0x5af43d82803e903d91602b57fd5bf3"]));
/** Where Flap's Portal will make the token for this salt. */
export const tokenAt = (salt: Hex) => `0x${keccak256(encodePacked(["bytes1", "address", "bytes32", "bytes32"], ["0xff", PORTAL, salt, INIT])).slice(-40)}` as Hex;
/** About 65,000 tries, with a breath in between for a page that runs it itself. */
export async function mineSalt(): Promise<Hex> {
  for (let i = BigInt(generatePrivateKey()) >> 1n; ; i++) {
    const salt = numberToHex(i, { size: 32 });
    if (tokenAt(salt).endsWith("7777")) return salt;
    if (i % 1000n === 0n) await new Promise((r) => setTimeout(r));
  }
}
