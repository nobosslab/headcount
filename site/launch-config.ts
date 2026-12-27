// The offline signer and Flap preview must serialize exactly the same launch terms.
// This module has no wallet, network, tap, UI or proof dependencies.
import { encodeAbiParameters, type Hex } from "viem";

export type Config = { name: string; symbol: string; meta: string; salt: Hex; quoteToken: Hex; people: bigint; ticket: bigint; joinSeconds: bigint; backSeconds: bigint };
const CONFIG = [{ type: "tuple", components: [
  { name: "name", type: "string" }, { name: "symbol", type: "string" }, { name: "meta", type: "string" }, { name: "salt", type: "bytes32" }, { name: "quoteToken", type: "address" },
  { name: "people", type: "uint256" }, { name: "ticket", type: "uint256" }, { name: "joinSeconds", type: "uint256" }, { name: "backSeconds", type: "uint256" },
] }] as const;
/** What our factory wants behind Flap's Portal. */
export const configData = (c: Config) => encodeAbiParameters(CONFIG, [c]);
