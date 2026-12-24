// What the two live launches share: links, the way onto the list, and a way on when something does not work.
import { Identity } from "@semaphore-protocol/identity";
import type { Hex } from "viem";
import { again, another, calls, forget, installGuard, MOST, openWay } from "./net.ts";
import { TAP, type Fee, type live, type Place } from "./live.ts";
import { $, choose, everybody, only, say, short } from "./ui.ts";
installGuard();
const EXPLORER = "https://testnet.bscscan.com";
export const link = (kind: "tx" | "address", h: string, text = `<code>${short(h)}</code>`) => `<a href="${EXPLORER}/${kind}/${h}" target="_blank" rel="noreferrer noopener">${text}</a>`;
const count = setInterval(() => { $("traffic").textContent = `${calls.length} requests to BNB Chain so far, all through the mixnet`; }, 1000);
/** EXIT is the way out of the mixnet by which this visitor joined, FEE what the tap paid for it. */
export type Kept = { secret: string; verified: string; txs: string[]; exit: string; fee?: Fee };
export const getPlace = () => fetch("place.json").then((r) => (r.ok ? r.json() : null), () => null) as Promise<Place | null>;
export const files = new URL("snark", location.href).href;
/** For a visitor who cannot or need not go through the whole visit here. */
export const WAYS = `You can still watch <a href="film.mp4">the film of a whole visit</a> (two minutes) or play <a href="./">the practice launch</a> (one minute, needs no mixnet).`;

/** Opens a way through the mixnet and returns the address of its exit, never the one to AVOID. When an exit was given up the
 *  page has loaded again, so it says so and offers something else. */
export const way = (text: string, avoid?: string) => { say(again ? `${another()} ${WAYS}` : text); return openWay(avoid); };
/** One sentence with both addresses, measured through both tunnels. */
export const places = (kept: Kept, exit: string) => `You joined from <code>${kept.exit}</code> and buy from <code>${exit}</code>, two different exits of the mixnet.`;

const apart = (a: Fee, b: Fee) => {
  const s = Math.round(Math.abs(b.at - a.at) / 1000);
  return s < 100 ? `${s} seconds` : s < 6000 ? `${Math.round(s / 60)} minutes` : s < 172_800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86_400)} days`;
};
/** The proof does not connect the two wallets of a visitor, but the tap does: it pays the fees of both. So the page says it and
 *  links both payments. Older visits did not keep the first one, they get the tap's own page. */
export const leak = (joined?: Fee, paid?: Fee) => `One test wallet of ours paid the fees of both wallets: ${joined && paid
  ? `${link("tx", joined.hash)} for the one that joined, about ${apart(joined, paid)} later ${link("tx", paid.hash)} for the one that paid` : link("address", TAP.address)}. <span class="no">That can connect them.</span>`;
/** The end of both launches: what the proof hides, what this demo gives away, and what to do in earnest. */
export const lesson = (onList: number, joined?: Fee, paid?: Fee) => `<span class="part">Everybody can count the five. The creator is known. For the others, no proof says which of the ${onList} people on the list they are. <strong>But this quick demo gives you away:</strong> one test wallet paid the fees of both your wallets${joined && paid
  ? `, about ${apart(joined, paid)} apart (${link("tx", joined.hash, "first")}, ${link("tx", paid.hash, "second")})` : ` (${link("address", TAP.address, "see its payments")})`}. In earnest, leave a day between the two and fill each wallet from a different place.</span>`;
/** The end of both launches, in small: the way the requests took. */
export const travelled = (kept: Kept, exit: string) => `<span class="part small">Since the page loaded again, ${calls.length} requests went to BNB Chain, every one through the mixnet. ${places(kept, exit).replace("buy", "bought")}</span>`;

/** Step one of both launches. Ends with a new page load. Kept in this tab only, gone when it closes. */
export async function join(game: ReturnType<typeof live>, key: string, exit: string) {
  say("Your first wallet gets its test card, then asks for a place on the list. That part is public…");
  const me = new Identity(), verified = game.wallet();
  const r = await game.join(verified, me);
  sessionStorage.setItem(key, JSON.stringify({ secret: me.export(), verified: verified.address, txs: [r.asked, r.admitted], exit, fee: game.fees.get(verified.address) } satisfies Kept));
  joined(verified.address, r.admitted);
  say("You are on the list. The page now forgets this wallet and opens a second way through the mixnet, so the two halves arrive from different places.");
  await choose("Go on with a new connection");
  location.reload();
}
export function joined(wallet: string, tx: string) {
  everybody(`Verified wallet ${link("address", wallet)} joined the list: ${link("tx", tx)}`);
  only("The secret behind your entry. It stays in this tab.");
}
export const kept = (key: string) => JSON.parse(sessionStorage.getItem(key) ?? "null") as Kept | null;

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
