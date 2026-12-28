import type { startRound as Start } from "./round.ts";
import warm from "./warm.json" with { type: "json" };

import { $, choose, everybody, only, say, SEATS, seat, short, turnAway, YOU } from "./ui.ts";

type Round = Awaited<ReturnType<typeof Start>>;
let round: Round;
const refusal = async (attempt: Promise<unknown>) => {
  try { await attempt; } catch (e: any) { if (e.reason === "AlreadyBacked") return true; throw e; }
  return false;
};

// Keep the current step readable while the local EVM waits for a node or a proof.
let slow: ReturnType<typeof setTimeout>;
function busy(label: string, text: string) {
  const button = document.createElement("button");
  button.disabled = true;
  button.textContent = label;
  $("buttons").replaceChildren(button);
  say(text);
  clearTimeout(slow);
  slow = setTimeout(() => { $("slow").hidden = false; }, 10_000);
}
function ask(...labels: string[]) {
  clearTimeout(slow);
  $("slow").hidden = true;
  return choose(...labels);
}

async function play() {
  busy("Preparing practice…", "Copying the test network into your browser…");
  const { startRound, ON_LIST } = await import("./round.ts");
  round = await startRound(warm as any, (text) => say(`Preparing practice · ${text}…`));
  const { people } = round;
  for (let i = 0; i < ON_LIST; i++) if (i !== YOU) await round.join(i);
  everybody(`${ON_LIST - 1} cards joined before yours, including the creator’s.`);
  say("Join with test card 12. On a public launch, everyone sees the wallet that holds your card.");
  await ask("Join the list");
  busy("Joining…", "Adding your test card in this browser…");
  await round.join(YOU);
  everybody(`Card wallet <code>${short(people[YOU]!.verified)}</code> joined.`);
  only("Your entry secret stays here.");

  say("12 cards for 5 seats. We skipped the hour’s wait to join. Close the list and watch the creator buy first in public.");
  await ask("Freeze the list");
  busy("Freezing the list…", "Closing the practice list to new cards…");
  await round.open();
  busy("Checking seat one…", "Your browser is making the creator’s first proof and checking the ticket. This can take a minute.");
  const creator = await round.creatorBacks();
  seat(0, "face", "creator");
  const mark = (id: typeof creator.nullifier) => `<code>${short(BigInt(id).toString(16).padStart(64, "0"))}</code>`;
  everybody(`List closed. Creator took seat one with mark ${mark(creator.nullifier)}.`);

  say("Pay 0.6 simulated BNB from a second public wallet. If all five tickets sell, a fifth of the sale is yours.");
  await ask("Take a seat");
  busy("Checking your ticket…", "Making your proof in this browser…");
  const mine = await round.back(YOU);
  seat(1, "mask", "buyer 2");
  everybody(`Wallet <code>${short(people[YOU]!.wallet)}</code> took seat two with mark ${mark(mine.nullifier)}.`);
  only(`You took seat two. Wallets <code>${short(people[YOU]!.wallet)}</code> and <code>${short(people[YOU]!.verified)}</code> are both yours.`);

  say("You got seat two. The proof hides your card. Both wallets are public. Timing or shared funding can link them. Try this card with a new wallet.");
  const cheat = await ask("Take a second seat", "Skip both retry examples");
  if (cheat === 0) {
    busy("Checking again…", "Making a new proof for the new wallet…");
    if (!(await refusal(round.back(YOU, people[9]!.wallet)))) throw Error("the second ticket was not refused");
    turnAway(2);
    everybody(`<span class="no">Refused</span> · wallet <code>${short(people[9]!.wallet)}</code> repeated mark ${mark(mine.nullifier)}.`);
    say('<span class="no">Refused.</span> The repeated mark links both attempts in this sale. Can the creator buy twice?');
    await ask("Let the creator try");
    busy("Checking the creator…", "Testing the creator’s card with a new wallet…");
    if (!(await refusal(round.back(0, people[10]!.wallet)))) throw Error("the creator got a second ticket");
    turnAway(3);
    everybody(`<span class="no">Refused</span> · wallet <code>${short(people[10]!.wallet)}</code> repeated mark ${mark(creator.nullifier)}.`);
    say('<span class="no">Creator refused too.</span> Three other cards can fill the last three seats.');
  } else say("Three other cards can fill the last three seats.");

  await ask("Let them in");
  for (let i = 2; i < SEATS; i++) {
    busy(`Ticket ${i + 1} of ${SEATS}…`, i === SEATS - 1 ? "The fifth ticket launches the token on Flap…" : "Checking the next card…");
    await round.back(i);
    seat(i, "mask", `buyer ${i + 1}`);
  }
  const token = await round.get("token");
  everybody(`<span class="yes">Launched</span> by the fifth ticket, token <code>${short(token)}</code>. 3 test BNB went into its pool.`);
  const share = await round.claim(people[YOU]!.wallet);
  everybody(`Seat two claimed ${(share / 10n ** 18n).toLocaleString("en")} tokens, one equal share.`);
  say('<span class="yes">Flap practice complete.</span> Five tickets, five equal shares. One is yours. <a href="film.mp4#t=38.6">Watch our OpenFour example</a> (0:38).<span class="part small">Our OpenFour copy trades from ticket one. With 100,000 tokens for five seats, each gets 20,000. Buy 12,000 and that wallet can buy 8,000 more. A new wallet with that card gets no second seat.</span>');
  await ask("Play again");
  location.reload();
}
$("start").onclick = () => {
  ($("start") as HTMLButtonElement).disabled = true;
  $("seats").parentElement!.classList.add("playing");
  play().catch((e) => {
    console.error(e);
    say('Practice stopped. No transaction was sent. Restart or <a href="#receipt-check">inspect saved tickets</a>.');
    ask("Try again").then(() => location.reload());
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
// Opening the proof is the default. A toggle event can fire before this module loads.
try { checked(receipts, "Saved receipts"); }
catch {
  output.className = "no";
  output.textContent = "The saved receipts did not pass. Try the live check.";
}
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
    output.textContent = "Could not read all five receipts live. Use the saved receipts or try again.";
  } finally { refresh.disabled = false; }
};

const visitReceipts = () => {
  if (location.hash === "#receipt-check") ($("receipt-check") as HTMLDetailsElement).open = true;
};
window.addEventListener("hashchange", visitReceipts);
visitReceipts();
