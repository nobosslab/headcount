// Bundled inline in test-signer.html. Only a local file in its own window can use a key.
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { plan, signOrder, type Order } from "./orders.ts";
const el = (id: string) => document.getElementById(id)!, area = (id: string) => el(id) as HTMLTextAreaElement;
const key = el("key") as HTMLInputElement;
let wallet: PrivateKeyAccount | undefined, ready: Order | undefined;
function clear() {
  el("error").textContent = el("preview").textContent = area("reply").value = "";
  el("sign").hidden = el("done").hidden = true;
  ready = undefined;
}
function review() {
  clear();
  const raw = area("request").value.trim();
  if (!raw) return;
  if (!wallet) { el("error").textContent = "Choose a disposable test key first."; return; }
  try {
    if (raw.length > 3000) throw Error();
    const order = JSON.parse(raw), request = plan(order);
    if (request.who !== wallet.address) { el("error").textContent = "This request is for another address. Check which key you loaded."; return; }
    el("preview").textContent = request.text;
    el("sign").hidden = false;
    ready = order;
  } catch { el("error").textContent = "Invalid request. Only Headcount test actions are accepted."; }
}
function select(raw: string) {
  wallet = undefined;
  el("account").textContent = "";
  clear();
  try {
    if (!/^0x[0-9a-f]{64}$/i.test(raw)) throw Error();
    wallet = privateKeyToAccount(raw as `0x${string}`);
    el("account").textContent = "Public address\n" + wallet.address;
    review();
  } catch { el("error").textContent = "Could not read that test key."; }
}
if (location.protocol === "file:" && window.top === window.self && !window.opener) {
  clear();
  el("panel").hidden = false;
  key.onchange = async () => {
    const file = key.files?.[0];
    const raw = file && file.size <= 100 ? await file.text().catch(() => "") : "";
    if (file === key.files?.[0]) select(raw.trim());
  };
  el("new").onclick = () => {
    const raw = generatePrivateKey();
    key.value = "";
    select(raw);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([raw + "\n"], { type: "text/plain" }));
    a.download = "test-only-" + wallet!.address + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  area("request").oninput = review;
  el("sign").onclick = async () => {
    const order = ready;
    if (!wallet || !order) return;
    el("sign").hidden = true;
    try {
      const signed = await signOrder(order, wallet);
      if (ready !== order) return;
      area("reply").value = JSON.stringify(signed);
      el("done").hidden = false;
      area("reply").select();
    } catch { el("error").textContent = "Signing failed. Check this request."; }
  };
  el("copy").onclick = () => area("reply").select();
}
