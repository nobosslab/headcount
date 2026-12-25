# Who is who? Twelve launches, four people each

Headcount says that people can pay for a launch without the chain telling who of the list stands behind which wallet. This folder is there to
prove us wrong.

In each launch four new people joined the list in public, with one wallet each. About a minute later four new wallets paid, one for each of
them, in an order drawn by lot. **Which paying wallet belongs to which of the four?** Twelve launches, 48 pairs. A blind guess gets 12 of them
right on average. 36, three of four, happen by chance once in about 120 million answers.

All four belong together, everybody can see that: one test wallet paid the fees of all. So the only question is who is who among the four.

## What is here

| File | |
|---|---|
| `launches/` | one file for each launch: every transaction of the four people, the creator and the tap that paid their fees, as it was signed, in the order of the chain. Nothing has to be fetched |
| `sealed.json` | the secrets of the 48 people, sealed with drand's timelock. They open by themselves on January 8, 2027, 18:30 UTC. Until then nobody can read them, and we have deleted our own copy |
| `judge.mjs` | shows who joined and who paid, and after that moment opens the seal and counts the right pairs of an answer |
| `practice/` | one more launch with an open seal, to try everything on |
| `make.ts`, `seal.mjs` | what made the launches and the seal |

Four launches are Flap Pool Launches, eight are OpenFour launches, all on BNB's test network. `make.ts` runs the code of our two live pages
(`site/flap.ts`, `site/live.ts`) step by step as the page does, from a terminal and without the mixnet. So the puzzle is about what the chain
shows. What a network node could see is not part of it.

## Try it

Node 22 or newer.

```
cd puzzle && npm install
node judge.mjs                              # the twelve launches: who joined, who paid
node judge.mjs practice my-practice.json    # counts your answer to the practice launch, SHOW=1 prints the right one
node judge.mjs my-answer.json               # from January 8, 2027, 18:30 UTC on
```

An answer names the launch, the wallet that joined and the wallet that paid:

```json
{ "1": { "0xJoined…": "0xPaid…", "0xJoined…": "0xPaid…", "0xJoined…": "0xPaid…", "0xJoined…": "0xPaid…" }, "2": { } }
```

## Why the answer cannot be changed afterwards

Each of the 48 secrets makes two numbers that are in the signed transactions already: the entry with which its wallet joined, and the mark with
which the other one paid. `judge.mjs` works both out from the secret and compares. A secret that does not fit both is not an answer. If one of
ours did not fit, everybody would get that launch in full.

If you find a way, or tried one that led nowhere, please tell us: [open an issue](https://github.com/nobosslab/headcount/issues/new) or write to
hello@nobosslab.com.
