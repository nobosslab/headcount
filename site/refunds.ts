// A read-only check of the two test-dollar transfers and returns from our December 27 sale.
// Five specific transactions, in order: opening, two payments, two refunds.
export const records = [
  ["0xce9f0284f81895d6816d882ec40f6fe7a7ed72537ec0b236c0f2456654ba46dc", 150959808, "0x3ff4c8d42f08325a343d3949055f6cc8802158ebe47166044739e5f012a8566b", 1798393152],
  ["0xd8327b109467f99a254c987ee51c418d40f49d0b27fb9775a6ec6f07d68f442f", 150959871, "0x83d661461a36a6ff3965df015d3126e62ca17a78ef401fb13e36b05f006d0d82", 1798393180],
  ["0x6405f115447c1ed4663e7eaf16df9018ad6e0f823eafd5b4e1cfbb640f36016f", 150959975, "0xf833a73c38433004e8d05c4caed42fcf11eb079d18328034a025158c8b0f0983", 1798393227],
  ["0x869bf3e79738055bd3dd2c19acd3d8c1e379f5f92e79e56405c2d14d61cbad5f", 150967800, "0x70aaf71ed88d3d8ba5a1e4738c167f3a2b6c80a916f1959d54d47c49e7b50100", 1798396754],
  ["0x0570d74f6e3d12890017491c0af880c9fcb851d36082e62eaaefd5072db16d51", 150967810, "0x7e99c653cc30e631d863f085ba55cad4d3f67089fd311d4fa395c0150575ee19", 1798396758],
] as const;
const sale = "0x3fe62ba45956864d41ea0e841e886cb88ca9cae5";
const token = "0x190c989d5665a0e404b444b53cae9abcfb600157";
const creator = "0x7e674858a5adc45f07ff2d2eae41641615e1693c";
const buyer = "0x5495d3bdc6354fa91beceea996195cd9bfa8ba60";
const caller = "0x14b1d3747a36dbbb2fbbf52a719f8cbf080b6ff8";
const ticket = 550n * 10n ** 18n;
const event = {
  opened: "0xf60817d6528d028cdcb457b05693a1e22c0ff32963156bb84508e94eafb0c36d",
  paid: "0x85a6aec7ecc8c717a34109a039460bb7e60af728a79450db0551a54207e62782",
  refunded: "0xd7dee2702d63ad89917b6a4da9981c90c4d24f8c2bdfd64c604ecae57d8d0651",
  transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
};
type Log = {address: string, topics: string[], data: string, removed: boolean,
  transactionHash: string, blockHash: string, blockNumber: string};
type Pair = {
  receipt: { status: string, transactionHash: string, from: string, to: string, blockNumber: string, blockHash: string, logs: Log[] },
  block: { hash: string, number: string, timestamp: string, transactions: string[] }
};
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("The five receipts do not match this sale.");
}
const topic = (address: string) => "0x" + address.slice(2).padStart(64, "0");
const word = (data: string) => {
  check(/^0x[0-9a-f]{64}$/i.test(data));
  return BigInt(data);
};
export function checkRefunds(rows: Pair[]) {
  check(rows.length === records.length);
  let deadline = 0;
  const seconds: number[] = [];
  for (const [i, { receipt: r, block: b }] of rows.entries()) {
    const [tx, block, hash, stamp] = records[i]!;
    check(r.status === "0x1" && r.transactionHash === tx && r.to.toLowerCase() === sale);
    check(r.blockHash === hash && b.hash === hash && Number(r.blockNumber) === block &&
      Number(b.number) === block && b.transactions.includes(tx) && Number(b.timestamp) === stamp);
    const one = (address: string, signature: string) => {
      const logs = r.logs.filter(l => l.address.toLowerCase() === address && l.topics[0] === signature);
      check(logs.length === 1);
      const log = logs[0]!;
      check(log.removed === false && log.transactionHash === tx && log.blockHash === hash && log.blockNumber === r.blockNumber);
      return log;
    };
    if (i === 0) {
      const opening = one(sale, event.opened);
      check(/^0x[0-9a-f]{256}$/i.test(opening.data));
      deadline = Number(word("0x" + opening.data.slice(-64)));
      check(deadline === 1798396752 && stamp < deadline);
      continue;
    }
    const refund = i >= 3, wallet = i % 2 ? creator : buyer;
    check(r.from.toLowerCase() === (refund ? caller : wallet));
    const { topics, data } = one(token, event.transfer);
    check(topics.length === 3 && topics[1] === topic(refund ? sale : wallet) &&
      topics[2] === topic(refund ? wallet : sale) && word(data) === ticket);
    if (refund) {
      const sent = one(sale, event.refunded);
      check(sent.topics.length === 2 && sent.topics[1] === topic(wallet) && word(sent.data) === ticket && stamp > deadline);
      seconds.push(stamp - deadline);
    } else {
      const paid = one(sale, event.paid);
      check(paid.topics.length === 3 && word(paid.topics[1]!) === BigInt(i) && paid.topics[2] === topic(wallet) && stamp < deadline);
    }
  }
  return seconds;
}

async function live(signal: AbortSignal) {
  let n = 0;
  async function rpc(method: string, params: unknown[]) {
    const id = ++n;
    const r = await fetch("https://bsc-testnet.bnbchain.org/", {
      method: "POST", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" }, signal,
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!r.ok) throw Error("No response");
    const result = await r.json();
    if (result.jsonrpc !== "2.0" || result.id !== id || result.error || !result.result) throw Error("Missing record");
    return result.result;
  }
  check(await rpc("eth_chainId", []) === "0x61");
  const rows: Pair[] = [];
  for (const [hash, height] of records) {
    const [receipt, block] = await Promise.all([
      rpc("eth_getTransactionReceipt", [hash]),
      rpc("eth_getBlockByNumber", ["0x" + height.toString(16), false]),
    ]);
    rows.push({ receipt, block });
  }
  return checkRefunds(rows);
}
if (typeof document !== "undefined") {
  const openRequested = () => {
    const sale = document.querySelector<HTMLDetailsElement>("#refunds");
    if (sale && location.hash === "#refunds") {
      sale.open = true;
      sale.scrollIntoView({ block: "start" });
    }
  };
  window.addEventListener("hashchange", openRequested);
  openRequested();
  const button = document.querySelector<HTMLButtonElement>("#refund-go");
  const result = document.getElementById("refund-result");
  if (button && result) button.addEventListener("click", async () => {
    button.disabled = true;
    result.textContent = "Reading five receipts and their block times…";
    result.dataset.state = "reading";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const [a, b] = await live(controller.signal);
      result.textContent = `Five receipts match. The creator and buyer B each got 550 test dollars back, ${a} and ${b} seconds after the deadline.`;
      result.dataset.state = "match";
    } catch {
      result.textContent = "Couldn’t confirm all five records. Use the transaction links above to compare payments and refunds.";
      result.dataset.state = "unknown";
    } finally {
      clearTimeout(timer);
      controller.abort();
      button.disabled = false;
    }
  });
}
