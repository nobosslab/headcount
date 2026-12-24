// Plays the page's Flap launch (site/flap.ts) with cheating: node script/flap-check.ts http://127.0.0.1:PORT
// Needs an anvil fork of the test network, nothing else: our factory and list are on it. script/rehearse.sh starts one.
import { readFileSync } from "node:fs";
import { formatEther, http, parseEther, toHex } from "viem";
import { Identity } from "@semaphore-protocol/identity";
import { flap, mineSalt, VISIT } from "../site/flap.ts";
import { PEOPLE, playedPerson, TAP } from "../site/live.ts";

const url = process.argv[2]!;
if (!url?.startsWith("http://127.0.0.1")) throw Error("Only for an anvil fork");
const rpc = (method: string, params: unknown[]) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
const clock = setInterval(async () => { await rpc("evm_increaseTime", [5]); await rpc("evm_mine", []); }, 300);
const place = JSON.parse(readFileSync(new URL("../site/place.json", import.meta.url), "utf8")), game = flap(place, http(url), 100);
const must = (ok: unknown, what: string) => { if (!ok) throw Error(`NOT: ${what}`); console.log(`ok  ${what}`); };
const left = () => game.pub.getBalance({ address: TAP.address });
await rpc("anvil_setBalance", [TAP.address, toHex(VISIT)]);
must(await game.enough(), `${formatEther(VISIT)} test BNB in the tap are enough to begin`);

const me = new Identity(), verified = game.wallet(), creator = game.wallet(), mine = game.wallet(), others = [game.wallet(), game.wallet(), game.wallet()];
await game.join(verified, me);
const launch = await game.open(creator, await mineSalt(), [mine, ...others]);
must(launch.group.indexOf(me.commitment) >= 0, `launch ${launch.launcher} opens, ${launch.group.size} entries, the visitor among them`);
must((await game.refusal(launch, me, mine.address)) === "CreatorFirst", "nobody comes before the creator");
must((await game.back(launch, playedPerson(0), creator, "creator")).number === 1, "the creator pays the first ticket, in public");
must((await game.back(launch, me, mine)).number === 2, "the visitor pays with a wallet that never touched the verified one");
must((await game.refusal(launch, me, game.wallet().address)) === "AlreadyBacked", "a second ticket of the visitor from a new wallet is refused");
must((await game.refusal(launch, playedPerson(0), game.wallet().address)) === "AlreadyBacked", "a second ticket of the creator from a new wallet is refused");
must((await game.refusal(launch, playedPerson(1), game.wallet().address)) === "TransferFromFailed", "another person with an empty wallet gets as far as the payment");
await Promise.all([game.back(launch, playedPerson(1), others[0]!), game.back(launch, playedPerson(2), others[1]!)]);
const end = await game.back(launch, playedPerson(3), others[2]!, "last");
must(end.number === PEOPLE && end.token?.endsWith("7777"), `five people, and Flap's Portal makes the token ${end.token}`);
must((await game.claim(launch, mine)) === parseEther("100000"), "the visitor's share is a fifth of the sold half");
const last = await game.last();
must(last.launcher === launch.launcher && last.token === end.token && last.tickets.length === PEOPLE, "it is found as the last finished launch");
must((await game.look(last)).launched, "and the chain says launched");
const rest = await left();
console.log(`one visitor costs the tap ${formatEther(VISIT - rest)} test BNB`);
must(!(await game.enough()), "what is left does not start another visit");
must(await game.open(game.wallet(), await mineSalt(), [mine, ...others]).then(() => false, (e) => e.tap), "an empty tap says so in the middle of a visit too");
clearInterval(clock);
process.exit(0);
