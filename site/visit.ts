// What the two live launches share: links, the way onto the list, and a way on when something does not work.
import { Identity } from "@semaphore-protocol/identity";
import type { Hex } from "viem";
import { again, another, calls, forget, installGuard, MOST, openWay } from "./net.ts";
import type { live, Place } from "./live.ts";
import { $, choose, everybody, only, say, short } from "./ui.ts";
installGuard();
const EXPLORER = "https://testnet.bscscan.com";
export const link = (kind: "tx" | "address", h: string, text = short(h)) => `<a href="${EXPLORER}/${kind}/${h}" target="_blank" rel="noreferrer noopener"><code>${text}</code></a>`;
const count = setInterval(() => { $("traffic").textContent = `${calls.length} requests to BNB Chain so far, all through the mixnet`; }, 1000);
/** EXIT is the way out of the mixnet by which this visitor joined. */
export type Kept = { secret: string; verified: string; txs: string[]; exit: string };
export const getPlace = () => fetch("place.json").then((r) => (r.ok ? r.json() : null), () => null) as Promise<Place | null>;
export const files = new URL("snark", location.href).href;
/** For a visitor who cannot or need not go through the whole visit here. */
export const WAYS = `You can still watch <a href="film.mp4">the film of a whole visit</a> (two minutes) or play <a href="./">the practice launch</a> (one minute, needs no mixnet).`;

/** Opens a way through the mixnet and returns the address of its exit, never the one to AVOID. When an exit was given up the
 *  page has loaded again, so it says so and offers something else. */
export const way = (text: string, avoid?: string) => { say(again ? `${another()} ${WAYS}` : text); return openWay(avoid); };
/** One sentence with both addresses, measured through both tunnels. */
export const places = (kept: Kept, exit: string) => `You joined from <code>${kept.exit}</code> and buy from <code>${exit}</code>, two different exits of the mixnet.`;

/** Step one of both launches. Ends with a new page load. Kept in this tab only, gone when it closes. */
export async function join(game: ReturnType<typeof live>, key: string, exit: string) {
  say("Your first wallet gets its test card, then asks for a place on the list. That part is public…");
  const me = new Identity(), verified = game.wallet();
  const r = await game.join(verified, me);
  sessionStorage.setItem(key, JSON.stringify({ secret: me.export(), verified: verified.address, txs: [r.asked, r.admitted], exit } satisfies Kept));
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
