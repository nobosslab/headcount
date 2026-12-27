// The same review boundary for a creator and a buyer. The page never opens a wallet.
import { getAddress, isAddress, zeroAddress, type Hex } from "viem";
import { distinct, type Sign } from "./buyer.ts";
import { plan, verifyOrder } from "./orders.ts";
import { $, choose } from "./ui.ts";

const area = (id: string) => $(id) as HTMLTextAreaElement;
export const note = (text: string) => { $("say").textContent = text; };

export const sign: Sign = async order => {
  note("Check and sign offline. Compare every address and amount with the preview. Your key stays in the downloaded file’s window.");
  $("preview").textContent = plan(order).text;
  area("request").value = JSON.stringify(order);
  area("reply").value = "";
  $("copy").onclick = () => area("request").select();
  $("signing").hidden = false;
  $("signing").scrollIntoView({ block: "nearest" });
  try {
    for (;;) {
      if (await choose("Verify and send through Nym", "Cancel this request"))
        throw Object.assign(Error("Signing stopped. Check prior receipts before trying again."), { code: 4001 });
      try {
        const raw = area("reply").value;
        if (raw.length > 10_000) throw Error();
        return await verifyOrder(order, JSON.parse(raw));
      } catch {
        area("reply").value = "";
        $("wrong").textContent = "The reply does not match the request. Nothing sent. Copy only the signed reply from the correct wallet.";
      }
    }
  } finally {
    $("wrong").textContent = area("request").value = area("reply").value = "";
    $("signing").hidden = true;
  }
};

// Display the full checksummed address *before* one confirmation. No submission on paste.
export async function address(role: "A" | "B" | "creator", a?: Hex, initial = "") {
  const box = $("address") as HTMLInputElement;
  $("which").hidden = false;
  $("prompt").textContent = role + " · Public address only";
  box.value = initial;
  const preview = (): Hex | undefined => {
    const raw = box.value.trim();
    let value: Hex | undefined;
    try {
      if (isAddress(raw) && raw !== zeroAddress) {
        const parsed = getAddress(raw);
        distinct(a ?? parsed, a ? parsed : undefined);
        value = parsed;
      }
    } catch { /* never echo malformed input */ }
    $("canonical").textContent = value ? "Confirm " + value + ". This browser saves the address. You will need its test key offline." : "";
    $("wrong").textContent = raw && !value ? "Use a public address, 0x and 40 hex digits. A, B and the test tap must differ." : "";
    box.setAttribute("aria-invalid", String(!!raw && !value));
    return value;
  };
  box.oninput = preview;
  preview();
  for (;;) {
    await choose("Confirm " + role);
    const value = preview();
    if (value) {
      $("which").hidden = true;
      box.oninput = null;
      $("canonical").textContent = box.value = "";
      return value;
    }
    if (!box.value.trim()) $("wrong").textContent = "Enter the public address first.";
    box.focus();
  }
}
