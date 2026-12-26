// "Open your own launch": create.html. The state of a launch is read from the chain each time, so a reload loses nothing.
import type { Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { amount, check, creator, leastTicket, LIMITS, reason, type Facts, type Form, type Provider, type State } from "./create.ts";
import { flapPage, type Config } from "./flap.ts";
import type { Place } from "./live.ts";
import { mineSalt, tokenAt } from "./salt.ts";
import { $, chairs, choose, say, short } from "./ui.ts";

type App = ReturnType<typeof creator>;
type Wallet = { info: { name: string; rdns: string }; provider: Provider };
/** On its way to the chain. Written before the wallet is asked, so that a reload finds it. */
type Pending = { account: Hex; launcher: Hex; name: string; hash?: Hex };
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const out = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noreferrer noopener">${text}</a>`;
const scan = (at: Hex, text = `<code>${short(at)}</code>`) => out(`https://testnet.bscscan.com/address/${at}`, text);
const day = (t: bigint) => new Date(Number(t) * 1000).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
const paidIn = (quote: Hex) => (BigInt(quote) ? "test dollars" : "test BNB");
/** Where other people join the list and pay for this launch. */
const seatPage = (launcher: Hex) => new URL(`seat.html#${launcher}`, location.href).href;
const NO = "You said no in the wallet, so nothing was sent.";
const store = {
  get: <T>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(`headcount-create-${key}`)!); } catch { return null; } },
  set: (key: string, value: unknown) => { try { value === null ? localStorage.removeItem(`headcount-create-${key}`) : localStorage.setItem(`headcount-create-${key}`, JSON.stringify(value)); } catch { /* a private window without storage */ } },
};
const NAMES = ["name", "symbol", "people", "ticket", "quote", "join", "back", "meta"] as const;
const field = (n: string) => $(n) as HTMLInputElement;
const written = () => Object.fromEntries(NAMES.map((n) => [n, field(n).value])) as Form;
let shown = "";
/** One part at a time. On a phone the parts are longer than the screen, so a new one starts at its top. */
const show = (...ids: string[]) => {
  for (const id of ["form", "facts", "raw"]) $(id).hidden = !ids.includes(id);
  if (shown !== (shown = ids.join() || "none") && scrollY > 0) document.querySelector(".game")!.scrollIntoView();
};
const table = (rows: [string, string][]) => { $("facts").innerHTML = rows.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join(""); };
/** The search runs in a worker. Browsers inside wallets may refuse that, then the page searches itself. */
const search = () => new Promise<Hex>((done) => {
  const here = () => { void mineSalt().then(done); };
  try {
    const w = new Worker("create-worker.js", { type: "module" });
    w.onmessage = (e) => { w.terminate(); done(e.data); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); here(); };
  } catch { here(); }
});

async function wallets(): Promise<Wallet[]> {
  const found = new Map<string, Wallet>();
  addEventListener("eip6963:announceProvider", (e: any) => { if (e.detail?.provider?.request && e.detail.info) found.set(e.detail.info.uuid ?? e.detail.info.rdns, e.detail); });
  dispatchEvent(new Event("eip6963:requestProvider"));
  await nap(300);
  const old = (window as any).ethereum as Provider | undefined;
  if (!found.size && old?.request) found.set("old", { info: { name: "your wallet", rdns: "old" }, provider: old });
  return [...found.values()].slice(0, 6);
}

