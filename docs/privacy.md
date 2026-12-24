# Privacy and threat model

## What is protected
**Which person on the list took which seat.** The chain shows a list of verified wallets, and separately a set of buying wallets with proofs. Neither the proof nor our contracts connect the two, except for the creator, who sits down in public. Payments around them can, and [in our demo they do](#what-our-demo-gives-away).

The proof carries a mark (nullifier) that is the same for one person in one launch and different in every other launch. So the marks do not show that seats in two launches belong to one person. A wallet that buys in both does.

## Who can see what

The last two columns are the same question. In earnest means that each wallet got its money from a different place and a day lies between joining and buying.

| | List: which verified wallet joined | Buying wallet, time, amount | That both are one person, in earnest | The same in our demo |
| --- | --- | --- | --- | --- |
| Everybody, on the chain | yes | yes | no | **yes**, one test wallet pays the fees of both |
| The creator | yes | yes | no | yes, from the chain |
| Binance | yes, and the name behind it | yes | no, unless the buying wallet was filled from your Binance account | yes, from the chain. But no name, because the demo uses a test card |
| The network node (RPC) | yes | yes | not from the internet address, if you use our pages. Perhaps from the timing | yes, from the chain |
| Nym's entry gateway | no, only that your address uses Nym | no | no | not from what passes through it |
| The address service (api.ipify.org) | no | no | no. It is asked once through each tunnel and sees two exits of the mixnet | not from what it is asked |
| We | yes | yes | no. There is no server of ours, the secret stays in your browser | yes, from the chain, like everybody |

## What our demo gives away
On `flap.html` and `live.html` you need no wallet and no money. The price of that: one test wallet, [the tap](evidence.md#the-pages-gas-tap), pays the fees of your first wallet when it joins the list, and about a minute later the fees of your second one, which buys. Everybody can see both payments. The four others in the launch are played by the page and their secrets are public, so the one unknown seat is yours. The proof has said nothing, and still the chain gives you away. The page says so at the end of each visit and links both payments.

On `seat.html`, where people join somebody else's launch, the same test wallet pays. Joining and paying can lie days apart there, with other visitors in between. Then it is a guess, and with few visitors a good one.

**In earnest:** leave a day between joining and buying, fill each wallet from a different place that many people use, and never let one wallet pay for both. Do not fill the buying wallet from Binance, which knows whose BABT it is. What is left then is a guess among the people on the frozen list, and [the points below](#ways-to-give-yourself-away) say what makes it easier. No page of ours lets you do this yet, because none takes a buyer's own wallet. The contracts do.

## Ways to give yourself away
1. **Money.** Coins sent from the verified wallet to the buying wallet connect them for good. So does a third wallet that pays the fees of both, as [the tap of our demo](#what-our-demo-gives-away) does. Fund the buying wallet from somewhere many people do. It holds afterwards too: tokens or money sent from the buying wallet to the verified one, or from both to your own deposit address at an exchange, connect them as well.
2. **Time.** Join today, buy another day. The test pages do both within minutes, which is fine for a test and wrong in earnest.
3. **Joining for one launch.** Whoever joins between the opening of a launch and its freeze probably came for it. If that is only a few people, they are the likely buyers, however long the list is. Join before you need it.
4. **A short list.** The proof hides you among the people on the list, no more. With twelve people, a guess is right once in eleven, the creator aside. A launch needs a list at least twice as long as its people, which is a floor and not a comfort.
5. **Who did not join.** If somebody is known to have bought and only one verified wallet of that circle is on the list, the proof does not help.
6. **Your wallet program.** A browser wallet sends its requests itself, past the mixnet. The test pages for buyers sign with throwaway keys for this reason. The page for creators does use their own wallet, because a creator is public anyway. The node of that wallet sees the creator's internet address. A version for real wallets needs a wallet that lets a page choose the way.
7. **Losing the secret.** Whoever gets the secret of an entry can find your seats, past ones too. In our two played launches it is stored in one browser tab. A buyer of somebody else's launch (`seat.html`) keeps it in the browser's storage, with the key of the paying wallet, because joining and paying can be days apart. A creator's secret is made from a signature of their wallet and not stored. In earnest it has to be derived from a signature or kept safe.

## Ways to count twice, and what stops them

| Attack | Answer | What remains |
| --- | --- | --- |
| Many wallets | Same person, same mark, refused | nothing |
| Copying somebody's proof | It names the buying wallet and the token | nothing |
| Revoking the BABT and minting a new one | The old entry can be removed by anybody, who earns half of its deposit, the other half is burned. The new one waits an hour | If nobody removes it within the hour, one more count for each renewal. It costs half a deposit even when the cheat removes the old entry alone |
| Holding up the removal | Each change of the list makes a prepared removal stale, so it has to be sent again | Somebody who keeps joining just before a freeze can delay it, at a price of gas and deposits |
| Joining after the launch is known | The list is frozen before buying starts | People can join until then, that is the purpose |
| Buying or renting verified accounts | none | **Not solved.** It makes a fake person cost money instead of nothing |
| The creator's friends | none | They are different people |

## Ways to keep somebody out, and what stops them

| Attack | Answer | What remains |
| --- | --- | --- |
| Copying a waiting entry, so that its owner cannot join (each entry counts once) | Joining shows only a seal. The entry behind it opens after the wait, when a copy comes too late. A second agent found this in review, the first version had the hole | nothing |
| Leaving the list just before it freezes, so that it is too short | The launch waits until enough people are there | A delay, if the list has nobody to spare |

## The deposit
Everybody leaves one when joining. Who leaves the list gets all of it back, also at another address. Who loses the BABT, because Binance took it back for example, cannot leave any more: half goes to whoever removes the entry, half is burned. If Binance's contract stopped answering for living tokens, everybody could be removed that way.

## How it can be misused
- **As a seal of quality.** "Bought by 100 people" says nothing about the token. The page says so.
- **To dodge a ban.** A person refused elsewhere is one more verified person here. We do not see who takes part and cannot exclude anybody.
- **To expose people.** The list is public: it shows which wallets hold a BABT and care about launches. Join with a wallet that is not your main one, if Binance lets you.

## Whom you have to trust
- **Binance**, that one BABT is one person, and that it does not mint extra ones.
- **OpenFour or Flap.** OpenFour can pause a token and replace modules of running launches, our list and verifier included. Flap's Guardian can upgrade a launcher. We hold no key to the originals. The copy of OpenFour in the demo is ours: its owner is [our account](https://testnet.bscscan.com/address/0x14B1d3747a36dBBb2fbBF52A719f8Cbf080B6FF8), which could change the rules there, and the key that signs new launches on it is public in the page.
- **Semaphore's** circuit and its setup ceremony.
- **Nym**, that not all nodes on your way work together.
- **The page itself.** It is static, has no server and loads nothing from others, and you can run it from the source.

## Limits of the OpenFour door
Tokens can be sent on during the sale, so a person can hold more than they may buy. A seat has room again only when its own wallet sells. There is no deadline, so with too few people the token stays on the curve. A router is one seat for everybody behind it.
