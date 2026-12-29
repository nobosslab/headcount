import { formatEther, type Address } from "viem";
import { mixnet, installGuard, openTunnel } from "./net.ts";
import { createLocal, saved } from "./local-card.ts";
import { canPay, cardNumber, checkTag, inspectTransport, joinCode, paymentCode, paymentStatus,
  viewCode, wallet, type LocalCard, type Sale } from "./seat-code.ts";

installGuard();
const $ = (id: string) => document.getElementById(id)!;
const field = (id: string) => $(id) as HTMLInputElement;
const result = $("result");
const message = $("notice");
const output = $("code") as HTMLTextAreaElement;
let busy = false;
let current: Sale | null = null;
const client = () => inspectTransport(mixnet());
function dates(s: Sale) {
  return s.end ? new Date(Number(s.end)*1000).toISOString().slice(0,19).replace("T", " ")+" UTC" : "After the freeze";
}
function clearCode() {
  result.hidden = true;
  output.value = "";
  $("check").textContent = "";
  $("copied").textContent = "";
  message.textContent = "";
  message.removeAttribute("data-error");
}
function resetLaunch(){
  current = null;
  $("summary").hidden = true;
  $("pay-panel").hidden = true;
  clearCode();
}
function showCode(code: string, label: string, instruction: string, check = true) {
  output.value = code;
  $("check").textContent = check ? checkTag(code) : "";
  $("tag").hidden = !check;
  $("tag-hint").hidden = !check;
  $("type").textContent = label;
  $("instruction").textContent = instruction;
  result.hidden = false;
  message.textContent = "";
  $("type").focus({preventScroll:true});
  result.scrollIntoView({block:"start"});
}
function lock(on: boolean) {
  busy = on;
  for (const el of document.querySelectorAll<HTMLInputElement|HTMLButtonElement>("input,button")) el.disabled = on;
  document.body.setAttribute("aria-busy", String(on));
}
function button(id: string, fn: () => Promise<void>) {
  $(id).addEventListener("click", async () => {
    if (busy) return;
    clearCode();
    lock(true);
    try { await fn(); }
    catch (e) {
      // Do not surface raw library, transport, storage or proof inputs.
      const display = e instanceof Error && /^(Enter a full|Copy the test card|Provide the|Use your original|Use the creator|For a private seat|This browser|The local proof|Your test card|The creator must|Check the current|Choose a Headcount|The payment period|The list is still|All seats|This launch is above|The operation was|Confirm your|The node is on|No usable|Incomplete launch|Copy this|No stored)/.test(e.message);
      message.textContent = display ? (e as Error).message : "Could not finish. Check browser storage and the mixnet connection, then try again. Nothing was sent to a wallet.";
      message.dataset.error="true";
      message.scrollIntoView({block:"nearest"});
    } finally { lock(false); }
  });
}
async function local(build = false): Promise<LocalCard> {
  const owner = wallet(field("owner").value), number = cardNumber(field("card-id").value);
  if (!field("understand").checked) throw Error("Confirm your test card number and browser choice first.");
  const found = build ? await createLocal(owner,number) : await saved(owner,number);
  if (!found) throw Error("No stored test card matches. Check the first wallet, test card number and browser profile.");
  return found;
}
button("register",async () => {
  const card = await local(true);
  showCode(joinCode("join",card),"Start registration",
    "Check this code in Headcount Seats with the test card wallet. Review the deposit and the registry before confirming. Return here for the second code.");
});
button("finish",async () => {
  if (!field("deposited").checked) throw Error("Confirm your deposit on Flap first. Then wait at least 15 seconds.");
  const card = await local();
  showCode(joinCode("admit",card),"Finish registration",
    "This reveals the public registration value. Use the same test card wallet in Headcount Seats. The deposit is already paid.");
});
async function fetchSale(address: Address) {
  message.textContent = "Opening the Nym tunnel to read the public launch…";
  message.scrollIntoView({block:"center"});
  await openTunnel();
  message.textContent = "Checking the factory, launcher and seat price…";
  return client().launch(address);
}
async function describe() {
  resetLaunch();
  const sale = await fetchSale(wallet(field("launch").value));
  current = sale;
  $("address").textContent=sale.address;
  $("creator").textContent=sale.creator;
  $("seats").textContent=sale.paid+" / "+sale.need;
  $("ticket").textContent=formatEther(sale.ticket)+" test USD";
  $("deadline").textContent=dates(sale);
  $("block").textContent=String(sale.blockNumber);
  $("summary").hidden=false;
  $("pay-panel").hidden=!!paymentStatus(sale);
  showCode(viewCode(sale),"Check a launch",paymentStatus(sale)||
    "Use this code to see the launch. To pay, continue below and make a seat code for your paying wallet.",false);
  $("summary").scrollIntoView({block:"start"});
}
button("inspect",describe);
async function example() {
  field("launch").value="0xeBf277BD21d3C57850B15283d610a8AE5310632d";
  await describe();
}
button("example",example);
button("quick",example);
button("pay",async () => {
  if (!current) throw Error("Check the current launch first.");
  const card=await local();
  const payTo=wallet(field("pay-to").value);
  const before=current;
  canPay(before,card,payTo);
  const sale=await fetchSale(before.address);
  if (sale.creator!==before.creator || sale.salt!==before.salt || sale.root!==before.root || sale.ticket!==before.ticket ||
      sale.need!==before.need || sale.end!==before.end || sale.paid!==before.paid) {
    resetLaunch(); throw Error("Check the current launch again. The details changed.");
  }
  canPay(sale,card,payTo);
  message.textContent="Reading the frozen test card list…";
  const entries = await client().list(sale.blockNumber);
  message.textContent="Making the proof on this device. This can take a minute…";
  const files=new URL("./snark",location.href).href;
  const code=await paymentCode(sale,card,payTo,entries,files);
  showCode(code,"Pay for one seat","Use "+payTo+" in Headcount Seats. Check "+formatEther(sale.ticket)+
    " test USD and the launcher above. Flap can link visits from the same device.");
});
for (const el of document.querySelectorAll("input")) el.addEventListener("input",()=>{
  clearCode();
  if (el.id==="launch") resetLaunch();
  if (el.id==="owner"||el.id==="card-id"){
    field("understand").checked=false;
    field("deposited").checked=false;
  }
});
$("copy").addEventListener("click",async()=>{
  if (!output.value||busy)return;
  try{await navigator.clipboard.writeText(output.value);$("copied").textContent="Code copied."}
  catch{output.focus();output.select();$("copied").textContent="The code is selected. Use your device’s Copy command."}
});
$("clear").addEventListener("click",()=>{
  if (busy)return;
  for(const el of document.querySelectorAll("input")){
    if(el.type==="checkbox")el.checked=false;
    else el.value="";
  }
  resetLaunch();
  message.textContent="Fields cleared. Your local test card remains in this browser.";
});