async function connect(): Promise<{ provider: Provider; account: Hex }> {
  for (let all = await wallets(), text = ""; ; all = await wallets()) {
    if (!all.length) {
      say(`There is no wallet in this browser. To open a launch you need one, for example MetaMask, and about 0.006 test BNB. BNB Chain's ${out("https://www.bnbchain.org/en/testnet-faucet", "faucet")} gives test BNB away, but wants to see a little real BNB on the address. On a phone, open this page in the browser inside your wallet. Without a wallet you can <a href="flap.html">take a seat in a launch</a>.`);
      await choose("Look for a wallet again");
      continue;
    }
    const before = store.get<string>("wallet"), known = all.find((w) => w.info.rdns === before);
    if (known) {
      const [account] = await known.provider.request({ method: "eth_accounts" }).catch(() => []) as Hex[];
      if (account) return { provider: known.provider, account };
    }
    say(text || "Connect the wallet that will be the creator. Everybody will see its address. You need about 0.006 test BNB, 0.005 of it is Flap's fee.");
    const w = all[await choose(...all.map((x) => `Connect ${x.info.name}`))]!;
    say("Your wallet asks whether this page may see your address…");
    try {
      const [account] = await w.provider.request({ method: "eth_requestAccounts" }) as Hex[];
      if (!account) throw Error("The wallet gave no address.");
      store.set("wallet", w.info.rdns);
      return { provider: w.provider, account };
    } catch (e: any) {
      const why = reason(e);
      text = why === "refused" ? "You said no in the wallet, so this page cannot see your address. Nothing happened." : e?.code === -32002 ? "Your wallet is asking already. Open it and answer there, then press the button again." : `The wallet did not connect: ${safe(why)}`;
    }
  }
}

const CHAIN = `0x${bscTestnet.id.toString(16)}`;
async function rightNetwork(provider: Provider) {
  for (let text = ""; ;) {
    const now = Number(await provider.request({ method: "eth_chainId" }));
    if (now === bscTestnet.id) return;
    say(`${text} Your wallet is on ${({ 1: "Ethereum", 56: "BNB Chain's main network" } as Record<number, string>)[now] ?? `network number ${now}`}. This page works on BNB Chain's test network only, and sends nothing before you change to it.`);
    await choose("Change to the test network");
    say("Your wallet asks whether it may change the network…");
    try {
      try { await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN }] }); }
      catch (e: any) {
        if (reason(e) === "refused") throw e; // else the wallet does not know this network yet
        await provider.request({ method: "wallet_addEthereumChain", params: [{ chainId: CHAIN, chainName: "BNB Chain Testnet", nativeCurrency: { name: "Test BNB", symbol: "tBNB", decimals: 18 }, rpcUrls: ["https://bsc-testnet-rpc.publicnode.com"], blockExplorerUrls: ["https://testnet.bscscan.com"] }] });
      }
      text = "That did not change the network.";
    } catch (e) { text = reason(e) === "refused" ? "You said no in the wallet." : `The wallet did not change: ${safe(reason(e))}`; }
  }
}

const notes = Object.fromEntries(["name", "symbol", "join", "back", "meta"].map((n) => [n, $(`${n}-note`).textContent!]));
/** The notes below the fields: the rule, or in red what is wrong. */
function note(facts: Facts, problems: Partial<Record<keyof Form, string>> = {}) {
  const f = written(), usd = f.quote === "usd", people = /^\d{1,3}$/.test(f.people) ? BigInt(f.people) : 0n, unit = usd ? "test dollars" : "test BNB";
  const texts: Record<string, string> = { ...notes,
    people: `At least ${LIMITS.people}. The list has ${facts.list} people now and must have twice as many as you need, so up to ${facts.list / 2n} work at once.`,
    ticket: `The same for everybody. ${people >= 3n ? `With ${people} people at least ${amount(leastTicket(facts.least[f.quote], people))} ${unit}.` : ""} ${usd ? "Test dollars are free." : "Our page for buyers cannot pay in test BNB, only in test dollars."}` };
  for (const n of Object.keys(texts)) {
    const wrong = problems[n as keyof Form], el = $(`${n}-note`);
    el.textContent = wrong ?? texts[n]!;
    el.className = wrong ? "no" : "";
    field(n).setAttribute("aria-invalid", String(!!wrong));
    field(n).setAttribute("aria-describedby", `${n}-note`);
  }
}

