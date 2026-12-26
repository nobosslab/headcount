import type { startRound as Start } from "./round.ts";
import warm from "./warm.json" with { type: "json" };

import { $, choose, everybody, only, say, SEATS, seat, short, turnAway, YOU } from "./ui.ts";

type Round = Awaited<ReturnType<typeof Start>>;
let round: Round;
const refusal = async (attempt: Promise<unknown>) => {
  try { await attempt; } catch (e: any) { if (e.reason === "AlreadyBacked") return true; throw e; }
  return false;
};

async function play() {
  say("Copying the test network into your browser…");
  const { startRound, ON_LIST } = await import("./round.ts");
  round = await startRound(warm as any, (text) => say(`Preparing: ${text}…`));
  const { people } = round;
  for (let i = 0; i < ON_LIST; i++) if (i !== YOU) await round.join(i);
  everybody(`${ON_LIST - 1} people are on the list, the creator among them.`);
  say("You are a verified Binance user, so you hold the token that proves it. Add yourself to the list of people. That part is public.");
  await choose("Join the list");
  await round.join(YOU);
  everybody(`Verified wallet <code>${short(people[YOU]!.verified)}</code> joined the list.`);
  only("The secret behind your entry. It was made in this page and stays here.");

  say("Newcomers wait an hour before they count, and we skipped it for you. Twelve people are on the list. Now it freezes, and the creator takes the first seat, face showing.");
  await choose("Freeze the list");
  await round.open();
  await round.creatorBacks();
  seat(0, "face", "creator");
  everybody(`List frozen with ${ON_LIST} people. The creator paid the first ticket.`);

  say("Your turn. Pay from a different wallet. Your browser now makes a proof that you are one of the twelve, without saying which.");
  await choose("Take a seat");
  say("Making your proof…");
  const mine = await round.back(YOU);
  seat(1, "mask", "somebody");
  everybody(`Wallet <code>${short(people[YOU]!.wallet)}</code> paid a ticket for somebody on the list. Their mark for this launch: <code>${short(BigInt(mine.nullifier).toString(16).padStart(64, "0"))}</code>`);
  only(`The somebody is you. <code>${short(people[YOU]!.wallet)}</code> and <code>${short(people[YOU]!.verified)}</code> are the same person.`);

  say("Three seats are free. Try to cheat: come back with a fresh wallet.");
  let cheat = await choose("Take a second seat", "Skip the cheating");
  if (cheat === 0) {
    say("Making a new proof for the new wallet…");
    if (!(await refusal(round.back(YOU, people[9]!.wallet)))) throw Error("the second ticket was not refused");
    turnAway(2);
    everybody(`<span class="no">Refused:</span> wallet <code>${short(people[9]!.wallet)}</code> came with a mark already used here.`);
    say("Turned away. A new wallet, but the same mark, because the mark comes from you and not from the wallet. Does the creator do better?");
    await choose("Let the creator try");
    if (!(await refusal(round.back(0, people[10]!.wallet)))) throw Error("the creator got a second ticket");
    turnAway(3);
    everybody(`<span class="no">Refused:</span> wallet <code>${short(people[10]!.wallet)}</code>, also a used mark.`);
    say("The creator is turned away too. So the last three seats have to go to three other people.");
  } else say("Then the last three seats go to three other people.");

  await choose("Let them in");
  for (let i = 2; i < SEATS; i++) {
    say(i === SEATS - 1 ? "The fifth person. Their ticket also launches the token…" : `Person ${i + 1} of ${SEATS}…`);
    await round.back(i);
    seat(i, "mask", "somebody");
  }
  const token = await round.get("token");
  everybody(`<span class="yes">Launched</span> by the fifth ticket, token <code>${short(token)}</code>. 3 test BNB went into its pool.`);
  const share = await round.claim(people[YOU]!.wallet);
  only(`${(share / 10n ** 18n).toLocaleString("en")} tokens in your wallet, the same as everybody's.`);
  say("Launched. Five tickets, five equal shares. One was yours, the page played the other four. Everybody can check that five entries of the list paid. Apart from the creator's, no proof says which of the twelve.");
  $("real").hidden = false;
  await choose("Play again");
  location.reload();
}
$("start").onclick = () => {
  ($("start") as HTMLButtonElement).disabled = true;
  // The real launches come back at the end. While it plays, the text needs its full height, so that nothing jumps.
  $("real").hidden = true;
  $("seats").parentElement!.classList.add("playing");
  play().catch((e) => {
    console.error(e);
    say(`Something broke: ${String(e.message).replace(/[<>&]/g, "").slice(0, 160)}. The page reads BNB's public test network, which is sometimes busy.`);
    $("real").hidden = false;
    choose("Try again").then(() => location.reload());
  });
};

// A read-only second route through the first minute. The archive makes no request to a node.
import { checkTickets, readTickets } from "./receipts.ts";
import archive from "./flap-receipts.json" with { type: "json" };

const { record, receipts } = archive;
const output = $("ticket-result");
const refresh = $("read-node") as HTMLButtonElement;
const explorer = (what: "address" | "tx", value: string, label: string) => {
  const link = document.createElement("a");
  link.href = "https://testnet.bscscan.com/" + what + "/" + value;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = label;
  return link;
};
function checked(data: Parameters<typeof checkTickets>[1], source: string) {
  const result = checkTickets(record, data);
  $("ticket-links").replaceChildren(...record.tickets.map(({ hash }, i) => {
    const li = document.createElement("li"), tag = document.createElement("small");
    tag.textContent = i === 4 ? "launch" : i === 0 ? "creator" : "ticket";
    if (i === 4) li.className = "final";
    li.append(explorer("tx", hash, "#" + (i + 1)), tag);
    return li;
  }));
  output.className = "yes";
  output.textContent = source + " · " + result.marks + " distinct marks. Ticket 5 and the launch share block " +
    result.block.toLocaleString("en") + " and the same transaction.";
  $("ticket-proof").replaceChildren("Flap’s Portal logged the ", explorer("address", record.token, "token"),
    " between the last ticket and the launch. The ", explorer("address", record.launcher, "launcher"),
    " reported ", (result.quote / 10n ** 18n).toLocaleString("en"), " test dollars for the ", explorer("address", result.pool, "pool"), ".");
}
$("receipt-check").addEventListener("toggle", () => {
  if (output.textContent) return;
  try { checked(receipts, "Saved receipts"); }
  catch { output.textContent = "The saved receipts did not pass. Try the live check."; }
});
refresh.onclick = async () => {
  refresh.disabled = true;
  output.className = "";
  output.textContent = "Reading all five transaction receipts from BNB Chain…";
  try {
    const rows = await readTickets(record);
    try { checked(rows, "Checked live · testnet 97"); }
    catch {
      output.className = "no";
      output.textContent = "The node’s receipts do not match this launch. Check the transaction links.";
      $("ticket-proof").replaceChildren();
    }
  } catch {
    output.className = "no";
    output.textContent = "Could not read all five receipts live. The links above come from our saved run.";
  } finally { refresh.disabled = false; }
};

const visitReceipts = () => {
  if (location.hash === "#receipt-check") ($("receipt-check") as HTMLDetailsElement).open = true;
};
window.addEventListener("hashchange", visitReceipts);
visitReceipts();
