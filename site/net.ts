// Every request of the live page to BNB Chain goes through Nym's mixnet or does not go at all.
// One tunnel per page load. Joining the list and backing a launch are separate pages, so they never share a tunnel.
import { custom, keccak256, type Hex, type Transport } from "viem";

export const RPC = "https://bsc-testnet-rpc.publicnode.com";
const NODE = new URL(RPC).hostname, ECHO = "api.ipify.org";
/** Answers any browser with the address it sees. Only the comparison in routing.html asks it, without protection. */
export const STUN = "stun.cloudflare.com";
/** What the pages contact, and how. The routing report prints this table with what was really counted. */
export const FLOWS = {
  rpc: { host: NODE, way: "mixnet", why: "Balances, contract reads and transactions" },
  echo: { host: ECHO, way: "mixnet", why: "Asked once per tunnel which address it sees, so that the way out for joining can be compared with the one for buying. Learns the exit, not who asks" },
  nymApi: { host: "validator.nymtech.net", way: "clearnet", why: "Nym's list of nodes, read before a tunnel can exist. Learns that somebody uses Nym, not what for" },
  gateway: { host: "a Nym entry gateway", way: "clearnet", why: "First hop of the mixnet itself, encrypted. Learns the address, not the destination" },
} as const;
/** Only when a visitor presses the button in routing.html, from an empty frame without our protection. */
export const COMPARED = {
  rpc: { host: NODE, way: "clearnet", why: "Six harmless requests, to show that they do get out without the protection. The node sends two of them on to bsc.publicnode.com. Learns the visitor's address, and that somebody ran the test" },
  echo: { host: ECHO, way: "clearnet", why: "Which address a server sees without the mixnet" },
  stun: { host: STUN, way: "clearnet", why: "One WebRTC question, to show that it gets out without the protection" },
} as const;
const ROUTED = new Set<string>([NODE, ECHO]);

export type Call = { what: string; ms: number; ok: boolean };
export const calls: Call[] = [];
export const refused: string[] = [];

/** A direct request to a routed host is a bug. It is refused and counted, never sent. WebRTC is off from the start: in our
 *  test it got out past every browser policy we set. Returns the ways past the guard, for the test of the browser's own policy. */
export function installGuard(scope: typeof globalThis = globalThis) {
  const direct = scope.fetch;
  const check = (url: string) => {
    const host = new URL(url, "https://page.invalid").hostname;
    if (!ROUTED.has(host)) return;
    refused.push(host);
    throw Error(`Refused a direct request to ${host}: it would show your address`);
  };
  scope.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    check(input instanceof Request ? input.url : String(input));
    return direct.call(scope, input, init);
  }) as typeof fetch;
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"]) if (name in scope)
    Object.defineProperty(scope, name, { writable: false, configurable: false, value: function () { refused.push("WebRTC"); throw Error("WebRTC is switched off on this page: it would show your address"); } });
  const open = globalThis.XMLHttpRequest?.prototype.open;
  if (open) {
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) {
      check(String(url));
      return (open as any).call(this, method, url, ...rest);
    } as any;
  }
  return { fetch: direct, open };
}
/** Added to the page's own policy as soon as the tunnel stands. Both policies count, so this can only take ways out away: no
 *  request and no WebSocket to anybody but the page's own server. The tunnel lives in a worker, which keeps the policy it
 *  started with. Tried in Chrome 159, Firefox 162 and WebKit 27.2 on Dec 24. */
export const STRICT = "connect-src 'self'; worker-src blob:; form-action 'none'";
export function closeDirect(page = globalThis.document) {
  if (!page) return; // Node has no browser policy
  const m = page.createElement("meta");
  m.httpEquiv = "Content-Security-Policy";
  m.content = STRICT;
  page.head.append(m);
}

type Mix = { fetch: typeof fetch; close: () => Promise<void> };
let tunnel: Promise<Mix> | undefined;
/** Brings the tunnel up once. A failed start may be tried again, a running one is shared. It took 4 to 11 seconds in our
 *  tests. Some networks swallow it without an answer, so after 45 seconds it counts as failed. */
export const openTunnel = (limit = 45_000) => (tunnel ??= (async () => {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(Error(`The mixnet did not open in ${limit / 1000} s`)), limit); });
  const open = async () => {
    const { setupMixTunnel, mixFetch, disconnectMixTunnel } = await import("@nymproject/mix-fetch");
    await setupMixTunnel({ clientId: `headcount-${crypto.randomUUID()}` });
    closeDirect();
    return { fetch: mixFetch as unknown as typeof fetch, close: async () => { await disconnectMixTunnel(); } };
  };
  return Promise.race([open(), late]).finally(() => clearTimeout(timer));
})().catch((e) => { tunnel = undefined; throw Object.assign(e instanceof Error ? e : Error(String(e)), { tunnel: true }); }));

type Waiting = { method: string; params: unknown[]; done: (v: any) => void; fail: (e: Error) => void };
let id = 0, waiting: Waiting[] = [];
/** One JSON-RPC call over the mixnet. Calls made in the same moment travel in one request, because every trip takes
 *  seconds. No fallback: when the tunnel fails, the call fails. A trip that gets lost is made again, through the mixnet. */
