// What the two live launches share: links, the way onto the list, and a way on when something does not work.
import { Identity } from "@semaphore-protocol/identity";
import type { Hex } from "viem";
import { again, another, calls, forget, installGuard, MOST, openWay } from "./net.ts";
import { shuffle, TAP, type Fee, type live, type Person, type Place } from "./live.ts";
import { $, choose, everybody, only, say, short } from "./ui.ts";
installGuard();
const EXPLORER = "https://testnet.bscscan.com";
export const link = (kind: "tx" | "address", h: string, text = `<code>${short(h)}</code>`) => `<a href="${EXPLORER}/${kind}/${h}" target="_blank" rel="noreferrer noopener">${text}</a>`;
const count = setInterval(() => { $("traffic").textContent = `${calls.length} requests to BNB Chain so far, all through the mixnet`; }, 1000);
/** For seat.html. EXIT is the way out of the mixnet by which this visitor joined, FEE what the tap paid for it. */
export type Kept = { secret: string; verified: string; txs: string[]; exit: string; fee?: Fee };
type Game = Pick<ReturnType<typeof live>, "wallet" | "joinAll">;
/** For the two played launches: the visitor and three people the page has just made up, in the order they joined. ME is the visitor's place. */
export type Four = { people: { secret: string; verified: Hex; tx: Hex }[]; me: number; exit: string };
export const getPlace = () => fetch("place.json").then((r) => (r.ok ? r.json() : null), () => null) as Promise<Place | null>;
export const files = new URL("snark", location.href).href;
/** For a visitor who cannot or need not go through the whole visit here. */
export const WAYS = `You can still watch <a href="film.mp4">the film of a whole visit</a> (under three minutes) or play <a href="./">the practice launch</a> (one minute, needs no mixnet).`;

/** Opens a way through the mixnet and returns the address of its exit, never the one to AVOID. When an exit was given up the
 *  page has loaded again, so it says so and offers something else. */
export const way = (text: string, avoid?: string | string[]) => { say(again ? `${another()} ${WAYS}` : text); return openWay(avoid); };
/** One sentence with both addresses, measured through both tunnels. */
export const places = (kept: { exit: string }, exit: string) => `You joined from <code>${kept.exit}</code> and buy from <code>${exit}</code>, two different exits of the mixnet.`;

const apart = (a: Fee, b: Fee) => {
  const s = Math.round(Math.abs(b.at - a.at) / 1000);
  return s < 100 ? `${s} seconds` : s < 6000 ? `${Math.round(s / 60)} minutes` : s < 172_800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86_400)} days`;
};
/** For seat.html, where nobody is played beside the visitor. The proof does not connect their two wallets, but the tap does: it pays the fees of both. So the page says it and
 *  links both payments. Older visits did not keep the first one, they get the tap's own page. */
export const leak = (joined?: Fee, paid?: Fee) => `One test wallet of ours paid the fees of both wallets: ${joined && paid
  ? `${link("tx", joined.hash)} for the one that joined, about ${apart(joined, paid)} later ${link("tx", paid.hash)} for the one that paid` : link("address", TAP.address)}. <span class="no">That can connect them.</span>`;
/** Wallets that did the same at the same moment, each with its transaction. */
export const wallets = (list: { wallet: Hex; hash: Hex }[]) => list.map((x) => link("tx", x.hash, `<code>${short(x.wallet)}</code>`)).join(", ");
const verified = (four: Four) => four.people.map((p) => ({ wallet: p.verified, hash: p.tx }));
/** The end of both launches: who came, who is played, what an outsider can see, and what to do in earnest. */
export const lesson = (four: Four, did: "paid" | "bought", they: { wallet: Hex; hash: Hex }[], onList: number) => `<span class="part"><strong>Four joined, four ${did}. One is you. Try to find yourself.</strong> Joined: ${wallets(verified(four))}. ${did[0]!.toUpperCase() + did.slice(1)}: ${wallets(they)}. The three others are played by this page, with secrets it has just made up and gives to nobody. A blind guess is right once in four.</span><span class="part">It hides you no better than that. ${link("address", TAP.address, "One test wallet")} pays all the fees, so everybody sees that these four came together, and the other ${onList - 4} people on the list do not help. In earnest the others are real people. Leave a day between joining and ${did === "paid" ? "paying" : "buying"}, and fill each wallet from a different place.</span>`;
/** The end of both launches, in small: the way the requests took. */
export const travelled = (kept: { exit: string }, exit: string) => `<span class="part small">Since the page loaded again, ${calls.length} requests went to BNB Chain, every one through the mixnet. ${places(kept, exit).replace("buy", "bought")}</span>`;

/** Step one of both launches. Ends with a new page load. Kept in this tab only, gone when it closes. */
export async function join(game: Game, key: string, exit: string) {
  say("You and three people played by this page get a test card each, then ask for a place on the list, all in the same minute. That part is public…");
  const [me, ...others] = Array.from({ length: 4 }, (): Person => ({ id: new Identity(), wallet: game.wallet() })), all = shuffle([me!, ...others]);
  const done = await game.joinAll(all);
  const four: Four = { people: all.map((p, i) => ({ secret: p.id.export(), verified: p.wallet.address, tx: done[i]!.admitted })), me: all.indexOf(me!), exit };
  sessionStorage.setItem(key, JSON.stringify(four));
  joined(four);
  say("You are on the list, and so are the three others. The page now forgets these wallets and opens a second way through the mixnet, so the two halves arrive from different places.");
  await choose("Go on with a new connection");
  location.reload();
}
export function joined(four: Four) {
  everybody(`Four verified wallets joined the list: ${wallets(verified(four))}`);
  only("Which of the four you are, and the secret behind your entry. Both stay in this tab.");
}
export const kept = (key: string) => JSON.parse(sessionStorage.getItem(key) ?? "null") as Four | null;
/** The second half: the same four, each with a new wallet, in a new order that has nothing to do with the first one. */
export function newOrder(game: Game, four: Four) {
  const people = four.people.map((p): Person => ({ id: Identity.import(p.secret), wallet: game.wallet() }));
  return { buyers: shuffle(people), mine: people[four.me]!.wallet };
}
/** The last buttons: the answer, for whoever asks, then another round. */
export async function answer(four: Four, mine: Hex) {
  if ((await choose("Show me which one is me", "Play again")) === 0) {
    only(`You joined as ${link("address", four.people[four.me]!.verified)} and came back as ${link("address", mine)}. This page knows it, because it made both wallets.`);
    await choose("Play again");
  }
  location.reload();
}

/** Runs a page. What stops it is said, with a way on. Nothing falls back to a direct request. */
export const run = (page: () => Promise<unknown>, key: string, ways: (e: any) => Promise<string> | string = () => WAYS) => page().catch(async (e) => {
  console.error(e);
  sessionStorage.removeItem(key);
  forget();
  const why = e.tunnel ? "No way through the mixnet worked this time, and nothing was sent without it."
    : e.same ? `After ${MOST} tries the mixnet still led out at <code>${e.same}</code>, the address you joined from. The network node could put the two together, so the page did not buy.` : `It stopped: ${String(e.shortMessage ?? e.message).replace(/[<>&]/g, "").slice(0, 200).replace(/([^.!?…])$/, "$1.")} Nothing was sent past the mixnet.`;
  say(`${why} ${await ways(e)}`);
  choose("Start again").then(() => location.reload());
}).finally(() => setTimeout(() => clearInterval(count), 1500));
export { again, calls, type Hex };
