// The Flap launch: flap.html
import { Identity } from "@semaphore-protocol/identity";
import { mixnet } from "./net.ts";
import { flap, flapPage, mineSalt, type Finished } from "./flap.ts";
import { playedPerson, TAP } from "./live.ts";
import { $, choose, everybody, only, say, SEATS, seat, turnAway, YOU } from "./ui.ts";
import { again, files, getPlace, join, joined, kept, leak, lesson, link, places, run, travelled, way, WAYS, type Hex, type Kept } from "./visit.ts";
const KEY = "headcount-flap";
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
  everybody(`One test wallet of ours pays the fees on the pages where people take a seat: ${link("address", TAP.address)}. <span class="no">Its payments can show who is who.</span>`);
  only("Which person on the list is behind a wallet. No proof says it, but here the fees can. The people were played by us or by a visitor of this page.");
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

async function tickets(kept: Kept) {
  const me = Identity.import(kept.secret), creator = game.wallet(), mine = game.wallet(), second = game.wallet(), salt = mineSalt();
  joined(kept.verified, kept.txs[1]!);
  say("Next, somebody opens a launch on Flap. The token starts only when five different people have paid one ticket each.");
  if (!again) await choose("Let the creator start");
  const exit = await way("Opening a second way through the mixnet…", kept.exit);
  sessionStorage.removeItem(KEY);
  if (!(await game.enough())) return nearlyEmpty();
  say("The creator opens the launch through Flap's Portal, and the list freezes…");
  const others = Array.from({ length: SEATS - 2 }, () => game.wallet());
  const launch = await game.open(creator, await salt, [mine, ...others]);
  everybody(`Launch ${link("address", launch.launcher)} opened through Flap's Portal: ${link("tx", launch.hash)}. ${launch.onList} people stand on its frozen list.`);
  say("The creator pays the first ticket, face showing…");
  const first = await game.back(launch, playedPerson(0), creator, "creator");
  seat(0, "face", "creator");
  everybody(`The creator paid the first ticket: ${link("tx", first.hash)}`);
  say(`Your turn. A new wallet, never seen before, pays for "somebody on the list". ${places(kept, exit)}`);
  await choose("Take a seat");
  say("Your browser makes the proof, then the new wallet pays one ticket…");
  const paid = await game.back(launch, me, mine);
  seat(YOU, "mask", "somebody");
  everybody(`Wallet ${link("address", mine.address)} paid for somebody on the list: ${link("tx", paid.hash)}`);
  everybody(leak(kept.fee, game.fees.get(mine.address)));
  only(`The somebody is you. ${link("address", mine.address)} and ${link("address", kept.verified)} are the same person. The proof does not say it, but the fees can.`);
  say("Now try to cheat: come back with a third wallet.");
  if ((await choose("Take a second seat", "Skip the cheating")) === 0) {
    say("Asking the contract with a new proof for the new wallet…");
    const said = await game.refusal(launch, me, second.address);
    if (said !== "AlreadyBacked") throw Error(`the contract did not refuse the second ticket: ${said}`);
    turnAway(2);
    everybody(`<span class="no">Refused:</span> a second ticket of a person who has paid. The contract says <code>${said}</code>, so the page did not send it.`);
    say("Refused. The new wallet carries the same mark, because the mark comes from you and not from the wallet.");
    await choose("Let the others in");
  }
  const take = async (i: number, kind?: "last") => {
    const r = await game.back(launch, playedPerson(i - 1), others[i - 2]!, kind);
    seat(i, "mask", "somebody");
    return r;
  };
  say("Two more people pay at the same time…");
  await Promise.all([take(2), take(3)]);
  say("The fifth person. The same transaction makes the token and fills its pool…");
  const end = await take(4, "last");
  if (!end.token) throw Error("the fifth ticket did not launch the token");
  everybody(`<span class="yes">Launched by five people.</span> Flap's Portal made the token ${link("address", end.token)}: ${link("tx", end.hash)}`);
  say("Launched. Your paying wallet collects its share…");
  const share = await game.claim(launch, mine);
  only(`${(share / 10n ** 18n).toLocaleString("en")} tokens in your paying wallet. Every ticket gets the same.`);
  say(`Done, on the public test network. Five people paid, and the fifth ticket ${link("tx", end.hash, "made the token")}. ${flapShows(launch.launcher)} ${lesson(launch.onList, kept.fee, game.fees.get(mine.address))} ${travelled(kept, exit)}`);
  await choose("Play again");
  location.reload();
}

run(start, KEY, async (e) => {
  if (e.tap) return `${show(await game.last(record).catch(() => record))} ${WAYS}`;
  if (e.tunnel) return `${show(record)} ${WAYS}`;
  return `${WAYS} Or look at ${onFlap(record.launcher, "Flap's own page of an earlier launch")}.`;
});
