// One seat in somebody else's launch: seat.html#LAUNCH. The visitor is one person, nobody else is played here.
// Three page loads, three tunnels: look, join, look again and pay. The node that sees somebody join must not see at the same
// exit which launch that person looks at, so nothing about the launch is asked on the way that joins.
import { Identity } from "@semaphore-protocol/identity";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { getAddress, type PrivateKeyAccount } from "viem";
import { amount, creator, type State } from "./create.ts";
import { flap, flapPage } from "./flap.ts";
import { CHANGE, frozenList, TAP, USD, type Fee } from "./live.ts";
import { ask, mixnet } from "./net.ts";
import { $, chairs, choose, everybody, only, say } from "./ui.ts";
import { again, files, getPlace, leak, link, places, run, way, type Hex, type Kept } from "./visit.ts";

const KEY = "headcount-seat", JOIN = "headcount-seat-join", GO = "headcount-seat-go";
/** Kept in this browser: joining and paying can be days apart. Never sent anywhere. */
type Mine = { me?: Kept; paid: Record<Hex, { key: Hex; hash?: Hex; fee?: Fee }> };
const stored = (): Mine => JSON.parse(localStorage.getItem(KEY) ?? `{"paid":{}}`), mine = stored();
/** Another tab may have joined or paid since this one was opened. What it kept stays: a lost key is a lost ticket. */
const save = () => { const now = stored(); mine.me = now.me ?? mine.me; mine.paid = { ...now.paid, ...mine.paid }; localStorage.setItem(KEY, JSON.stringify(mine)); };
/** Written in one way only, because the tickets are kept under it. */
const asked = location.hash.slice(1), launcher = (/^0x[0-9a-fA-F]{40}$/.test(asked) ? getAddress(asked.toLowerCase()) : "0x") as Hex, safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (t: bigint) => new Date(Number(t) * 1000).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
const DEMO = `You can <a href="flap.html">take a seat in a launch that we play with you</a> instead.`;
const load = async () => { location.reload(); return new Promise<never>(() => {}); };
addEventListener("hashchange", () => location.reload());

function listed(me: Kept) {
  everybody(`Verified wallet ${link("address", me.verified)} joined the list: ${link("tx", me.txs[1]!)}`);
  only("The secret behind your entry. It stays in this browser.");
}

