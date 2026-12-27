// The shipped creator page has one transport. There is no injected-wallet fallback.
// The browser knows the creator's public address and membership secret. It never has
// the signing key. An interrupted sale can be reopened in the same browser.
import { Identity } from "@semaphore-protocol/identity";
import { getAddress, isAddressEqual, parseEther, type Hex } from "viem";
import { buyer, type Receipt } from "./buyer.ts";
import type { State } from "./create.ts";
import type { Config } from "./launch-config.ts";
import { USD } from "./live.ts";
import { buyerMixnet, forget } from "./net.ts";
import { address, note, sign } from "./offline-ui.ts";
import { CREATE_FEE, newLaunchOrder } from "./orders.ts";
import { $ } from "./ui.ts";
import { again, files, way } from "./visit.ts";

export const offline = true;
const KEY = "headcount-creator-v1";
type Kept = { secret: string; receipts: Receipt[] };
function membership(account: Hex) {
  const key = KEY + "-" + account;
  try {
    const raw = localStorage.getItem(key);
    const data: Kept = raw === null ? { secret: new Identity().export(), receipts: [] } : JSON.parse(raw);
    if (!data.secret || !Array.isArray(data.receipts)) throw Error();
    const id = Identity.import(data.secret);
    const save = () => {
      const encoded = JSON.stringify(data);
      localStorage.setItem(key, encoded);
      if (localStorage.getItem(key) !== encoded) throw Error("Cannot save this entry. Keep your browser data.");
    };
    save(); // storage must work before the first approval
    const receipt = (r: Receipt) => {
      if (!/^0x[0-9a-f]{64}$/i.test(r.hash) || !/^[a-z]+$/.test(r.action)) throw Error("Unexpected receipt.");
      $("last-signed").textContent = "Last signed for " + r.action + " · " + r.hash + ". A signature alone does not confirm inclusion.";
    };
    if (data.receipts.length) receipt(data.receipts.at(-1)!);
    return { id, record: (r: Receipt) => { receipt(r); data.receipts.push(r); save(); } };
  } catch { throw Error("Cannot open the saved creator entry. Keep this browser's data and check storage permissions."); }
}

export async function connectCreator() {
  const previous = sessionStorage.getItem(KEY) ?? "";
  note("Enter your public test address. Keep its key offline. Opening the launch costs 0.005 test BNB plus gas.");
  const account = again && previous ? getAddress(previous) : await address("creator", undefined, previous);
  sessionStorage.setItem(KEY, account);
  const exit = await way("Opening the creator’s connection through Nym…").catch(e => { forget(); throw e; });
  const client = buyer(buyerMixnet(), files, note);
  await client.check(account, 0n); // checks chain 97, pending and mined nonces, and balance through this tunnel
  $("route").textContent = "Creator · BNB testnet 97 through Nym · exit " + exit;
  const { id, record } = membership(account);
  const view = client.view(account);
  const checkLaunch = async (target: Hex) => {
    if (!await view.ours(target)) throw Error("This is not a Headcount launch.");
    const s = await view.state(target);
    if (!isAddressEqual(s.creator, account)) throw Error("Only the creator can use these controls.");
    return s;
  };
  // script/site.sh supplies depths 4 through 10. Evictions can lower the
  // active count without shrinking the tree. Check snapshot depth separately.
  function supported(depth: bigint) {
    if (typeof depth !== "bigint" || depth < 4n || depth > 10n)
      throw Error("The registry depth is outside the proof files available on this site.");
  }
  // Do not expose the generic wallet methods of the read client.
  return {
    account, async facts() {
      const [facts, depth] = await Promise.all([view.facts(), view.proofDepth()]);
      supported(depth);
      return facts;
    }, standing: view.standing, state: view.state, ours: view.ours, exists: view.exists,
    predict: view.predict, data: view.data, rehearse: view.rehearse,
    recognised: (entry: bigint) => entry === id.commitment,
    knows: async (entry: bigint, _step?: (s: string) => void) => entry === id.commitment,
    join: (_step?: (s: string) => void, _restart?: () => Promise<boolean>) => client.join(account, id, sign, record),
    async create(c: Config, fee: bigint, signed: (hash: Hex) => void, shown: Hex) {
      if (fee !== CREATE_FEE || !isAddressEqual(c.quoteToken, USD)) throw Error("Unsupported creation fee or asset.");
      const action = newLaunchOrder(c, fee);
      const review = async () => {
        const [expected, preview, used, member, depth] = await Promise.all([
          view.predict(c.salt), view.rehearse(c, fee), view.exists(shown), view.standing(), view.proofDepth(),
        ]);
        supported(depth);
        if (!isAddressEqual(expected, shown) || !isAddressEqual(expected, preview.launcher) || used)
          throw Error("The launch address changed or is already in use.");
        if (preview.gas > 800_000n) throw Error("Opening would exceed the signer’s gas limit.");
        if (member.entry !== id.commitment) throw Error("Join from this browser before opening the launch.");
      };
      await review();
      return client.act(account, action, sign, r => { record(r); signed(r.hash); }, review);
    },
    async freeze(launch: Hex) {
      const review = async () => {
        const [s, depth] = await Promise.all([checkLaunch(launch), view.proofDepth()]);
        supported(depth);
        if (s.root || s.now < s.joinDeadline || s.list < 2n * s.peopleNeeded)
          throw Error("The list cannot be frozen for this page now.");
        if ((await view.standing()).entry !== id.commitment) throw Error("Use the browser that joined before freezing.");
      };
      await review();
      return client.act(account, { action: "freeze", launch }, sign, record, review);
    },
    async first(launch: Hex, previous: State, _step?: (s: string) => void) {
      const { ticket, root } = previous;
      const review = async () => {
        const s = await checkLaunch(launch);
        supported(s.depth);
        if (!root || s.creatorSeated || s.launched || s.now >= s.backDeadline || s.ticket !== ticket || s.root !== root ||
            !isAddressEqual(s.quoteToken, USD) || ticket <= 0n || ticket > parseEther("2000"))
          throw Error("Check the frozen list, price and payment window before paying.");
      };
      await review();
      const proof = await client.proofFor(id, account, launch, root);
      return client.act(account, { action: "first", launch, amount: String(ticket), ...proof }, sign, record, review);
    },
    async claim(launch: Hex) {
      const s = await checkLaunch(launch);
      if (!s.launched || !s.mine) throw Error("There is no share to collect.");
      return client.act(account, { action: "claim", launch }, sign, record);
    },
    async refund(launch: Hex) {
      const s = await checkLaunch(launch);
      if (s.launched || !s.mine || !s.root || s.now < s.backDeadline) throw Error("There is no ticket to recover.");
      return client.act(account, { action: "refund", launch }, sign, record);
    },
  };
}
