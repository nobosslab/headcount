// Writes docs/evidence.md from the receipts of testnet.ts and openfour.ts.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { getAddress } from "viem";
import { TAP } from "../site/live.ts";
import { flapPage } from "../site/flap.ts";
const load = (p: string) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const s = load("site/testnet.json"), place = load("site/place.json"), copy = load("openfour/deployment.json"), visit = load("site/flap-last.json");
const scan = "https://testnet.bscscan.com", at = (a: string) => `[\`${getAddress(a)}\`](${scan}/address/${a})`, tx = (name: string) => `[${s[name].hash.slice(0, 10)}…](${scan}/tx/${s[name].hash})`;
const rows = (r: string[][]) => r.map((x) => `| ${x.join(" | ")} |`).join("\n");
const hash = (h: string) => `[${h.slice(0, 10)}…](${scan}/tx/${h})`;
/** Sourcify has compared the source with the code on chain. */
const source = (a: string) => `, [source](https://repo.sourcify.dev/97/${getAddress(a)}), exact match`;
const IMPLEMENTATION = "0x80cce23dbea15db1a0e5bf368afa060113646cf1";
/** The launch that script/create-visit.mjs opened and two runs of script/seat-visit.mjs backed. */
const OWN = {
  launcher: "0x36Df8A82da5dcB3B99d499300ab7639923323D6f", token: "0xf4bB725D398101002382b38F23CD1A0a961E7777",
  create: "0x8689e223f2d520b8c348211a894528e866c788c45a034e583d20088bcd33e350", freeze: "0x768697c1082cbbcf35e380f785660ea9526f282a0a6c72dcf699adf1123f9b4e",
  tickets: ["0x575eeb8d6bcbc79b24efc4180245ba1740da604b5019b7b69eccc7a3843909c2", "0xa19ba28c0e37242e69f0bbc71f704545980b1a828b213fd3487a2eadea31c211", "0x0b9d6e2eda592ea72cb858ac772cb45e05ee0000b73e6997cf29b91157b91e23"],
  shares: ["0x70c5a2d5e1e60d25bc8c2178618467dcbedb3efe6d920c361d89bbbe9ed89264", "0xb35118599c464a11b1e39287acd2650a2359e0f98e39247a72c8895a1bccb69c", "0xd3c4b4ca9afb78c7fbeda441a49921a22bc2adc5fc3eec87d46ad8ee41e59c73"],
} as const;
/** One visit of each page, as script/visit.mjs kept it: four who joined, four who paid, in the order of the chain. */
const VISITS = (load("nym/visits.json") as { page: string; date: string; ok: boolean; four?: { joined: string[]; paid: string[]; apart: number } }[]).filter((v) => v.ok && v.four);
const last = ["flap.html", "live.html"].map((page) => VISITS.findLast((v) => v.page === page)!);
const buys = (p: string, n = 5) => Array.from({ length: n }, (_, i) => tx(`${p} ${i}`)).join(" ");
const file = existsSync(new URL("../public/docs", import.meta.url)) ? "public/docs/evidence.md" : "docs/evidence.md";
writeFileSync(new URL(`../${file}`, import.meta.url), `# Evidence on BNB Chain's public test network

Everybody in these launches was played by us, with separate wallets and separate secrets. The proofs and the contracts are real. The BABT is a stand-in that anybody can mint.

## On Flap's own site
- [Our first launch](${flapPage(getAddress(s.create.address))}), December 22. Flap's page shows its target, factory, creator and creation, not the tickets.
- [A launch by a visit of our page](${flapPage(visit.launcher)}), ${new Date(visit.time * 1000).toLocaleString("en", { dateStyle: "long", timeZone: "UTC" })}.
- [The form of our launcher](https://testnet.flap.sh/create/launcher?chain=bnb-testnet&factory=${getAddress(s.factory.address)}). Flap reads the fields from our factory. The form cannot send them: "This factory requires token or Launcher address generation. Use the project's launch page to create it." Our page \`create.html\` does that step, with the creator's own wallet.
- [A launch opened there](${flapPage(OWN.launcher)}), December 24, 2026.

Do it yourself in two to three minutes, without a wallet: SITE_URL/flap.html. With your own wallet: SITE_URL/create.html

## Shared
${rows([["What", "Where"], ["---", "---"], ["List of people", at(s.registry.address) + source(s.registry.address)], ["Semaphore verifier", `${at(s.verifier.address)}, no source on Sourcify`], ["Stand-in for the BABT", `${at(s.card.address)}, no source on Sourcify`], ["Twelve people joined", `first ${tx("join 0")}, last ${tx("join 11")}`]])}

Newcomers wait 15 seconds here and leave 0.00001 test BNB. In earnest: an hour and about 0.002 BNB.

## Flap Pool Launch, December 22, 2026
${rows([["Step", "Where"], ["---", "---"], ["Factory", at(s.factory.address) + source(s.factory.address)], ["The launcher's code, which every launch uses", at(IMPLEMENTATION) + source(IMPLEMENTATION)], ["Launch created through Flap's Portal", tx("create")], ["Launcher", at(s.create.address)], ["List frozen", tx("open")], ["Creator, then four people, one ticket each", buys("back")], ["The fifth ticket launched the token", at(s["back 4"].address)], ["Five equal shares paid", buys("claim")]])}

### A visit of the page, ${new Date(visit.time * 1000).toLocaleString("en", { dateStyle: "long", timeZone: "UTC" })}
A script pressed the buttons of \`flap.html\`, every request went through Nym's mixnet. It cost 0.0062 test BNB, 0.005 of it Flap's fee. The creator and three of the four others were played by the page.

${rows([["Step", "Where"], ["---", "---"], ["Launcher", at(visit.launcher)], ["People on the frozen list", String(visit.onList)], ["The creator, then the four who paid at the same moment", visit.tickets.map((t: any) => `[${t.hash.slice(0, 10)}…](${scan}/tx/${t.hash})`).join(" ")], ["The fifth ticket launched the token", at(visit.token)]])}

### A launch opened with a wallet, December 24, 2026
Three clean browsers, scripts pressed the buttons. The creator used \`create.html\` with a stand-in for a browser wallet, which signs with a key of ours. The two buyers used \`seat.html\` through Nym's mixnet. The creator paid 0.0052 test BNB, 0.005 of it Flap's fee.

${rows([["Step", "Where"], ["---", "---"], ["Launch created through Flap's Portal", hash(OWN.create)], ["Launcher", at(OWN.launcher)], ["List frozen, 32 people", hash(OWN.freeze)], ["Creator, then two people, one ticket each", OWN.tickets.map(hash).join(" ")], ["The third ticket launched the token", at(OWN.token)], ["Three equal shares paid", OWN.shares.map(hash).join(" ")]])}

## OpenFour, December 22, 2026
On our own copy of OpenFour's contracts, made with their fork kit, because only OpenFour can add a preset to theirs. OpenFour has not reviewed or listed the preset. The owner of the copy's Core and Registry is our account ${at(copy.deployer)}. OpenFour's own parts are the code that OpenFour put on the test network.

Our tests go further. They copy the state of a public network into the test and run inside OpenFour's own contracts:
- **Test network, 41 tests:** OpenFour's Core ${at("0xd6DAC7815A3B007822E0829bcDB3f193041285Db")} and Registry ${at("0xE5014c0616e528B0ABF7CC120A58032c1FbE7060")}, the addresses of their developer kit.
- **Main network, 2 tests:** the official Core and Registry with Binance's real BABT and the addresses of real holders, see [MAINNET-FORK.md](../openfour/MAINNET-FORK.md).

In both the test acts in place of OpenFour's owner to add our preset and to replace the key that signs launches. Nothing of this is sent.

${rows([["Step", "Where"], ["---", "---"], ["Core of our copy", at(place.core)], ["Registry of our copy", at(copy.addresses.registry)], ["PeopleDataModule", at(s["of data"].address) + source(s["of data"].address)], ["PeopleTradeModule", at(s["of trade"].address) + source(s["of trade"].address)], ["PeoplePresetValidator", at(s["of validator"].address) + source(s["of validator"].address)], ["Preset " + place.presetId, tx("of preset")], ["Token created", `${tx("of create")}, ${at(s["of create"].address)}`], ["List frozen", tx("of freeze")], ["Creator, then four people", buys("of buy")], ["The fifth purchase sold it out and moved it to PancakeSwap", tx("of buy 4")]])}

## The page's gas tap
${at(TAP.address)}. Its key is in the page on purpose. It holds test BNB only. A visit costs 0.0062 on Flap and 0.0014 on OpenFour, after the wallets have given back what they did not need. When it is nearly empty, \`flap.html\` shows the last finished launch instead.

## Four joined, four paid. Find the visitor
The tap pays the fees of a visitor and of three people the page plays, so on the chain everybody sees which four came together. Which of them is the visitor, we found no way to tell, and a blind guess is right once in four. Two visits of ours, a script pressed the buttons:

${rows([["Page", "Joined", "Paid", "Apart"], ["---", "---", "---", "---"], ...last.map((v) => [`\`${v.page}\`, ${new Date(v.date).toLocaleString("en", { dateStyle: "long", timeZone: "UTC" })}`, v.four!.joined.map(hash).join(" "), v.four!.paid.map(hash).join(" "), `${v.four!.apart} seconds`])])}

\`node script/outsider.ts\` compares the eight wallets of a visit, step by step. In visits of the older page nobody joined beside the visitor, so those can be read from the chain. What is still given away and what to do in earnest: [privacy.md](privacy.md#what-our-demo-gives-away).
`);
console.log(file);
