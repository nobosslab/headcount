// Public testnet transaction receipts only. No signing, proofs or wallet connection.
// Topics are keccak256 of Backed(uint256,uint256,address,bool) and Launched(address,address,uint256,uint256).
const BACKED = "0x85a6aec7ecc8c717a34109a039460bb7e60af728a79450db0551a54207e62782";
const LAUNCHED = "0x0cdbb16c91c2a6adc3d86488c96c063a035d5346c7b9f7b4c323f37ca3e4916b";
const PORTAL = "0x000042108465206185a077edc3f3fd2b49060000";
// The Portal log in this launch has four data words. It names both token and launcher.
// Match its actual signature topic too, since other Portal logs start with the same token.
const PORTAL_EVENT = "0x014a6a78d3ff3afa0122920e479d189f7ab46ff03d4fd16070f71274268403b7";
const NODE = "https://bsc-testnet.bnbchain.org";
type RecordOfLaunch = { launcher: string; token: string; tickets: { wallet: string; hash: string }[] };
type Log = { address: string; topics: string[]; data: string; logIndex: string; removed?: boolean };
type Receipt = { transactionHash: string; status: string; from: string; to: string; blockNumber: string;
  blockHash: string; transactionIndex: string; logs: Log[] };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const indexed = (addr: string) => "0x" + addr.slice(2).padStart(64, "0");
const number = (x: string) => {
  if (!/^0x[0-9a-f]+$/i.test(x) || !Number.isSafeInteger(Number(x))) throw Error("Invalid number in receipt");
  return Number(x);
};
export function checkTickets(record: RecordOfLaunch, receipts: Receipt[]) {
  if (record.tickets.length !== 5 || receipts.length !== 5) throw Error("Expected five receipts");
  const marks = new Set<string>(), hashes = new Set<string>();
  let block = -1, index = -1, head = "", pool = "", quote = 0n;
  for (const [i, ticket] of record.tickets.entries()) {
    const r = receipts[i]!;
    if (!same(r.transactionHash, ticket.hash) || !same(r.to, record.launcher) || !same(r.from, ticket.wallet) ||
        number(r.status) !== 1 || hashes.has(ticket.hash.toLowerCase())) throw Error("Wrong transaction for ticket " + (i + 1));
    hashes.add(ticket.hash.toLowerCase());
    const height = number(r.blockNumber), tx = number(r.transactionIndex);
    if (!/^0x[0-9a-f]{64}$/i.test(r.blockHash) || height < block || (height === block && (tx <= index || !same(r.blockHash, head))))
      throw Error("Receipts out of order or on different branches");
    block = height; head = r.blockHash; index = tx;
    const events = (topic: string) => r.logs.filter(l => !l.removed && same(l.address, record.launcher) && same(l.topics[0] ?? "", topic));
    const backed = events(BACKED), b = backed[0];
    if (backed.length !== 1 || !b || b.topics.length !== 3 || number(b.topics[1]!) !== i + 1 ||
        !same(b.topics[2]!, indexed(ticket.wallet)) || !/^0x[0-9a-f]{128}$/i.test(b.data) ||
        BigInt("0x" + b.data.slice(66)) !== (i === 0 ? 1n : 0n)) throw Error("Ticket event does not match");
    const mark = b.data.slice(2, 66).toLowerCase();
    if (marks.has(mark)) throw Error("A membership mark was counted twice");
    marks.add(mark);
    const launched = events(LAUNCHED);
    if (i !== 4) {
      if (launched.length) throw Error("Launch before the fifth ticket");
      continue;
    }
    const l = launched[0];
    if (launched.length !== 1 || !l || l.topics.length !== 3 || !same(l.topics[1]!, indexed(record.token)) ||
        !/^0x0{24}[0-9a-f]{40}$/i.test(l.topics[2]!) || !/^0x[0-9a-f]{128}$/i.test(l.data) ||
        number(l.data.slice(0, 66)) !== 5) throw Error("Missing or different launch");
    pool = "0x" + l.topics[2]!.slice(-40);
    quote = BigInt("0x" + l.data.slice(66));
    if (BigInt(pool) === 0n || quote === 0n) throw Error("Empty pool");
    if (!r.logs.some(e => !e.removed && same(e.address, PORTAL) &&
         e.topics.length === 1 && same(e.topics[0]!, PORTAL_EVENT) && /^0x[0-9a-f]{256}$/i.test(e.data) &&
         same(e.data.slice(0, 66), indexed(record.token)) && same("0x" + e.data.slice(130, 194), indexed(record.launcher)) &&
         number(b.logIndex) < number(e.logIndex) && number(e.logIndex) < number(l.logIndex)))
      throw Error("No matching Flap Portal event between the fifth ticket and launch");
  }
  return { marks: marks.size, block, pool, quote };
}

export async function readTickets(record: RecordOfLaunch, request = fetch): Promise<Receipt[]> {
  const calls = [{ method: "eth_chainId", params: [] }, ...record.tickets.map(t => ({ method: "eth_getTransactionReceipt", params: [t.hash] }))];
  const response = await request(NODE, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.map((call, id) => ({ jsonrpc: "2.0", id, ...call }))),
    signal: AbortSignal.timeout(12000), referrerPolicy: "no-referrer", credentials: "omit" });
  if (!response.ok) throw Error("BNB Chain answered " + response.status);
  const items = await response.json();
  if (!Array.isArray(items) || items.length !== calls.length) throw Error("Incomplete node response");
  const rows = new Map(items.map(item => [item.id, item.result]));
  if (rows.get(0) !== "0x61") throw Error("Wrong test network");
  return record.tickets.map((_, i) => {
    const r = rows.get(i + 1);
    if (!r) throw Error("The node did not return ticket " + (i + 1));
    return r as Receipt;
  });
}
