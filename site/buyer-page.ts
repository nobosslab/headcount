import { Identity } from "@semaphore-protocol/identity";
import { formatEther, getAddress, isAddress, zeroAddress, type Hex } from "viem";
import { buyer, distinct, type Receipt, type Sign, type Target } from "./buyer.ts";
import { CHANGE } from "./live.ts";
import { buyerMixnet } from "./net.ts";
import { plan, verifyOrder } from "./orders.ts";
import { $, chairs, choose, everybody, only, say } from "./ui.ts";
import { again, calls, files, link, run, way } from "./visit.ts";

const KEY = "headcount-buyer-v1", GO = KEY + "-go";
const asked = location.hash.slice(1) || "flap", demo = asked === "four" || asked === "flap";
const external = isAddress(asked) && asked !== zeroAddress ? getAddress(asked) : undefined;
const key = external ?? asked;
type Ticket = { b: Hex; target?: Target; receipts: Receipt[] };
type Mine = { a: Hex; secret: string; exits: string[]; listed?: boolean; receipts: Receipt[]; trips: number; tickets: Record<string, Ticket> };
const area = (id: string) => $(id) as HTMLTextAreaElement;
const note = (text: string) => { $("say").textContent = text; };
const save = (m: Mine) => localStorage.setItem(KEY, JSON.stringify(m));
function read(): Mine | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const m: Mine = JSON.parse(raw);
    if (!isAddress(m.a) || !m.secret || !Array.isArray(m.exits) || !m.tickets || (m.listed && !m.exits.length)) throw Error();
    Identity.import(m.secret);
    return m;
  } catch { throw Error("Cannot read the saved membership in this browser."); }
}
function showReceipt(r: Receipt) {
  if (/^0x[a-f0-9]{64}$/i.test(r.hash) && /^[a-z]+$/.test(r.action)) everybody("Signed for " + r.action + " · " + link("tx", r.hash));
}
const recorded = (mine: Mine, log: Receipt[]) => (r: Receipt) => { log.push(r); save(mine); showReceipt(r); };
const reload = async () => { location.reload(); return new Promise<never>(() => {}); };
addEventListener("hashchange", () => location.reload());
$("copy").onclick = () => area("request").select();
const sign: Sign = async (order) => {
  note("Check and sign offline. Your key stays in the downloaded file’s window.");
  $("preview").textContent = plan(order).text;
  area("request").value = JSON.stringify(order);
  area("reply").value = "";
  $("signing").hidden = false;
  for (;;) {
    await choose("Verify and send through Nym");
    try {
      const result = await verifyOrder(order, JSON.parse(area("reply").value));
      $("wrong").textContent = area("request").value = area("reply").value = "";
      $("signing").hidden = true;
      return result;
    } catch {
      area("reply").value = "";
      $("wrong").textContent = "The reply does not match the request. Nothing sent. Copy only the signed reply from the correct wallet.";
    }
  }
};
async function address(role: "A" | "B", a?: Hex) {
  const box = $("address") as HTMLInputElement;
  $("which").hidden = false;
  $("prompt").textContent = role + " · Public address only";
  for (;;) {
    await choose(role === "A" ? "Join with A" : "Check B and continue");
    const raw = box.value.trim();
    if (isAddress(raw) && raw !== zeroAddress) {
      try {
        const value = getAddress(raw);
        distinct(a ?? value, a ? value : undefined);
        $("which").hidden = true;
        $("wrong").textContent = box.value = "";
        const original = $("say").textContent!;
        note("Check " + role + " · " + value + ". This address will be saved in this browser. You need its test key to continue.");
        const answer = await choose("Confirm " + role, "Change address");
        note(original);
        if (!answer) return value;
        $("which").hidden = false;
        box.focus();
        continue;
      } catch { /* show one fixed message */ }
    }
    $("wrong").textContent = "Use a public address, 0x and 40 hex digits. A, B and the test tap must differ.";
    box.value = "";
    box.focus();
  }
}
async function start() {
  if (!demo && !external) throw Error("Use a full Headcount launch address or choose Flap or OpenFour below.");
  $("mode").textContent = external ? "Flap · Creator’s launch" : asked === "four" ? "OpenFour copy · Five-seat example" : "Flap · Five-seat example";
  $("destination").textContent = external ? "Launcher " + external + ". Join before the creator freezes the list. You can pay afterward." :
    "The page plays the first four seats. You buy the fifth. Your self-funded transaction will stand out.";
  if (!navigator.locks?.request) throw Error("Use a secure browser with Web Locks.");
  await navigator.locks.request(KEY, { ifAvailable: true }, async (lock) => {
    if (!lock) throw Error("Another tab is using these wallets. Close it before trying again.");
    const client = buyer(buyerMixnet(), files, note);
    let mine = read();
    if (!mine?.listed) {
      $("fees").textContent = "A · at most 0.000079 test BNB including the 0.00001 deposit. Keep the signer open for the card and the registration.";
      note("Join the public list once, before choosing a paying address.");
      if (!mine) {
        const a = await address("A");
        mine = { a, secret: new Identity().export(), exits: [], receipts: [], trips: 0, tickets: {} };
      } else {
        note("Continue with A · " + mine.a + ". The page will check the list before sending anything.");
        if (!again) await choose("Continue joining");
      }
      const exit = await way("Opening the joining tunnel through Nym…");
      mine.exits = Array.from(new Set([...mine.exits, exit]));
      save(mine);
      everybody("Joining address " + link("address", mine.a));
      mine.receipts.forEach(showReceipt);
      await client.join(mine.a, Identity.import(mine.secret), sign, recorded(mine, mine.receipts));
      mine.listed = true;
      mine.trips += calls.length;
      save(mine);
      $("fees").textContent = "";
      only("Joining exit " + exit + " · " + calls.length + " chain requests on this page.");
      note("You are on the list. Return later in this browser, or open a separate connection for payment now.");
      await choose("Open the paying tunnel");
      sessionStorage.setItem(GO, "1");
      return reload();
    }
    mine.receipts.forEach(showReceipt);
    let ticket = mine.tickets[key];
    if (ticket) ticket.receipts.forEach(showReceipt);
    note("The paying tunnel must use a different Nym exit from every recorded joining attempt.");
    if (!sessionStorage.getItem(GO) && !again) await choose("Open the paying tunnel");
    const exit = await way("Finding another exit for payment…", mine.exits);
    sessionStorage.removeItem(GO);
    const previous = mine.exits.at(-1)!;
    if (mine.exits.includes(exit)) throw Error("Cannot use the joining exit.");
    if (/^[\da-f.:]{7,45}$/i.test(previous)) only("Joined through " + previous + ". Paying through " + exit + ".");
    if (!ticket) {
      note("Choose your separate paying wallet. This page sends nothing from it until you sign.");
      $("fees").textContent = asked === "four" ? "B · at most 0.000466 test BNB for this purchase." : "B · at most 0.000691 test BNB including a later claim or refund.";
      const b = await address("B", mine.a);
      if (Object.values(mine.tickets).some((t) => t.b === b)) throw Error("B already appears in another launch. Use a fresh paying wallet to keep them separate.");
      await client.check(b, asked === "four" ? CHANGE.last : CHANGE.lastTicket);
      ticket = { b, receipts: [], target: external ? { kind: "flap", launch: external } : undefined };
      mine.tickets[key] = ticket;
      save(mine);
    }
    const { b } = ticket;
    distinct(mine.a, b);
    if (!ticket.target) {
      if (!demo) throw Error("Expected an existing launch.");
      note("Start the five-seat example with our four played participants. You will review the last payment before signing.");
      await choose("Start the example");
      ticket.target = await client.start(asked === "four" ? "four" : "flap");
      save(mine);
    }
    const target = ticket.target;
    if (!isAddress(target.launch) || (external && target.launch !== external)) throw Error("Saved launch address does not match.");
    $("fees").textContent = "";
    everybody((target.kind === "four" ? "Token " : "Flap launcher ") + link("address", target.launch));
    everybody("Paying wallet " + link("address", b));
    let justPaid = false, tries = 0;
    for (;;) {
      note("Reading the launch through Nym…");
      const s = await client.inspect(target, b);
      chairs(s.total, s.count);
      if (s.step === "done") {
        $("buttons").replaceChildren();
        everybody("Token " + link("address", s.token));
        only(mine.trips + " chain requests on the final joining visit and " + calls.length + " so far on this paying visit, all through Nym.");
        say('<strong class="yes">Collected.</strong> The chain shows ' + formatEther(s.held) + " tokens in B. " + s.count + " seats filled. A and B paid their own fees.");
        return;
      }
      if (s.step === "closed") {
        note("This launch has ended. There is no outstanding ticket for this paying wallet.");
        return $("buttons").replaceChildren();
      }
      if (justPaid && (s.step === "flap" || s.step === "four" || s.step === "wait")) {
        if (tries++ === 6) throw Error("The node still shows the old state. Check the last transaction before continuing.");
        await client.nap(1600);
        continue;
      }
      if (s.step === "wait" || s.step === "paid") {
        note((s.step === "paid" ? "Your ticket is paid. Come back here to collect or recover it. " : "Waiting for the creator or the next seat. ") + s.count + " of " + s.total + " seats filled.");
        await choose("Check again");
        continue;
      }
      note(s.step === "flap" ? "One ticket costs " + formatEther(s.amount) + " test dollars. The last ticket starts the token." :
        s.step === "four" ? "Buy the final seat on the OpenFour copy. Your signed cap is 2,000 test dollars." :
        s.step === "claim" ? "The token launched. Use B to collect your share." : "Time ran out. Use B to recover your ticket.");
      await choose(s.step === "claim" ? "Collect with B" : s.step === "refund" ? "Recover with B" : "Prepare my payment");
      const result = await client.next(target, b, Identity.import(mine.secret), sign, recorded(mine, ticket.receipts));
      only("First send to last receipt · " + (result.ms / 1000).toFixed(1) + " seconds.");
      if (s.step === "refund") {
        say('Ticket returned to B. ' + link("tx", result.hash));
        return $("buttons").replaceChildren();
      }
      justPaid = true;
      await client.nap(1000);
    }
  });
}
run(start, GO, () => "Keep your saved data. You can check the launch again in this browser. No direct fallback is used.");
