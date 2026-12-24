// The OpenFour launch: live.html
import { Identity } from "@semaphore-protocol/identity";
import { mixnet } from "./net.ts";
import { toFunctionSelector } from "viem";
import { live, playedPerson } from "./live.ts";
import { choose, everybody, only, say, SEATS, seat, turnAway, YOU } from "./ui.ts";
import { again, files, getPlace, join, joined, kept, leak, lesson, link, places, run, travelled, way, type Kept } from "./visit.ts";
const KEY = "headcount-live", SEATED = toFunctionSelector("PeopleAlreadySeated(uint256)");

async function start() {
  const place = await getPlace();
  if (!place) { say(`The test network launch opens soon. Until then, take the <a href="./">practice launch</a>: the same contracts, inside your browser.`); return; }
  const game = live(place, mixnet(), 800, files), before = kept(KEY);
  if (before) return sit(game, before);
  if (!again) await choose("Join the list");
  return join(game, KEY, await way("Opening a way through the mixnet…"));
}

async function sit(game: ReturnType<typeof live>, kept: Kept) {
  const me = Identity.import(kept.secret), creator = game.wallet(), mine = game.wallet(), second = game.wallet();
  joined(kept.verified, kept.txs[1]!);
  say("Next, somebody creates a token. It can sell out only when five different people have bought.");
  if (!again) await choose("Let the creator start");
  const exit = await way("Opening a second way through the mixnet…", kept.exit);
  sessionStorage.removeItem(KEY);
  say("The creator makes the token, and the list freezes…");
  const others = Array.from({ length: SEATS - 2 }, () => game.wallet());
  const launch = await game.open(creator, [mine, ...others]);
  everybody(`Token ${link("address", launch.token)} created. ${launch.group.size} people stand on its frozen list.`);
  say("The creator takes the first seat, face showing…");
  await game.sit(launch, playedPerson(0), creator);
  seat(0, "face", "creator");
  say(`Your turn. A new wallet, never seen before, buys for "somebody on the list". ${places(kept, exit)}`);
  await choose("Take a seat");
  say("Your browser makes the proof, then the new wallet buys…");
  const bought = await game.sit(launch, me, mine);
  if ("refused" in bought) throw Error("the contract refused your seat");
  seat(YOU, "mask", "somebody");
  everybody(`Wallet ${link("address", mine.address)} bought for somebody on the list: ${link("tx", bought.hash)}`);
  everybody(leak(kept.fee, game.fees.get(mine.address)));
  only(`The somebody is you. ${link("address", mine.address)} and ${link("address", kept.verified)} are the same person. The proof does not say it, but the fees can.`);
  say("Now try to cheat: come back with a third wallet.");
  if ((await choose("Take a second seat", "Skip the cheating")) === 0) {
    say("Asking the contract with a new proof for the new wallet…");
    const said = await game.sit(launch, me, second, true);
    if (!("refused" in said) || !said.refused!.startsWith(SEATED)) throw Error("the contract did not refuse the second seat");
    turnAway(2);
    everybody(`<span class="no">Refused:</span> a second seat of a person who has one. The contract says <code>PeopleAlreadySeated</code>, so the page did not send it.`);
    say("Refused. The new wallet carries the same mark, because the mark comes from you and not from the wallet.");
    await choose("Let the others in");
  }
  const take = async (i: number) => {
    const r = await game.sit(launch, playedPerson(i - 1), others[i - 2]!);
    if ("refused" in r) throw Error("a played person was refused");
    seat(i, "mask", "somebody");
    return r;
  };
  say("Two more people buy at the same time…");
  await Promise.all([take(2), take(3)]);
  say("The fifth person. This purchase also moves the token to the open market…");
  const end = await take(4);
  if (end.launched) everybody(`<span class="yes">Sold out by five people.</span> The token moved to PancakeSwap: ${link("tx", end.hash)}`);
  say(`Done, on the public test network. Five people bought, and the fifth purchase ${link("tx", end.hash, end.launched ? "moved the token to PancakeSwap" : "went through")}. ${lesson(launch.group.size, kept.fee, game.fees.get(mine.address))} ${travelled(kept, exit)}`);
  await choose("Play again");
  location.reload();
}

run(start, KEY);
