// Test helper, called by forge through ffi. Run with node: snarkjs breaks on file handles in Bun 1.4. People are derived from "person-<i>", so never use it for real ones.
//   prove.ts commitments N                      uint256[]
//   prove.ts siblings N INDEX                   uint256[]
//   prove.ts proofs N SCOPE INDEX:WALLET...     (uint256 nullifier, uint256[8] points)[]
import { Identity } from "@semaphore-protocol/identity";
import { Group } from "@semaphore-protocol/group";
import { generateProof } from "@semaphore-protocol/proof";
import { encodeAbiParameters, parseAbiParameters } from "viem";

const [op, n, ...rest] = process.argv.slice(2);
const people = Array.from({ length: Number(n) }, (_, i) => new Identity(`person-${i}`));
const list = people.map((p) => p.commitment);
const group = new Group(list);
const uints = (v: bigint[]) => encodeAbiParameters(parseAbiParameters("uint256[]"), [v]);

let out = "";
if (op === "commitments") out = uints(list);
if (op === "siblings") out = uints(group.generateMerkleProof(Number(rest[0])).siblings.map(BigInt));
if (op === "proofs") {
  const [scope, ...who] = rest;
  const proofs = [];
  for (const w of who) {
    const [i, wallet] = w.split(":") as [string, string];
    const p = await generateProof(people[Number(i)]!, group, BigInt(wallet), BigInt(scope!), group.depth);
    proofs.push({ nullifier: BigInt(p.nullifier), points: p.points.map(BigInt) as any });
  }
  out = encodeAbiParameters(
    [{ type: "tuple[]", components: [{ name: "nullifier", type: "uint256" }, { name: "points", type: "uint256[8]" }] }],
    [proofs],
  );
}
process.stdout.write(out);
process.exit(0); // snarkjs keeps its workers alive
