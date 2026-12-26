// bun test script/seat.test.ts. Run the actual page once per tab. No chain, browser or keys needed.
import { expect, test } from "bun:test";
import { getAddress } from "viem";

// Keep the control flow and storage code. Substitute the view, transport, identity and chain at the imports.
const built = await Bun.build({
  entrypoints: [new URL("../site/seat-page.ts", import.meta.url).pathname],
  target: "browser", format: "iife", write: false,
  plugins: [{ name: "test tabs", setup(build) {
    build.onResolve({ filter: /^(?:viem(?:\/accounts)?|@semaphore-protocol\/identity|\.\/(?:visit|ui|create|flap|net|live)\.ts)$/ },
      ({ path }) => ({ path, namespace: "tab" }));
    build.onLoad({ filter: /.*/, namespace: "tab" }, () => ({ loader: "js", contents: `
      export const { Identity, generatePrivateKey, privateKeyToAccount, getAddress, amount, creator, flap, flapPage,
        CHANGE, frozenList, GAS_PRICE, TAP, USD, usdAbi, ask, mixnet, $, chairs, choose, everybody, only, say, again, files,
        getPlace, leak, link, places, run, way } = tab;
    ` }));
  } }],
});
if (!built.success) throw built.logs[0];
const boot = new Function("tab", "location", "localStorage", "sessionStorage", "addEventListener", "navigator",
  await built.outputs[0]!.text());
const id = (n: number) => "0x" + n.toString(16).padStart(64, "0");
const address = (n: number) => getAddress("0x" + n.toString(16).padStart(40, "0"));
const A = address(0xface), B = address(0xcafe), USD = address(5), TAP = { address: address(6) };
const entry = { secret: "first", verified: address(2), txs: [id(1), id(2)], exit: "192.0.2.1" };
const tick = () => new Promise<void>((ok) => setTimeout(ok, 0));
const gate = () => Promise.withResolvers<void>();
const noop = () => {};

