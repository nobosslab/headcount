// The Flap launch: flap.html
import { mixnet } from "./net.ts";
import { getAddress } from "viem";
import { flap, flapPage, mineSalt, REST, type Finished } from "./flap.ts";
import { playedPerson, prove, proveTwice, TAP } from "./live.ts";
import { $, choose, everybody, only, say, seat, turnAway } from "./ui.ts";
import { again, answer, files, getPlace, join, joined, kept, lesson, link, newOrder, places, run, travelled, wallets, way, WAYS, type Four, type Hex } from "./visit.ts";
const KEY = "headcount-flap-four";
const onFlap = (launcher: Hex, text: string) => `<a href="${flapPage(launcher)}" target="_blank" rel="noreferrer noopener">${text}</a>`;
/** Flap's page of a launch has no word about the tickets or the start, so the link does not promise that. */
const flapShows = (launcher: Hex) => `<strong>${onFlap(launcher, "Flap's own page of this launch")}</strong> shows its target and who opened it, not the tickets.`;
type Game = ReturnType<typeof flap>;
let game: Game;
/** A finished launch that comes with the page, for visitors without a way to the chain. */
const record = await fetch("flap-last.json").then((r) => r.json()) as Finished;

async function start() {
  game = flap((await getPlace())!, mixnet(), 800, files);
  const before = kept(KEY);
  if (before) return tickets(before);
  if (!again && (await choose("Join the list", "Show me a finished launch")) === 1) {
    say(show(record));
    await choose("Now with me");
    return location.reload();
  }
  const exit = await way("Opening a way through the mixnet…");
  return (await game.enough()) ? join(game, KEY, exit) : nearlyEmpty();
}

/** Fills the page with a launch that is over. */
function show(f: Finished) {
  for (const id of ["public", "secret"]) $(id).innerHTML = "";
  everybody(`Launch ${link("address", f.launcher)}. ${f.onList} people stood on its frozen list.`);
  f.tickets.forEach(({ wallet, hash }, i) => {
    seat(i, i ? "mask" : "face", i ? "somebody" : "creator");
    everybody(i ? `Wallet ${link("address", wallet)} paid for somebody on the list: ${link("tx", hash)}` : `The creator paid the first ticket: ${link("tx", hash)}`);
  });
  everybody(`<span class="yes">Launched</span> by the fifth ticket. Token ${link("address", f.token)}`);
  everybody(`One test wallet of ours pays the fees on the pages where people take a seat: ${link("address", TAP.address)}. <span class="no">Its payments show who came together, and who is who if somebody came alone.</span>`);
  only("Which person on the list is behind a wallet. No proof says it. The people were played by us or by a visitor of this page.");
  const when = new Date(f.time * 1000).toLocaleString("en", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
  return `Here is a whole launch, finished on ${when} UTC: five tickets, each with its transaction below, and the last one made the token. ${flapShows(f.launcher)}`;
}
async function nearlyEmpty() {
  say("The tap that pays the fees is nearly empty. Looking for the last finished launch…");
  const f = await game.last(record), now = await game.look(f), text = show(f);
  say(`The tap that pays the fees is nearly empty, so no new launch can start until we refill it. ${text} The chain says now: ${now.backers} of ${now.needed} tickets, ${now.launched ? "launched" : "not launched"}.`);
  await choose("Play the practice launch");
  location.href = "./";
}

async function tickets(four: Four) {
  const { buyers, mine } = newOrder(game, four), them = buyers.map((b) => b.wallet), creator = game.wallet(), salt = mineSalt();
  joined(four);
  say("Next, somebody opens a launch on Flap. The token starts only when five different people have paid one ticket each.");
  if (!again) await choose("Let the creator start");
  const exit = await way("Opening a second way through the mixnet…", four.exit);
  if (!(await game.enough(REST))) return nearlyEmpty(); // the four stay in this tab, a new page load goes on with them
  sessionStorage.removeItem(KEY);
  say("The creator opens the launch through Flap's Portal, and the list freezes…");
  const launch = await game.open(creator, await salt, them);
  everybody(`Launch ${link("address", launch.launcher)} opened through Flap's Portal: ${link("tx", launch.hash)}. ${launch.onList} people stand on its frozen list.`);
  say("The creator pays the first ticket, face showing…");
  const face = await prove(playedPerson(0), launch.group, creator.address, launch.launcher, files), proofs = proveTwice(buyers, launch.group, launch.launcher, files);
  proofs.catch(() => {}); // waited for below, where the page can say what went wrong
  const first = await game.back(launch, face, creator, "creator");
  seat(0, "face", "creator");
  everybody(`The creator paid the first ticket: ${link("tx", first.hash)}`);
  say(`Your turn. A new wallet, never seen before, pays for "somebody on the list". ${places(four, exit)} Do you want to cheat first, and come with two wallets?`);
  if ((await choose("Take two seats", "Take one seat")) === 0) {
    say("Your browser makes a proof for each of your two wallets and asks the contract about both, one after the other…");
    // Asked for all four, and only your answer is shown. Otherwise the network node would know whose mark came with two wallets.
    const said = await Promise.all((await proofs).map((p, i) => game.twoTickets(launch, them[i]!.address, p)));
    if (said.some((s) => s !== "AlreadyBacked")) throw Error(`the contract did not refuse the second ticket: ${said}`);
    turnAway(2);
    only(`<span class="no">Refused:</span> your second seat. The contract would take one ticket from you and says <code>AlreadyBacked</code> to another. That was a question, nothing was sent.`);
    say("One seat, not two. Your second wallet carries the same mark, because the mark comes from you and not from the wallet.");
    await choose("Take one seat");
  }
  say("You and the three others pay at the same moment, in an order drawn by lot. The last ticket makes the token and fills its pool…");
  const { paid, token } = await game.backAll(launch, them, (await proofs).map(([own]) => own)), they = paid.map((r) => ({ wallet: getAddress(r.from), hash: r.transactionHash }));
  if (!token) throw Error("the fifth ticket did not launch the token");
  they.forEach((_, i) => seat(i + 1, "mask", "somebody"));
  everybody(`Four new wallets paid for four people on the list: ${wallets(they)}`);
  everybody(`<span class="yes">Launched</span> by the fifth ticket. Flap's Portal made the token ${link("address", token)}: ${link("tx", they[3]!.hash)}`);
  say("Launched. All four collect their equal share…");
  const [share] = await Promise.all(them.map((w) => game.claim(launch, w)));
  only(`${(share! / 10n ** 18n).toLocaleString("en")} tokens in your paying wallet. Every ticket gets the same.`);
  say(`Done, on the public test network. The fifth ticket ${link("tx", they[3]!.hash, "made the token")}. ${flapShows(launch.launcher)} ${lesson(four, "paid", they, launch.onList)} ${travelled(four, exit)}`);
  game.giveBack([creator, ...them]).catch(() => {});
  return answer(four, mine.address);
}

run(start, KEY, async (e) => {
  if (e.tap) return `${show(await game.last(record).catch(() => record))} ${WAYS}`;
  if (e.tunnel) return `${show(record)} ${WAYS}`;
  return `${WAYS} Or look at ${onFlap(record.launcher, "Flap's own page of an earlier launch")}.`;
});