export const ask = (method: string, params: unknown[] = []) => new Promise<any>((done, fail) => {
  if (waiting.push({ method, params, done, fail }) === 1) setTimeout(() => { const now = waiting; waiting = []; void trip(now); }, 10);
});
async function trip(batch: Waiting[], again = 0, limit = 30_000) {
  const started = performance.now(), first = id + 1;
  id += batch.length;
  const log = (ok: boolean) => calls.push({ what: batch.map((c) => c.method).join(" + "), ms: Math.round(performance.now() - started), ok });
  try {
    const mix = await openTunnel();
    const body = batch.map(({ method, params }, i) => ({ jsonrpc: "2.0", id: first + i, method, params }));
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(Error(`No answer from BNB Chain in ${limit / 1000} s`)), limit); });
    const answer = await Promise.race([mix.fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body.length > 1 ? body : body[0]) }).then((r) => r.json()), late]).finally(() => clearTimeout(timer));
    log(true);
    const all = [answer].flat() as { id: number; result?: unknown; error?: { message: string; code?: number; data?: unknown } }[];
    batch.forEach((c, i) => {
      const j = batch.length > 1 ? all.find((x) => x.id === first + i) : all[0];
      if (j && !j.error) c.done(j.result);
      // A signed transaction may be sent twice, it counts once. The lost trip had brought it there.
      else if (again && c.method === "eth_sendRawTransaction" && /already known|nonce too low/i.test(j?.error?.message ?? "")) c.done(keccak256(c.params[0] as Hex));
      else c.fail(Object.assign(Error(j?.error?.message ?? all[0]?.error?.message ?? `No answer to ${c.method}`), { code: j?.error?.code, data: j?.error?.data }));
    });
  } catch (e: any) {
    log(false);
    if (again < 3 && tunnel) return trip(batch, again + 1); // without a tunnel the visitor decides
    for (const c of batch) c.fail(e);
  }
}
/** One question, one try: does the exit of this tunnel answer at all? The first answer took 8 to 20 seconds on Dec 24. */
export const probe = (limit = 30_000) => new Promise<string>((done, fail) => { void trip([{ method: "eth_chainId", params: [], done, fail }], 3, limit); });
/** The address an outside server sees when it is asked with this fetch. */
export async function seen(way: typeof fetch) {
  const { ip } = (await (await way(`https://${ECHO}?format=json`)).json()) as { ip: string };
  if (!/^[\da-f.:]{7,45}$/i.test(ip)) throw Error(`${ECHO} did not answer with an address`);
  return ip;
}
/** The address of this tunnel's way out. */
export async function exitAddress(limit = 45_000) {
  const mix = await openTunnel();
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(Error(`${ECHO} did not answer in ${limit / 1000} s`)), limit); });
  return Promise.race([seen(mix.fetch).catch(() => seen(mix.fetch)), late]).finally(() => clearTimeout(timer));
}
/** Of the visitor's own address only the first half is shown, so that a screenshot does not publish it. */
export const cut = (ip: string) => ip.includes(":") ? `${ip.split(":").slice(0, 2).join(":")}:…` : ip.replace(/\.\d+\.\d+$/, ".…");

const TRIES = "headcount-tries";
export const MOST = 3;
type Why = "silent" | "same";
const tried = JSON.parse(globalThis.sessionStorage?.getItem(TRIES) ?? "null") as { n: number; why: Why } | null;
/** Ways out this visitor has given up in a row, 0 on a fresh page. */
export const again = tried?.n ?? 0;
export const forget = () => sessionStorage.removeItem(TRIES);
/** For pages: a tunnel whose exit answers, and not the one to AVOID. Returns the address of the exit. The library picks an
 *  exit by chance, some never answer, and it can start only one tunnel per page load. So a silent exit or the wrong one costs
 *  a reload, and the page goes on by itself where it was. */
export async function openWay(avoid?: string | string[]) {
  await openTunnel();
  let why: Why = "silent", stop: Error;
  try {
    const [exit] = await Promise.all([exitAddress(), probe()]);
    if (Array.isArray(avoid) ? !avoid.includes(exit) : exit !== avoid) { forget(); return exit; }
    why = "same";
    stop = Object.assign(Error(`The mixnet led out at ${exit} again`), { same: exit });
  } catch (e) { stop = Object.assign(e as Error, { tunnel: true }); }
  if (again + 1 >= MOST) throw stop;
  sessionStorage.setItem(TRIES, JSON.stringify({ n: again + 1, why }));
  location.reload();
  return new Promise<never>(() => {});
}
export const another = () => `${tried?.why === "same" ? "The mixnet led out at the same address as when you joined." : "That way out of the mixnet did not answer."} Trying another one, ${again + 1} of ${MOST}…`;
/** For viem. The retries are above, not here. */
export const mixnet = (): Transport => custom({ request: ({ method, params }: { method: string; params?: unknown[] }) => ask(method, params) }, { retryCount: 0 });

/** A full testnet transaction pool can clear within a few blocks. For the own-wallet page and the Node routing report,
 * repeat the very same signed bytes through the current tunnel up to three times. No new nonce or fee. */
export async function buyerRequest({ method, params }: { method: string; params?: unknown[] }, delay = 2000) {
  for (let i = 0; ; i++) {
    try { return await ask(method, params); }
    catch (e: any) {
      if (method !== "eth_sendRawTransaction" || !/txpool is full/i.test(e.message) || i === 3) throw e;
      await new Promise((done) => setTimeout(done, delay * (1 + i)));
    }
  }
}
export const buyerMixnet = (): Transport => custom({ request: (r: { method: string; params?: unknown[] }) => buyerRequest(r) }, { retryCount: 0 });
