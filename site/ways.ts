// Seven ways a page can reach a server past the mixnet, each tried for real. The protected page and the empty frame without
// protection run the same code, so the frame shows that the attempts work at all.
import { RPC, STUN } from "./net.ts";
export type Tried = { way: string; state: "stopped" | "out" | "unclear"; how: string };
export const NAMES = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Beacon", "Image", "WebRTC"] as const;
type Raw = { fetch: typeof fetch; open?: typeof XMLHttpRequest.prototype.open };
const QUESTION = '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}', LIMIT = 8000;
const nap = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const isChain = (text: string) => { if (JSON.parse(text).result !== "0x61") throw Error("no chain"); return "the node answered"; };

/** RAW holds fetch and XMLHttpRequest as the browser gave them, past our guard. FROM marks the requests, for a network log. */
export async function tryWays(raw: Raw, from: "page" | "frame"): Promise<Tried[]> {
  const refusedByBrowser: string[] = [], mark = (way: string) => `way=${way}&from=${from}`;
  const note = (e: SecurityPolicyViolationEvent) => { refusedByBrowser.push(e.blockedURI); };
  document.addEventListener("securitypolicyviolation", note);
  /** Each returns what came back, or nothing when only the browser's own record can tell. */
  const tries: Record<(typeof NAMES)[number], (url: string) => Promise<string | void>> = {
    fetch: async (url) => isChain(await (await raw.fetch.call(window, url, { method: "POST", body: QUESTION })).text()),
    XMLHttpRequest: (url) => new Promise((done, fail) => {
      const x = new XMLHttpRequest();
      x.onload = () => { try { done(isChain(x.responseText)); } catch (e) { fail(e); } };
      x.onerror = fail;
      (raw.open ?? x.open).call(x, "POST", url, true);
      x.send(QUESTION);
    }),
    WebSocket: (url) => new Promise((done, fail) => {
      const s = new WebSocket(url.replace("https:", "wss:"));
      s.onopen = () => s.send(QUESTION);
      s.onmessage = (m) => { try { done(isChain(m.data)); } catch (e) { fail(e); } s.close(); };
      s.onerror = fail;
    }),
    EventSource: (url) => new Promise((done) => { const s = new EventSource(url); s.onopen = s.onerror = () => { s.close(); done(); }; }),
    Beacon: async (url) => { navigator.sendBeacon(url, QUESTION); await nap(3000); },
    Image: (url) => new Promise((done) => { const i = new Image(); i.onload = i.onerror = () => done(); i.src = url; }),
    WebRTC: () => new Promise((done, fail) => {
      const p = new RTCPeerConnection({ iceServers: [{ urls: `stun:${STUN}:3478` }] });
      // "srflx" is this device's address as the server saw it. The page does not show or keep it.
      p.onicecandidate = (e) => { if (e.candidate?.type === "srflx") { p.close(); done("a server answered with your address"); } };
      p.createDataChannel("x");
      p.createOffer().then((o) => p.setLocalDescription(o)).catch(fail);
    }),
  };
  const results = await Promise.all(NAMES.map(async (way): Promise<Tried> => {
    const own = mark(way), said = await Promise.race([Promise.resolve().then(() => tries[way](`${RPC}/?${own}`)).catch((e) => e instanceof Error ? e : Error("failed")), nap(LIMIT)]);
    await nap(500); // the browser reports a refusal, and a request that left, a moment later
    if (typeof said === "string") return { way, state: "out", how: said };
    if (refusedByBrowser.some((u) => u.includes(own))) return { way, state: "stopped", how: "refused by the browser" };
    if (said instanceof Error && /switched off/.test(said.message)) return { way, state: "stopped", how: "switched off by our code" };
    if (performance.getEntriesByType("resource").some((e) => e.name.includes(own))) return { way, state: "out", how: "the request left" };
    return { way, state: "unclear", how: "no answer" };
  }));
  document.removeEventListener("securitypolicyviolation", note);
  return results;
}
