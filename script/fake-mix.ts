// Stands in for Nym's library in script/page-check.sh, so that the page's real network code runs without the mixnet.
// Like the real one it lives in a worker, which has to survive the page's stricter policy. NODE is filled in by the script.
// The visitor's test decides the exits: localStorage "fake-exits" is a list, one for each tunnel. "silent" never answers.
const NODE = "RPC_OF_THE_COPY";
const code = `onmessage = async ({ data: { id, url, body } }) => {
  try { postMessage({ id, text: await (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body })).text() }); }
  catch (e) { postMessage({ id, error: String(e) }); }
};
postMessage("loaded");`;
const waiting = new Map<number, [(v: Response) => void, (e: Error) => void]>();
let worker: Worker, exit = "", id = 0;
export async function setupMixTunnel() {
  const list = (localStorage.getItem("fake-exits") ?? "").split(",").filter(Boolean);
  exit = list.shift() ?? `198.51.100.${1 + Math.floor(Math.random() * 250)}`;
  localStorage.setItem("fake-exits", list.join());
  worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
  await new Promise((done) => { worker.onmessage = done; }); // the library waits for its worker too, before the stricter policy comes
  worker.onmessage = ({ data }) => { const [done, fail] = waiting.get(data.id)!; waiting.delete(data.id); data.error ? fail(Error(data.error)) : done(new Response(data.text)); };
}
export const disconnectMixTunnel = async () => worker.terminate();
export const mixFetch = (url: string, init?: RequestInit) => new Promise<Response>((done, fail) => {
  if (exit === "silent") return;
  if (String(url).includes("ipify")) return done(new Response(JSON.stringify({ ip: exit })));
  waiting.set(++id, [done, fail]);
  worker.postMessage({ id, url: NODE, body: init!.body });
});
