// The guard, the no-fallback rule and the choice of the way out, without network: bun test nym/net.test.ts
import { expect, mock, test } from "bun:test";
let up = true, exit = "192.0.2.1", reply = (_: any): any => ({ result: "0x61" }); const sent: string[] = [];
mock.module("@nymproject/mix-fetch", () => ({
  setupMixTunnel: async () => { if (!up) throw Error("no gateway"); },
  disconnectMixTunnel: async () => {},
  mixFetch: async (url: string, init?: RequestInit) => {
    if (url.includes("ipify")) { if (exit === "silent") throw Error("operation timed out"); return new Response(JSON.stringify({ ip: exit })); }
    sent.push(url); return new Response(JSON.stringify(reply(JSON.parse(String(init!.body)))));
  },
}));
const net = await import("../site/net.ts");
const wentOut: string[] = [];
const scope = { fetch: async (u: any) => { wentOut.push(String(u instanceof Request ? u.url : u)); return new Response("{}"); }, RTCPeerConnection: class {} } as any;
net.installGuard(scope);

test("a direct request to the node is refused in every form, others pass", async () => {
  for (const u of [net.RPC, `${net.RPC}/x?y=1`, new URL(net.RPC), new Request(net.RPC), net.RPC.toUpperCase().replace("HTTPS", "https")]) await expect(scope.fetch(u)).rejects.toThrow("Refused");
  expect(net.refused.length).toBe(5);
  await scope.fetch("https://validator.nymtech.net/api");
  expect(wentOut).toEqual(["https://validator.nymtech.net/api"]);
});
test("the address service is refused directly too, and WebRTC cannot be started or put back", async () => {
  net.refused.length = 0;
  await expect(scope.fetch("https://api.ipify.org?format=json")).rejects.toThrow("Refused");
  expect(() => new scope.RTCPeerConnection()).toThrow("switched off");
  expect(() => { "use strict"; scope.RTCPeerConnection = class {}; }).toThrow();
  expect(() => new scope.RTCPeerConnection()).toThrow("switched off");
  expect(net.refused).toEqual(["api.ipify.org", "WebRTC", "WebRTC"]);
});
test("no tunnel, no request, and a later try can succeed", async () => {
  up = false;
  await expect(net.ask("eth_chainId")).rejects.toThrow("no gateway");
  expect(sent).toEqual([]);
  up = true;
  expect(await net.ask("eth_chainId")).toBe("0x61");
  expect(sent).toEqual([net.RPC]);
  expect(net.calls.map((c) => c.ok)).toEqual([false, true]);
  expect(wentOut.length).toBe(1);
});
test("calls of the same moment share one trip, and each gets its own answer or error", async () => {
  sent.length = 0;
  reply = (body) => body.map((c: any) => c.method === "bad" ? { id: c.id, error: { message: "nonce too low", code: -32000 } } : { id: c.id, result: c.method }).reverse();
  const got = await Promise.allSettled([net.ask("a"), net.ask("bad"), net.ask("b")]);
  expect(sent).toEqual([net.RPC]);
  expect(got.map((x: any) => x.value ?? x.reason.message)).toEqual(["a", "nonce too low", "b"]);
});
test("a lost trip is made again over the mixnet, and a transaction that had arrived counts as sent", async () => {
  sent.length = 0;
  let n = 0;
  reply = (body) => { if (!n++) throw Error("operation timed out"); return { id: body.id, error: { message: "already known" } }; };
  expect(await net.ask("eth_sendRawTransaction", ["0x01"])).toBe("0x5fe7f977e71dba2ea1a68e21057beebb9be2ac30c6410aa38d4f3fbe41dcffd2");
  expect(sent).toEqual([net.RPC, net.RPC]);
  n = 1;
  await expect(net.ask("eth_sendRawTransaction", ["0x01"])).rejects.toThrow("already known");
  reply = () => { throw Error("gone"); };
  await expect(net.ask("eth_chainId")).rejects.toThrow("gone");
  expect(wentOut.length).toBe(1);
});
/** A page load of its own, with what the tab remembers. */
let page = 0;
async function load(stored: Record<string, string>) {
  const did = { reloads: 0, policies: [] as string[] };
  Object.assign(globalThis, {
    sessionStorage: { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => { stored[k] = v; }, removeItem: (k: string) => { delete stored[k]; } },
    location: { reload: () => { did.reloads++; } },
    document: { createElement: () => ({}), head: { append: (m: any) => { did.policies.push(`${m.httpEquiv}: ${m.content}`); } } },
  });
  return { did, net: await import(`../site/net.ts?page=${++page}`) as typeof net };
}
const soon = <T>(p: Promise<T>) => Promise.race([p, new Promise<string>((r) => setTimeout(r, 200, "waits"))]);
test("the stricter policy comes with the tunnel, and allows nothing but the page's own server", async () => {
  reply = () => ({ result: "0x61" });
  const p = await load({});
  expect(p.did.policies).toEqual([]);
  expect(await p.net.openWay()).toBe("192.0.2.1");
  expect(p.did.policies).toEqual(["Content-Security-Policy: connect-src 'self'; worker-src blob:; form-action 'none'"]);
});
test("the exit of the first half is not used again: two reloads, then the page stops", async () => {
  const tab = {};
  for (const n of [1, 2]) {
    const p = await load(tab);
    expect(p.net.again).toBe(n - 1);
    expect(await soon(p.net.openWay("192.0.2.1"))).toBe("waits");
    expect(p.did.reloads).toBe(1);
  }
  const last = await load(tab);
  expect(last.net.another()).toContain("same address as when you joined. Trying another one, 3 of 3");
  await expect(last.net.openWay("192.0.2.1")).rejects.toMatchObject({ same: "192.0.2.1" });
  expect(last.did.reloads).toBe(0);
});
test("another exit is taken, and the count starts again", async () => {
  const tab: Record<string, string> = { "headcount-tries": '{"n":2,"why":"same"}' };
  exit = "192.0.2.2";
  expect(await (await load(tab)).net.openWay("192.0.2.1")).toBe("192.0.2.2");
  expect(tab).toEqual({});
});
test("an exit whose address cannot be learned is given up like a silent one, not trusted", async () => {
  const tab: Record<string, string> = {};
  for (const bad of ["silent", "<b>1.2.3.4</b>", ""]) {
    exit = bad;
    const p = await load(tab);
    if (p.net.again < 2) { expect(await soon(p.net.openWay("192.0.2.1"))).toBe("waits"); expect(p.did.reloads).toBe(1); }
    else await expect(p.net.openWay("192.0.2.1")).rejects.toMatchObject({ tunnel: true });
  }
  expect(tab["headcount-tries"]).toBe('{"n":2,"why":"silent"}');
});
test("a tunnel that fails to start is tried again, three times in all", async () => {
  const tab: Record<string, string> = {};
  up = false;
  try {
    for (const n of [0, 1]) {
      const p = await load(tab);
      expect(p.net.again).toBe(n);
      expect(await soon(p.net.openWay())).toBe("waits");
      expect(p.did.reloads).toBe(1);
    }
    const last = await load(tab);
    await expect(last.net.openWay()).rejects.toMatchObject({ tunnel: true });
    expect(last.did.reloads).toBe(0);
  } finally { up = true; }
});
test("of the visitor's own address only the first half is shown", () => {
  expect(net.cut("203.0.113.77")).toBe("203.0.…");
  expect(net.cut("2001:db8:1:2::5")).toBe("2001:db8:…");
});

test("a full test pool retries identical buyer bytes through Nym, bounded and only on a send", async () => {
  sent.length = 0;
  const seen: any[] = [];
  reply = (b) => {
    seen.push(b.params);
    return seen.length === 2 ? { id: b.id, result: "ok" } : { id: b.id, error: { message: "txpool is full" } };
  };
  const request = { method: "eth_sendRawTransaction", params: ["0x0123"] };
  expect(await net.buyerRequest(request, 0)).toBe("ok");
  expect(seen).toEqual([request.params, request.params]);
  await expect(net.buyerRequest(request, 0)).rejects.toThrow("txpool is full");
  expect(sent.length).toBe(6);
  await expect(net.buyerRequest({ method: "eth_chainId" }, 0)).rejects.toThrow("txpool is full");
  expect(sent).toEqual(Array(7).fill(net.RPC));
});