function browser(paid: Record<string, any> = {}, joined = true) {
  let raw = JSON.stringify({ me: joined ? entry : undefined, paid }), next = 30, busy = false;
  const localStorage = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
  // Exclusive Web Lock per origin. A pending tab must not be allowed to send later without a fresh click.
  const locks = { async request(name: string, opts: any, work: (lock: unknown) => Promise<any>) {
    if (!name || !opts.ifAvailable || opts.mode === "shared") throw Error("need an immediate exclusive lock");
    if (busy) return work(null);
    busy = true;
    try { return await work({ name }); } finally { busy = false; }
  } };
  const chain = new Map<string, string>();
  const writes: string[] = [], senders: string[] = [], avoid: (string | undefined)[] = [];
  const scenario = { member: true, launched: false, late: false, failBack: false, failClaim: false, stale: false,
    pending: 0, mined: 0, gas: 0n, dollars: 0n, approved: 0n };
  const read = () => JSON.parse(raw);
  function open(launch = A, opts: { wait?: ReturnType<typeof gate>; noLocks?: boolean; joining?: boolean } = {}) {
    let choice: { labels: string[]; done: (i: number) => void } | undefined;
    const viewed: string[] = [], attempts: string[] = [];
    let error = "", reloads = 0;
    const session = new Map<string, string>(opts.joining ? [["headcount-seat-join", "192.0.2.2"]] : []);
    const location = { hash: "#" + launch, href: "seat.html", reload: () => { reloads++; } };
    const storage = { getItem: (s: string) => session.get(s), setItem: (s: string, value: string) => session.set(s, value),
      removeItem: (s: string) => session.delete(s) };
    const addr = getAddress(launch.toLowerCase());
    const game = {
      list: async () => { attempts.push("list"); await opts.wait?.promise; return []; },
      nonces: new Map(), fees: new Map(), nap: () => new Promise(noop),
      pub: { getTransactionCount: async ({ blockTag }: any) => blockTag === "pending" ? scenario.pending : scenario.mined,
        getBalance: async ({ address }: any) => address === TAP.address ? 10000000n : scenario.gas },
      read: async (_: any, abi: any, name: string) => {
        if (!abi.some((a: any) => a.name === name)) throw Error("missing "+name);
        return name === "allowance" ? scenario.approved : scenario.dollars;
      },
      change: async ([who]: [string]) => { writes.push("fund"); senders.push(who); },
      dollars: async () => { writes.push("approve"); },
      back: async (_: any, me: any, wallet: any) => {
        writes.push("back");
        if (scenario.failBack) throw Error("interrupted");
        if (chain.has(addr)) throw Error("AlreadyBacked");
        chain.set(addr, wallet.address);
        return { hash: id(90) };
      },
      send: async (from: any, at: string, _: any, name: string) => {
        writes.push(name);
        if (at === USD) return { transactionHash: id(89) };
        if (scenario.failClaim || chain.get(at) !== from.address) throw Error("unpaid");
        chain.delete(at);
        return { transactionHash: id(91) };
      },
      wallet: () => ({ address: address(++next) }),
      join: async () => { writes.push("join"); await opts.wait?.promise; return { asked: id(71), admitted: id(72) }; },
    };
    const tab = {
      Identity: class { static import(secret: string) { return { commitment: secret }; } export() { return "new"; } },
      generatePrivateKey: () => id(++next), privateKeyToAccount: (key: string) => ({ address: address(Number(BigInt(key))) }),
      getAddress, amount: String, creator: (_: any, who: string) => ({ ours: async () => true,
        state: async () => ({ name: "Example", symbol: "E", mine: !scenario.stale && chain.get(addr) === who ? 1n : 0n,
          root: 1n, backDeadline: 100n, now: scenario.late ? 100n : 1n, peopleNeeded: 3n, backers: chain.has(addr) ? 2n : 1n,
          quoteToken: USD, ticket: 550n, creatorSeated: true, launched: scenario.launched, token: address(42) }) }),
      flap: () => game, flapPage: noop, CHANGE: { lastTicket: 7000000n, ticketAndClaim: 1000000n },
      GAS_PRICE: 1n, usdAbi: [{ name: "mint" }, { name: "approve" }, { name: "balanceOf" }],
      frozenList: () => ({ indexOf: () => scenario.member ? 1 : -1 }), TAP, USD, ask: noop, mixnet: noop,
      $: () => ({ replaceChildren: () => { choice = undefined; } }), chairs: noop,
      choose: (...labels: string[]) => new Promise<number>((done) => { choice = { labels, done }; }),
      everybody: (s: string) => viewed.push(s), only: noop, say: (s: string) => viewed.push(s), again: false, files: "",
      getPlace: async () => ({}), leak: noop, link: (_: any, a: string) => a, places: noop,
      way: async (_: any, except?: string) => { avoid.push(except); return "192.0.2.3"; },
      run: (f: any) => f().catch((e: Error) => { error = e.message; }),
    };
    try { boot(tab, location, localStorage, storage, noop, { locks: opts.noLocks ? undefined : locks }); }
    catch (e: any) { error = "uncaught " + e.message; }
    const click = async (label: string) => {
      await tick();
      if (!choice?.labels.includes(label)) throw Error("Expected "+label+", got "+choice?.labels+" / "+error);
      choice.done(choice.labels.indexOf(label)); choice = undefined;
      await tick();
    };
    return { viewed, attempts, location, click, look: () => click("Look at this launch"), pay: () => click("Pay one ticket"),
      error: () => error, reloads: () => reloads, buttons: () => choice?.labels ?? [] };
  }
  return { open, read, writes, senders, chain, scenario, localStorage, avoid, busy: () => busy };
}

test("two tabs press pay before either list read completes, one paying key survives", async () => {
  const b = browser(), one = gate(), two = gate();
  const a = b.open(A, { wait: one }), c = b.open(A.toLowerCase(), { wait: two });
  await Promise.all([a.look(), c.look()]);
  await a.pay(); await c.pay();
  expect(a.attempts).toEqual(["list"]);
  one.resolve(); await tick();
  const saved = b.read().paid[A];
  expect(saved.hash).toBe(id(90));
  two.resolve(); await tick();
  expect(b.read().paid[A]).toEqual(saved);
  expect(b.writes).toEqual(["fund", "approve", "back"]);
  expect(b.busy()).toBe(false);
  const reopened = b.open(A.toLowerCase()); await reopened.look();
  expect(reopened.viewed.join(" ")).toContain("Your ticket is paid");
});

test("sequential second click with a differently cased link only reloads", async () => {
  const b = browser(), a = b.open(), c = b.open(A.toLowerCase());
  await a.look(); await c.look(); await a.pay(); await c.pay();
  expect(c.reloads()).toBe(1); expect(b.writes).toEqual(["fund", "approve", "back"]);
});

test("a stale tab for another launch cannot erase a newly saved payment receipt", async () => {
  const b = browser({ [A]: { key: id(3) } }), a = b.open(), c = b.open(B);
  await a.look(); await c.look(); await a.pay(); await c.pay();
  expect(b.read().paid[A].hash).toBe(id(90));
  expect(Object.keys(b.read().paid).sort()).toEqual([A, B].sort());
});

