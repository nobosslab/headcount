// The OpenFour launch: live.html
import { mixnet } from "./net.ts";
import { getAddress, toFunctionSelector } from "viem";
import { inField, live, playedPerson, prove, proveTwice } from "./live.ts";
import { choose, everybody, only, say, seat, turnAway } from "./ui.ts";
import { again, answer, files, getPlace, join, joined, kept, lesson, link, newOrder, places, run, travelled, wallets, way, type Four } from "./visit.ts";
const KEY = "headcount-live-four", SEATED = toFunctionSelector("PeopleAlreadySeated(uint256)");

async function start() {
  const place = await getPlace();
  if (!place) { say(`The test network launch opens soon. Until then, take the <a href="./">practice launch</a>: the same contracts, inside your browser.`); return; }
  const game = live(place, mixnet(), 800, files), before = kept(KEY);
  if (before) return sit(game, before);
  if (!again) await choose("Join the list");
  return join(game, KEY, await way("Opening a way through the mixnet…"));
}

async function sit(game: ReturnType<typeof live>, four: Four) {
  const { buyers, mine } = newOrder(game, four), them = buyers.map((b) => b.wallet), creator = game.wallet();
  joined(four);
  say("Next, somebody creates a token. It can sell out only when five different people have bought.");
  if (!again) await choose("Let the creator start");
  const exit = await way("Opening a second way through the mixnet…", four.exit);
  sessionStorage.removeItem(KEY);
  say("The creator makes the token, and the list freezes…");
  const launch = await game.open(creator, them);
  everybody(`Token ${link("address", launch.token)} created. ${launch.group.size} people stand on its frozen list.`);
  say("The creator takes the first seat, face showing…");
  const face = await prove(playedPerson(0), launch.group, creator.address, launch.token, files), proofs = proveTwice(buyers, launch.group, launch.token, files);
  proofs.catch(() => {}); // waited for below, where the page can say what went wrong
  if ("refused" in await game.sit(launch, face, creator)) throw Error("the contract refused the creator");
  seat(0, "face", "creator");
  say(`Your turn. A new wallet, never seen before, buys for "somebody on the list". ${places(four, exit)} Do you want to cheat first, and come with two wallets?`);
  if ((await choose("Take two seats", "Take one seat")) === 0) {
    say("Your browser makes a proof for each of your two wallets and asks the contract about both, one after the other…");
    // Asked for all four, and only your answer is shown. Otherwise the network node would know whose mark came with two wallets.
    const said = await Promise.all((await proofs).map((p, i) => game.twoSeats(launch, them[i]!.address, p)));
    if (!said.every((s) => s.startsWith(SEATED))) throw Error("the contract did not refuse the second seat");
    turnAway(2);
    only(`<span class="no">Refused:</span> your second seat. The contract would give you one and says <code>PeopleAlreadySeated</code> to another. That was a question, nothing was sent.`);
    say("One seat, not two. Your second wallet carries the same mark, because the mark comes from you and not from the wallet.");
    await choose("Take one seat");
  }
  say("You and the three others buy at the same moment, in an order drawn by lot. The last purchase also moves the token to the open market…");
  const { bought, launched } = await game.sitAll(launch, them, (await proofs).map(([own]) => inField(own))), they = bought.map((r) => ({ wallet: getAddress(r.from), hash: r.transactionHash }));
  they.forEach((_, i) => seat(i + 1, "mask", "somebody"));
  everybody(`Four new wallets bought for four people on the list: ${wallets(they)}`);
  if (launched) everybody(`<span class="yes">Sold out</span> by the fifth purchase. The token moved to PancakeSwap: ${link("tx", they[3]!.hash)}`);
  say(`Done, on the public test network. The fifth purchase ${link("tx", they[3]!.hash, launched ? "moved the token to PancakeSwap" : "went through")}. ${lesson(four, "bought", they, launch.group.size)} ${travelled(four, exit)}`);
  game.giveBack([creator, ...them]).catch(() => {});
  return answer(four, mine.address);
}

run(start, KEY);