// A public entry in local storage cannot prove that the current wallet can still use it.
const join = async (app: App) => {
  await app.join(say, async () => {
    say("Your pending entry was made with another secret, perhaps in another wallet app. You can open this page there, or start the entry again here. That costs only the network fee, and the wait starts anew.");
    return (await choose("Start again", "Later")) === 0;
  });
};
/** The creator's place on the list. True when it is there. */
async function place(app: App, why: string, later = false) {
  for (let text = why; ;) {
    const { entry } = await app.standing();
    if (entry && app.recognised(entry)) return true;
    if (entry) {
      say("You are on the list already. A free signature shows whether this page can use that place for your ticket.");
      await choose("Sign");
      try {
        if (!(await app.knows(entry, say))) { say("Your place on the list was made with another secret, so this page cannot pay your ticket with it. Please connect another wallet."); await choose("Look again"); continue; }
        return true;
      } catch (e) { const r = reason(e); say(r === "refused" ? NO : safe(r)); await choose("Again"); continue; }
    }
    say(text);
    if ((await choose("Get my place on the list", ...(later ? ["Later"] : []))) === 1) return false;
    try { await join(app); } catch (e) { const r = reason(e); text = `${r === "refused" ? "You said no in the wallet. What was sent before stays, and the page goes on from there." : safe(r)} ${why}`; }
  }
}
const WHY = "The creator pays the first ticket, and only people on the list can pay. So you need a place on it: the same signature twice, three transactions and 15 seconds in between, together about 0.0001 test BNB.";