test("a late member's navigation ends the payment before any funds move", async () => {
  const b = browser(), a = b.open(); b.scenario.member = false;
  await a.look(); await a.pay();
  expect(b.busy()).toBe(false);
  await a.click("Take a seat in a launch played with you");
  expect(a.location.href).toBe("flap.html");
  expect(b.writes).toEqual([]); expect(b.read().paid).toEqual({});
});

test("a failed payment keeps the same key on retry, even after an error", async () => {
  const b = browser(), a = b.open(); b.scenario.failBack = true;
  await a.look(); await a.pay();
  expect(a.error()).toContain("interrupted"); expect(b.busy()).toBe(false);
  const saved = b.read().paid[A].key;
  b.scenario.failBack = false;
  const c = b.open(); await c.look(); await c.pay();
  expect(b.read().paid[A].key).toBe(saved);
  expect(b.senders[1]).toBe(b.senders[0]);
});

test("pending transactions block another payment from the same key", async () => {
  const b = browser({ [A]: { key: id(3) } }), a = b.open();
  Object.assign(b.scenario, { pending: 3, mined: 2 });
  await a.look(); await a.pay();
  expect(b.writes).toEqual([]); expect(a.error()).toMatch(/pending|wait/i);
});

test("repair only a missing approval on reload, two sent transactions prove nothing", async () => {
  const b = browser({ [A]: { key: id(3) } }), a = b.open();
  Object.assign(b.scenario, { pending: 2, mined: 2, dollars: 550n, approved: 0n, gas: 6890000n });
  await a.look(); await a.pay();
  expect(b.writes).toEqual(["approve", "back"]);
});

test("a balance above half the gas grant can still be short for the last ticket", async () => {
  const b = browser({ [A]: { key: id(3) } }), a = b.open();
  Object.assign(b.scenario, { pending: 2, mined: 2, dollars: 550n, approved: 550n, gas: 4000000n });
  await a.look(); await a.pay(); expect(b.writes).toEqual(["fund", "back"]);
});

test("no transfer when the browser refuses to save the key", async () => {
  const b = browser(), a = b.open();
  b.localStorage.setItem = () => { throw Error("disk full"); };
  await a.look(); await a.pay();
  expect(a.error()).toMatch(/save/i); expect(b.writes).toEqual([]); expect(b.busy()).toBe(false);
});

for (const launched of [false, true]) {
  const action = launched ? "Collect my share" : "Take my ticket back";
  const received = launched ? "Your share is in your paying wallet" : "Your ticket is back in your paying wallet";
  test(action + " requires a receipt before reporting success", async () => {
    const b = browser({ [A]: { key: id(3) } }); b.scenario.launched = launched; b.scenario.late = !launched;
    const unpaid = b.open(); await unpaid.look();
    expect(unpaid.viewed.join(" ")).not.toContain(received);
    b.chain.set(A, address(3));
    const a = b.open(); await a.look(); b.scenario.failClaim = true; await a.click(action);
    expect(a.error()).toContain("unpaid"); expect(b.busy()).toBe(false);
    const c = b.open(); await c.look(); b.scenario.failClaim = false; await c.click(action);
    expect(c.viewed.join(" ")).toContain(received);
    const d = b.open(); await d.look(); expect(d.viewed.join(" ")).toContain(received);
  });
}

test("a confirmed ticket and a lagging node do not offer a second purchase", async () => {
  const b = browser({ [A]: { key: id(3), hash: id(90) } }); b.scenario.stale = true;
  const a = b.open(); await a.look();
  expect(a.buttons()).not.toContain("Pay one ticket"); expect(b.writes).toEqual([]);
});

test("no Web Locks means no payment and no storage overwrite", async () => {
  const b = browser(), a = b.open(A, { noLocks: true });
  await a.look(); await a.pay();
  expect(a.error()).toMatch(/lock|browser/i); expect(b.writes).toEqual([]); expect(b.read().paid).toEqual({});
});

test("damaged local data is kept, with a safe message and no uncaught secret", async () => {
  const b = browser(); b.localStorage.setItem("headcount-seat", 'bad-secret');
  const a = b.open(); await tick();
  expect(a.error()).toMatch(/stor|saved/i); expect(a.error()).not.toMatch(/uncaught|secret/);
  expect(b.localStorage.getItem()).toBe("bad-secret"); expect(b.writes).toEqual([]);
});

test("two join tabs use the same lock, only one joins, no lock while waiting for a click", async () => {
  const b = browser({}, false), wait = gate();
  b.open(A, { joining: true, wait }); await tick();
  b.open(A, { joining: true }); await tick();
  wait.resolve(); await tick();
  expect(b.writes).toEqual(["join"]); expect(b.busy()).toBe(false);
  expect(b.read().me.secret).toBe("new"); expect(b.avoid[0]).toBe("192.0.2.2");
});
