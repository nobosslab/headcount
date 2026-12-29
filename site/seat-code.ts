// Public messages for the Headcount Seats Mini App on the BSC testnet.
// No wallet transport. A code is a typed record, never calldata or a signature.
import { Identity } from "@semaphore-protocol/identity";
import { createPublicClient, getAddress, isAddress, keccak256, parseAbi, stringToHex, zeroAddress,
  type Address, type Transport } from "viem";
import { bscTestnet } from "viem/chains";
import { frozenList, prove, seal, USD } from "./live.ts";
import { PORTAL } from "./salt.ts";

const factory = "0x9b2eef1071d99e05cef361c4681cded11827ad6b";
const registry = "0x207b3ae2ec3f278bdec42fb8927b14671f412d48";
const factoryAbi = parseAbi(["function predictLauncher(address creator, bytes32 salt) view returns (address)"]);
const infoAbi = parseAbi([
  "function creator() view returns (address)", "function launchSalt() view returns (bytes32)",
  "function registry() view returns (address)", "function hub() view returns (address)",
  "function ticket() view returns (uint256)", "function peopleNeeded() view returns (uint256)",
  "function quoteToken() view returns (address)", "function root() view returns (uint256)",
  "function backers() view returns (uint256)", "function creatorSeated() view returns (bool)",
  "function backDeadline() view returns (uint256)", "function launched() view returns (bool)",
  "struct Entry { uint256 commitment; uint128 joined; uint128 left; }",
  "function entriesBetween(uint256 from, uint256 to) view returns (Entry[])"
]);
const lower = (a: Address) => a.toLowerCase() as Address;
export function wallet(text: string): Address {
  const x = text.trim();
  if (!isAddress(x) || lower(x) === zeroAddress) throw Error("Enter a full nonzero address with a valid checksum or in lower case.");
  return getAddress(x);
}
export function cardNumber(text: string) {
  const x = text.trim();
  if (!/^[1-9][0-9]{0,77}$/.test(x) || BigInt(x) >= 2n ** 256n) throw Error("Copy the test card number from Flap.");
  return BigInt(x);
}
export const checkTag = (code: string) => keccak256(stringToHex(code)).slice(2, 10).toUpperCase();
export type LocalCard = { owner: Address; number: bigint; id: Identity };
export function joinCode(mode: "join" | "admit", { owner, number, id }: LocalCard) {
  const value = mode === "join" ? seal(id.commitment, number) : id.commitment;
  return ["HC1", 97, mode, lower(owner), number, value].join("|");
}
export function inspectTransport(transport: Transport) {
  const client = createPublicClient({ chain: bscTestnet, transport, ccipRead: false });
  async function launch(address: Address) {
    if (await client.getChainId() !== 97) throw Error("The node is on another network.");
    const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
    const from = { address, abi: infoAbi, blockNumber } as const;
    const [creator, salt, hub, list, token] = await Promise.all([
      client.readContract({ ...from, functionName: "creator" }),
      client.readContract({ ...from, functionName: "launchSalt" }),
      client.readContract({ ...from, functionName: "hub" }),
      client.readContract({ ...from, functionName: "registry" }),
      client.readContract({ ...from, functionName: "quoteToken" })
    ]);
    const actual = await client.readContract({ address: factory, abi: factoryAbi, functionName: "predictLauncher", args: [creator, salt], blockNumber });
    if (lower(actual) !== lower(address) || lower(hub) !== lower(PORTAL) || lower(list) !== registry || lower(token) !== lower(USD))
      throw Error("Choose a Headcount launcher from the BSC testnet factory that uses test USD.");
    const [ticket, need, root, paid, creatorPaid, end, issued, block] = await Promise.all([
      client.readContract({ ...from, functionName: "ticket" }),
      client.readContract({ ...from, functionName: "peopleNeeded" }),
      client.readContract({ ...from, functionName: "root" }),
      client.readContract({ ...from, functionName: "backers" }),
      client.readContract({ ...from, functionName: "creatorSeated" }),
      client.readContract({ ...from, functionName: "backDeadline" }),
      client.readContract({ ...from, functionName: "launched" }), client.getBlock({blockNumber, includeTransactions: false})
    ]);
    if (need < 3n || need > 128n || paid > need || end > 253402300799n || !ticket || (issued && paid !== need)) throw Error("Incomplete launch details. Try again.");
    return { address, creator, salt, ticket, need, paid, root, creatorPaid, end, issued, blockNumber, now: block.timestamp };
  }
  async function list(blockNumber: bigint) {
    return client.readContract({ address: registry, abi: infoAbi, functionName: "entriesBetween", args: [0n, 100000n], blockNumber });
  }
  return { launch, list };
}
export type Sale = Awaited<ReturnType<ReturnType<typeof inspectTransport>["launch"]>>;
const coordinates = (s: Sale) => [lower(s.address), lower(s.creator), s.salt.toLowerCase()];
export const viewCode = (s: Sale) => ["HC1", 97, "view", ...coordinates(s)].join("|");
export function paymentStatus(s: Sale) {
  if (s.issued) return "All seats filled. Check your tokens with this launch code and the wallet that paid.";
  if (!s.root || !s.end) return "The list is still open. Register before the freeze. The creator can check eligibility to freeze with this launch code.";
  if (s.end <= s.now) return "The payment period ended. Check for a refund with this launch code and the wallet that paid.";
  if (s.paid >= s.need) return "All seats have received payment.";
  if (s.ticket > 2000n*10n**18n || s.ticket*s.need > 10000n*10n**18n) return "This launch is above the payment limit of the Mini App.";
  return "";
}
export function canPay(s: Sale, c: LocalCard, recipient: Address) {
  const status = paymentStatus(s);
  if (status) throw Error(status);
  if (!s.creatorPaid && lower(recipient) !== lower(s.creator)) throw Error("The creator must pay for the first seat.");
  if (!s.creatorPaid && lower(c.owner) !== lower(s.creator)) throw Error("Use the creator’s registered test card for the first seat.");
  if (s.creatorPaid && lower(recipient) === lower(s.creator)) throw Error("The creator already paid.");
  if (s.creatorPaid && lower(recipient) === lower(c.owner)) throw Error("For a private seat, enter a different paying wallet.");
}
export async function paymentCode(s: Sale, c: LocalCard, recipient: Address,
  entries: Awaited<ReturnType<ReturnType<typeof inspectTransport>["list"]>>, files: string) {
  canPay(s, c, recipient);
  if (entries.length > 1024 || entries.some(e => e.joined > 2048n || e.left > 2048n)) throw Error("The local proof files do not cover this list.");
  const group = frozenList(entries, s.root);
  if (!group || group.indexOf(c.id.commitment) < 0) throw Error("Your test card is missing from this frozen list. Check the original browser and launch.");
  if (!files || group.depth < 4 || group.depth > 10) throw Error("The local proof files do not cover this list.");
  const [mark, points] = await prove(c.id, group, recipient, s.address, files);
  if (!Array.isArray(points) || points.length !== 8 || !mark) throw Error("No usable proof. Try again.");
  return ["HC1", 97, "seat", ...coordinates(s), lower(recipient), lower(USD), s.ticket, s.root, mark, ...points].join("|");
}