async function start(): Promise<unknown> {
  if (launcher === "0x") { say(`This page needs the link of a launch. Ask its creator for it. ${DEMO}`); await choose("Open a launch of my own"); location.href = "create.html"; return; }
  const place = (await getPlace())!, game = flap(place, mixnet(), 800, files);
  const avoid = sessionStorage.getItem(JOIN);
  if (avoid && !mine.me) { // the second load, for joining only
    const exit = await way("Opening a new way through the mixnet, for joining only…", avoid);
    say("Your first wallet gets its test card, then asks for a place on the list. That part is public, and newcomers wait 15 seconds…");
    const me = new Identity(), verified = game.wallet(), r = await game.join(verified, me);
    mine.me = { secret: me.export(), verified: verified.address, txs: [r.asked, r.admitted], exit, fee: game.fees.get(verified.address) }; save();
    sessionStorage.removeItem(JOIN);
    listed(mine.me);
    say("You are on the list. For looking at the launch again, and for paying later, the page loads again and takes another way.");
    await choose("Go on with a new connection");
    sessionStorage.setItem(GO, "1");
    return load();
  }
  if (mine.me) listed(mine.me);
  if (!sessionStorage.getItem(GO) && !again) await choose("Look at this launch");
  const exit = await way("Opening a way through the mixnet…", mine.me?.exit);
  sessionStorage.removeItem(GO);
  const paid = mine.paid[launcher], key = paid?.key ?? generatePrivateKey(), wallet = privateKeyToAccount(key);
  const app = creator({ request: ({ method, params }) => ask(method, params) }, wallet.address, place);
  say("Asking the chain about this launch…");
  if (!(await app.ours(launcher))) { say(`There is no launch of ours at the address in this link. ${DEMO}`); return $("buttons").replaceChildren(); }
  for (let first = true, last = ""; ; first = false) {
    const s = await app.state(launcher);
    if (first) everybody(`Launch ${link("address", launcher)} by ${link("address", s.creator)}. <a href="${flapPage(launcher)}" target="_blank" rel="noreferrer noopener">Flap's own page of it</a>`);
    if (first && paid && s.mine) told(wallet.address, paid.hash);
    chairs(Number(s.peopleNeeded), Number(s.backers));
    const now = where(s, !!s.mine), text = `<strong><bdi>${safe(s.name)}</bdi></strong> (<bdi>${safe(s.symbol)}</bdi>). ${now.text}`;
    if (text !== last) say(last = text);
    if (now.go === "over") return $("buttons").replaceChildren();
    const buttons = now.go ? [now.go] : ["Look again"];
    const pressed = await Promise.race([choose(...buttons).then(() => true), ...(now.go ? [] : [game.nap(20_000).then(() => false)])]);
    if (!pressed) continue;
    last = "";
    if (now.go === "Join the list") { sessionStorage.setItem(JOIN, exit); return load(); }
    if (now.go === "Pay one ticket") await pay(s, wallet);
    if (now.go === "Collect my share" || now.go === "Take my ticket back") {
      say("Your paying wallet asks the contract…");
      await numbers(wallet);
      const refund = now.go === "Take my ticket back";
      const r = await game.send(wallet, launcher, [{ type: "function", name: refund ? "refund" : "claim", stateMutability: "nonpayable", inputs: [{ type: "address" }], outputs: [] }], refund ? "refund" : "claim", [wallet.address], 250_000n);
      everybody(`${link("address", wallet.address)} ${refund ? "took its ticket back" : "collected its equal share"}: ${link("tx", r.transactionHash)}`);
      for (let i = 0; i < 9 && (await app.state(launcher)).mine; i++) await game.nap(1500);
    }
  }

  function where(s: State, seated: boolean): { text: string; go?: string } {
    const count = `${s.backers} of ${s.peopleNeeded} people have paid`, price = `${amount(s.ticket)} test dollars`;
    if (s.launched) return seated ? { text: `It has started: ${s.peopleNeeded} different people paid. Token ${link("address", s.token)}. Your equal share waits.`, go: "Collect my share" }
      : { text: `It has started: ${s.peopleNeeded} different people paid. Token ${link("address", s.token)}. ${mine.paid[launcher] ? "Your share is in your paying wallet." : DEMO}`, go: "over" };
    if (s.root && s.now >= s.backDeadline) return seated ? { text: `The time is over with ${count}. You get your ticket back.`, go: "Take my ticket back" } : { text: `The time is over with ${count}. ${mine.paid[launcher] ? "Your ticket is back in your paying wallet." : DEMO}`, go: "over" };
    if (seated) return { text: `Your ticket is paid. ${count}, until ${day(s.backDeadline)}. The last ticket starts the token. You can close this page and come back with the same browser.` };
    if (!s.root) return mine.me ? { text: `You are on the list. Its creator has not frozen it yet${s.now < s.joinDeadline ? `, that is possible from ${day(s.joinDeadline)} on` : ""}. After that you can pay here, with the same browser. Waiting…` }
      : { text: `It needs ${s.peopleNeeded} different people, one ticket each, ${BigInt(s.quoteToken) ? price : `${amount(s.ticket)} test BNB`}. First join the list of people, before it is frozen. For that the page loads again and takes another way, so that the network node does not see which launch a newcomer looked at.`, go: "Join the list" };
    if (!mine.me) return { text: `Its list of people is frozen, and you are not on it. So you cannot pay for this one. ${DEMO}`, go: "over" };
    if (s.quoteToken.toLowerCase() !== USD.toLowerCase()) return { text: `A ticket costs ${amount(s.ticket)} test BNB, more than this page can give you. It can only pay in test dollars. ${DEMO}`, go: "over" };
    if (!s.creatorSeated) return { text: "The list is frozen. The creator pays first, and has not done it yet. Waiting…" };
    return { text: `${count}, until ${day(s.backDeadline)}. Your turn: a new wallet pays ${price} for "somebody on the list".`, go: "Pay one ticket" };
  }
  function told(at: Hex, hash?: Hex) {
    everybody(`Wallet ${link("address", at)} paid for somebody on the list${hash ? `: ${link("tx", hash)}` : ""}`);
    everybody(leak(mine.me!.fee, mine.paid[launcher]?.fee));
    only(`The somebody is you. ${link("address", at)} and ${link("address", mine.me!.verified)} are the same person. The proof does not say it, but the fees can.`);
  }
  /** After a reload the paying wallet has sent something already, so its next number is asked for. */
  async function numbers(from: PrivateKeyAccount) { const n = await game.pub.getTransactionCount({ address: from.address, blockTag: "pending" }); game.nonces.set(from.address, n); return n; }
  async function pay(s: State, from: PrivateKeyAccount) {
    if (stored().paid[launcher]?.key !== mine.paid[launcher]?.key) return load(); // another tab pays for this launch already
    const me = Identity.import(mine.me!.secret), group = frozenList(await game.list(), s.root);
    if (!group) throw Error("The frozen list could not be read. Please try again.");
    if (group.indexOf(me.commitment) < 0) { say(`You joined after this list was frozen, so you cannot pay for this launch. Your place counts for later ones.`); await choose("Take a seat in a launch played with you"); location.href = "flap.html"; }
    mine.paid[launcher] ??= { key }; save(); // before anything is sent, so a reload goes on with it
    only(places(mine.me!, exit));
    say("Your new wallet gets test coins for the fees and test dollars for one ticket…");
    // Whoever comes last also pays for making the token. With two seats left that may be this visitor.
    const role = s.peopleNeeded - s.backers <= 2n ? "lastTicket" : "ticketAndClaim", [sent, holds] = await Promise.all([numbers(from), game.pub.getBalance({ address: from.address })]);
    if (holds < CHANGE[role] / 2n) {
      if ((await game.pub.getBalance({ address: TAP.address })) < CHANGE[role]) throw Error("The tap that pays the fees is empty.");
      await game.change([from.address, role]);
      mine.paid[launcher]!.fee = game.fees.get(from.address); save();
    }
    if (sent < 2) await game.dollars(from, launcher, s.ticket);
    say("Your browser makes the proof, then the new wallet pays one ticket…");
    const r = await game.back({ launcher, group, hash: "0x", onList: 0 }, me, from, role === "lastTicket" ? "last" : "ticket");
    mine.paid[launcher]!.hash = r.hash; save();
    told(from.address, r.hash);
    for (let i = 0; i < 9 && !(await app.state(launcher)).mine; i++) await game.nap(1500);
  }
}
run(start, KEY);
