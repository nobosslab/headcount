// Plays the page's Flap launch (site/flap.ts) with cheating: node script/flap-check.ts http://127.0.0.1:PORT
// Needs an anvil fork of the test network, nothing else: our factory and list are on it. script/rehearse.sh starts one.
import { readFileSync } from "node:fs";
import { formatEther, http, parseEther, toHex } from "viem";
import { Identity } from "@semaphore-protocol/identity";
import { flap, mineSalt, REST, VISIT } from "../site/flap.ts";
import { CHANGE, PEOPLE, playedPerson, proveTwice, shuffle, TAP, type Person } from "../site/live.ts";
import { outsider } from "./outsider.ts";

const url = process.argv[2]!;
if (!url?.startsWith("http://127.0.0.1")) throw Error("Only for an anvil fork");
const rpc = (method: string, params: unknown[]) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
const clock = setInterval(async () => { await rpc("evm_increaseTime", [5]); await rpc("evm_mine", []); }, 300);
const place = JSON.parse(readFileSync(new URL("../site/place.json", import.meta.url), "utf8")), game = flap(place, http(url), 100);
const must = (ok: unknown, what: string) => { if (!ok) throw Error(`NOT: ${what}`); console.log(`ok  ${what}`); };
const left = () => game.pub.getBalance({ address: TAP.address });
await rpc("anvil_setBalance", [TAP.address, toHex(VISIT)]);
must(await game.enough(), `${formatEther(VISIT)} test BNB in the tap are enough to begin`);

const people = Array.from({ length: 4 }, (): Person => ({ id: new Identity(), wallet: game.wallet() })), [me] = people as [Person], creator = game.wallet();
const joined = await game.joinAll(people), buyers = shuffle(people).map((p) => ({ ...p, wallet: game.wallet() })), them = buyers.map((b) => b.wallet);
must(await game.enough(REST) && !(await game.enough()), "when the four have joined, the rest is enough to go on, and too little for another visit");
const launch = await game.open(creator, await mineSalt(), them);
must(people.every((p) => launch.group.indexOf(p.id.commitment) >= 0), `launch ${launch.launcher} opens, ${launch.group.size} entries, the four among them`);
must((await game.refusal(launch, me.id, them[0]!.address)) === "CreatorFirst", "nobody comes before the creator");
must((await game.back(launch, playedPerson(0), creator, "creator")).number === 1, "the creator pays the first ticket, in public");
const proofs = await proveTwice(buyers, launch.group, launch.launcher);
must((await Promise.all(proofs.map((p, i) => game.twoTickets(launch, them[i]!.address, p)))).every((said) => said === "AlreadyBacked"), "one person with two wallets gets one ticket, not two");
must(await game.twoTickets(launch, them[0]!.address, [proofs[0]![0], proofs[1]![1]]) === "", "two people with two wallets would get two");
must((await game.refusal(launch, playedPerson(0), game.wallet().address)) === "AlreadyBacked", "a second ticket of the creator from a new wallet is refused");
must((await game.refusal(launch, playedPerson(1), game.wallet().address)) === "TransferFromFailed", "another person with an empty wallet gets as far as the payment");
const end = await game.backAll(launch, them, proofs.map(([own]) => own));
must(end.paid.length === PEOPLE - 1 && end.token?.endsWith("7777"), `the four pay at the same moment, and Flap's Portal makes the token ${end.token}`);
must((await Promise.all(them.map((w) => game.claim(launch, w)))).every((share) => share === parseEther("100000")), "all four collect a fifth of the sold half");
const last = await game.last();
must(last.launcher === launch.launcher && last.token === end.token && last.tickets.length === PEOPLE, "it is found as the last finished launch");
must((await game.look(last)).launched, "and the chain says launched");
const low = await left();
must(low >= 0n && low < CHANGE.join, "the tap needed all it has to hold for a visit");
await game.giveBack([creator, ...them]);
await game.nap(1500);
console.log(`one visit costs the tap ${formatEther(VISIT - (await left()))} test BNB, ${formatEther((await left()) - low)} came back`);
const seen = await outsider(joined.map((j) => j.admitted), end.paid.map((r) => r.transactionHash), url);
must(!seen.differs.length && seen.payers.length === 1, `an outsider finds nothing that tells one of the four apart ${seen.differs.join("; ")}`);
must(!(await game.enough()), "what is left does not start another visit");
must(await game.open(game.wallet(), await mineSalt(), them).then(() => false, (e) => e.tap), "an empty tap says so in the middle of a visit too");
clearInterval(clock);
process.exit(0);