async function design(app: App) {
  const draft = store.get<Form & { salt?: Hex }>("form");
  if (draft) for (const n of NAMES) if (typeof draft[n] === "string") field(n).value = draft[n];
  let salt = draft?.salt, facts = await app.facts(), again = "";
  const keep = () => store.set("form", { ...written(), salt });
  const live = () => { note(facts); chairs(/^\d{1,3}$/.test(field("people").value.trim()) ? Number(field("people").value) : 1, 0, "you"); keep(); };
  $("form").onsubmit = (e) => e.preventDefault();
  $("form").onkeydown = (e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") ($("buttons").firstElementChild as HTMLElement | null)?.click(); };
  if (field("meta").value) ($("more") as HTMLDetailsElement).open = true;
  let problems: ReturnType<typeof check>["problems"] = {};
  const hello = () => { const mine = store.get<{ launcher: Hex; name: string }[]>("launches") ?? []; return `Connected as ${scan(app.account)}. Fill in what your launch should be. Nothing is sent before you have seen it all.${mine.length ? ` Opened here before: ${mine.map((m) => `<a href="#${m.launcher}">${safe(m.name)}</a>`).join(", ")}.` : ""}`; };
  $("form").oninput = () => { live(); say(hello()); };
  for (;;) {
    show("form"); live(); note(facts, problems);
    say(again || hello());
    const pressed = choose("Check my launch"), wrong = NAMES.find((n) => problems[n]);
    if (wrong) { if (wrong === "meta") ($("more") as HTMLDetailsElement).open = true; field(wrong).focus(); }
    await pressed;
    again = "";
    say("Checking it against the contract's rules…");
    try {
      facts = await app.facts();
      const checked = check(written(), facts), config0 = checked.config, first = NAMES.find((n) => checked.problems[n]);
      problems = checked.problems;
      if (first) { again = `<span class="no">Not yet.</span> ${safe(problems[first]!)}`; continue; }
      show();
      // Without extra time anybody may freeze the list at once, and a creator who is not on it could never start.
      if (!(await place(app, WHY, config0.joinSeconds > 0n)) && !config0.joinSeconds) continue;
      if (!salt) {
        say("Searching an address that ends in 7777, about 65,000 tries…");
        salt = await search(); keep();
      }
      const config: Config = { ...config0, salt }, launcher = await app.predict(salt);
      if (await app.exists(launcher)) { store.set("form", null); return opened(launcher, config.name); }
      const done = await review(app, config, launcher, facts);
      if (done) return done;
    } catch (e) {
      again = `<span class="no">It did not work.</span> ${safe(reason(e))} You can change something and try again.`;
      salt = undefined; keep(); // perhaps somebody else took this address
    }
  }
}

/** Shows what goes out and what it costs, then the wallet asks. Gives the launch when it stands. */
async function review(app: App, config: Config, launcher: Hex, facts: Facts): Promise<Hex | undefined> {
  const total = facts.fee + 700_000n * facts.gasPrice, unit = paidIn(config.quoteToken);
  const poor = facts.balance < total;
  const gas = poor ? 700_000n : (await app.rehearse(config, facts.fee)).gas;
  table([
    ["Launch", `<strong><bdi>${safe(config.name)}</bdi></strong> (<bdi>${safe(config.symbol)}</bdi>)`],
    ["Starts with", `${config.people} different people, ${amount(config.ticket)} ${unit} each, together ${amount(config.people * config.ticket)}`],
    ["List", config.joinSeconds ? `Open until ${day(facts.now + config.joinSeconds)} at least. Then anybody can freeze it.` : "Open until you or anybody else freezes it"],
    ["Deadline", `${Number(config.backSeconds) / 3600 < 48 ? `${Number(config.backSeconds) / 3600} hours` : `${Number(config.backSeconds) / 86400} days`} after the list is frozen`],
    ["Token's address", `<code>${tokenAt(config.salt)}</code>, once it starts`],
    ["Launch's address", `<code>${launcher}</code>`],
    ["Goes to", `Flap's Portal ${scan("0x000042108465206185A077Edc3F3fd2b49060000")}, function <code>newLauncher</code>`],
    ["Costs now", `${amount(facts.fee)} test BNB for Flap, not given back, and about ${Number(amount(gas * facts.gasPrice)).toFixed(5)} for the network`],
    ["Later", `Your own ticket of ${amount(config.ticket)} ${unit}${unit === "test dollars" ? ", which are free here," : ""} and about 0.0001 test BNB for the network`],
  ]);
  $("data").textContent = app.data(config);
  show("facts", "raw");
  if (poor) {
    say(`This wallet holds ${Number(amount(facts.balance)).toFixed(4)} test BNB, and opening a launch takes about ${Number(amount(total)).toFixed(4)}. BNB Chain's ${out("https://www.bnbchain.org/en/testnet-faucet", "faucet")} gives test BNB away. Your entries stay here.`);
    await choose("Look again");
    return;
  }
  say("This is everything. The contract has been asked and would accept it. Your wallet shows the same amount before you agree.");
  for (;;) {
    if ((await choose("Open the launch", "Change something")) === 1) return;
    const pending: Pending = { account: app.account, launcher, name: config.name };
    store.set("pending", pending);
    say("Your wallet asks you now. After that it takes a few seconds until the launch stands on the chain…");
    try {
      await app.create(config, facts.fee, (hash) => { pending.hash = hash; store.set("pending", pending); say("Sent. Waiting until the launch stands on the chain…"); });
      return opened(launcher, config.name);
    } catch (e: any) {
      if (reason(e) === "refused") { store.set("pending", null); say(`${NO} The launch is still ready as you see it.`); continue; }
      if (pending.hash && !/failed on chain/.test(e?.message)) return waiting(app, pending); // sent, only the answer is missing
      store.set("pending", null);
      throw e;
    }
  }
}
function opened(launcher: Hex, name: string) {
  const all = (store.get<{ launcher: Hex; name: string }[]>("launches") ?? []).filter((x) => x.launcher !== launcher);
  store.set("launches", [{ launcher, name }, ...all].slice(0, 5));
  store.set("pending", null); store.set("form", null);
  return launcher;
}
/** After a reload in the middle. The address is known beforehand, so the chain can say whether the launch stands. */
async function waiting(app: App, p: Pending): Promise<Hex | undefined> {
  show();
  for (;;) {
    say(`Looking whether your launch "${safe(p.name)}" stands on the chain…`);
    for (let i = 0; i < (p.hash ? 20 : 4); i++) { if (await app.exists(p.launcher)) return opened(p.launcher, p.name); await nap(1500); }
    say(`Your launch "${safe(p.name)}" is not on the chain${p.hash ? ` yet. ${out(`https://testnet.bscscan.com/tx/${p.hash}`, "This is its transaction")}.` : ". If your wallet still asks, you can answer there."} Going back is safe: the same launch cannot be opened twice.`);
    if ((await choose("Look again", "Back to my entries")) === 1) { store.set("pending", null); return; }
  }
}

/** One launch: where it stands and the next step, until it is over. */
async function launch(app: App, launcher: Hex) {
  $("seats").after($("say"), $("buttons")); // the next step first, the details below
  if (location.hash.slice(1) !== launcher) history.replaceState(null, "", `#${launcher}`);
  let trouble = "", drawn = "", picked: Promise<number>;
  for (;;) {
    const s = await app.state(launcher), mine = s.creator.toLowerCase() === app.account.toLowerCase(), me = mine && !s.root ? await app.standing() : null;
    const n = next(s, mine, !!me?.entry);
    const labels = [...(n.label ? [n.label] : []), ...(n.over ? [] : ["Look again"]), "Open another launch"];
    const look = JSON.stringify([n.text, n.label, trouble, String(s.backers)]);
    if (look !== drawn) {
      drawn = look;
      status(launcher, s, mine);
      say(`${trouble ? `${trouble} ` : ""}${n.text}`);
      picked = choose(...labels);
    }
    const i = await Promise.race([picked!, nap(document.hidden ? 60_000 : 8_000).then(() => -1)]);
    if (i < 0) continue;
    drawn = "";
    if (labels[i] === "Open another launch") { history.replaceState(null, "", location.pathname); return location.reload(); }
    trouble = "";
    if (labels[i] === "Look again") { say("Asking the chain…"); continue; }
    try { await n.run!(app, launcher, s); }
    catch (e: any) { trouble = reason(e) === "refused" ? `<span class="no">Stopped.</span> ${NO}` : e.stranger ? `<span class="no">It did not work.</span> Your entry on the list was made with another secret, or came after the freeze. This page can only use the secret your wallet signs here.` : `<span class="no">It did not work.</span> ${safe(reason(e))}`; }
  }
}
type Next = { text: string; label?: string; over?: boolean; run?: (app: App, launcher: Hex, s: State) => Promise<unknown> };
function next(s: State, mine: boolean, listed: boolean): Next {
  const needed = s.peopleNeeded * 2n, theirs = "You are not the creator of this launch, so you can only look on.";
  if (s.launched) return s.mine ? { text: `It has started: ${s.peopleNeeded} different people paid, and the token exists. Your equal share waits for you.`, label: "Collect my share", run: (a, l) => { say("Your wallet asks you now…"); return a.claim(l); } }
    : { text: `It has started: ${s.peopleNeeded} different people paid, and the token exists. ${mine ? "Your share is in your wallet. Your half of the tax comes to this wallet as people trade." : ""}`, over: true };
  if (!s.root) {
    if (mine && !listed) return { text: `Your launch stands on the chain. ${WHY}`, label: "Get my place on the list", run: join };
    if (s.now < s.joinDeadline) return { text: `The launch stands on the chain. Send the others their link now, they have to join before the list is frozen. That is possible from ${day(s.joinDeadline)} on, and the button for it will be here. ${LINK}` };
    if (s.list < needed) return { text: `The list has ${s.list} people and needs ${needed} before it can be frozen. Send the others their link. As soon as enough have joined, the button is here.` };
    return { text: `The launch stands on the chain. First send the others their link, because only people who join before the freeze can pay. When they are in, freeze the list. It has ${s.list} people now, and the time until the deadline starts with the freeze.`, label: "Freeze the list", run: (a, l) => { say("Your wallet asks you now…"); return a.freeze(l); } };
  }
  if (s.now >= s.backDeadline) return s.mine ? { text: `The time is over, and ${s.backers} of ${s.peopleNeeded} people paid. Take your ticket back.`, label: "Take my ticket back", run: (a, l) => { say("Your wallet asks you now…"); return a.refund(l); } }
    : { text: `The time is over, and ${s.backers} of ${s.peopleNeeded} people paid. ${s.backers ? "Every ticket can be taken back, nothing of yours is in it any more." : "Nobody has to get anything back."}`, over: true };
  if (!s.creatorSeated) return mine ? { text: `The list is frozen with ${s.peopleOnList} people. Now pay the first ticket. Nobody can pay before you.`, label: "Pay the first ticket", run: (a, l, x) => a.first(l, x, say) } : { text: `The list is frozen. The creator has to pay the first ticket. ${theirs}` };
  return { text: `${s.backers} of ${s.peopleNeeded} people have paid, until ${day(s.backDeadline)}. ${mine ? "You have done your part. The last ticket starts the token by itself." : theirs} ${LINK}` };
}
const LINK = "Keep the address of this page, it brings you back here.";
function status(launcher: Hex, s: State, mine: boolean) {
  chairs(Number(s.peopleNeeded), Number(s.backers), mine ? "you" : "creator");
  table([
    ["Launch", `<strong><bdi>${safe(s.name)}</bdi></strong> (<bdi>${safe(s.symbol)}</bdi>), by ${mine ? "you" : scan(s.creator)}`],
    ["On Flap", `<strong>${out(flapPage(launcher), "Flap's own page of this launch")}</strong>`],
    ...(s.launched ? [] : [["For the others", `<a href="${seatPage(launcher)}" target="_blank">${seatPage(launcher)}</a><br>${BigInt(s.quoteToken) ? "They can bring two test wallets and sign offline for tickets up to 2,000 test dollars or use the wallet-free demo." : "They can join there, but not pay: that page has test dollars only."}`] as [string, string]]),
    ["Address", scan(launcher, `<code>${launcher}</code>`)],
    ["List", s.root ? `<span class="yes">Frozen</span> with ${s.peopleOnList} people` : `${s.list} people now, needs ${s.peopleNeeded * 2n}`],
    ["Tickets", `${s.backers} of ${s.peopleNeeded}, ${amount(s.ticket)} ${paidIn(s.quoteToken)} each`],
    ["Deadline", s.launched ? "Reached in time" : s.root ? day(s.backDeadline) : "Starts with the freeze"],
    ...(s.launched ? [["Token", scan(s.token, `<code>${s.token}</code>`)] as [string, string]] : []),
  ]);
  show("facts");
}

async function main() {
  chairs(5, 0, "you");
  const where = await fetch("place.json").then((r) => r.json()) as Place;
  const { provider, account } = await connect();
  await rightNetwork(provider);
  // A changed account or network is a new start. What was written stays.
  provider.on?.("accountsChanged", (a: Hex[]) => { if (a[0]?.toLowerCase() !== account.toLowerCase()) location.reload(); });
  provider.on?.("chainChanged", (c) => { if (Number(c) !== bscTestnet.id) location.reload(); });
  addEventListener("hashchange", () => location.reload());
  const app = creator(provider, account, where, new URL("snark", location.href).href);
  say("Asking the chain…");
  const asked = location.hash.slice(1) as Hex;
  if (asked) {
    if (/^0x[0-9a-fA-F]{40}$/.test(asked) && await app.ours(asked)) return launch(app, asked);
    say(`There is no launch of ours at the address in this link. Do not send anything there because of it.`);
    await choose("Open a launch of my own");
    history.replaceState(null, "", location.pathname);
  }
  const p = store.get<Pending>("pending");
  const at = (p?.account?.toLowerCase() === app.account.toLowerCase() && await waiting(app, p)) || await design(app);
  return launch(app, at as Hex);
}
main().catch(async (e) => {
  console.error(e);
  show();
  say(`It stopped: ${safe(reason(e))} Your entries are still here.`);
  await choose("Start again");
  location.reload();
});
