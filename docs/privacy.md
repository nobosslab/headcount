# Privacy and threat model

## What is protected
**Which person on the list took which seat.** The chain shows a list of verified wallets, and separately a set of buying wallets with proofs. Neither the proof nor our contracts connect the two, except for the creator, who sits down in public. Payments around them can. [In our demo](#what-our-demo-gives-away) they leave a guess among four.

The proof carries a mark (nullifier) that is the same for one person in one launch and different in every other launch. So the marks do not show that seats in two launches belong to one person. A wallet that buys in both does.

## Who can see what

The last two columns are the same question. In earnest means that each wallet got its money from a different place and a day lies between joining and buying.

| | List: which verified wallet joined | Buying wallet, time, amount | That both are one person, in earnest | The same in our demo |
| --- | --- | --- | --- | --- |
| Everybody, on the chain | yes | yes | no | **a guess among four**: one test wallet pays for you and three played people |
| The creator | yes | yes | no | the same guess, from the chain |
| Binance | yes, and the name behind it | yes | no, unless the buying wallet was filled from your Binance account | the same guess. And no name, because the demo uses a test card |
| The network node (RPC) | yes | yes | not from the internet address, if you use our pages. Perhaps from the timing | the same guess. It sees the four arrive through one exit of the mixnet and pay through another |
| Nym's entry gateway | no, only that your address uses Nym | no | no | not from what passes through it |
| The address service (api.ipify.org) | no | no | no. It is asked once through each tunnel and sees two exits of the mixnet | not from what it is asked |
| We | yes | yes | no. There is no server of ours, the secret stays in your browser | the same guess, from the chain, like everybody |

## What our demo gives away
On `flap.html` and `live.html` you need no wallet and no money. For every visit the page makes three more people, with secrets that stay in your tab and are gone afterwards. All four do the same at the same moment: they join, and about a minute later they pay, both times in an order drawn by lot. One test wallet, [the tap](evidence.md#the-pages-gas-tap), pays all of them the same. The page shows you all eight transactions, says that three of the four are played, and asks you to find yourself. A blind guess is right once in four.

Twelve finished launches are in [puzzle/](../puzzle/README.md): four joined, four paid, who is who? The answer is sealed until January 8, 2027, also for us, and a script counts the right pairs.

We look at our own visits as an outsider would, with [script/outsider.ts](../script/outsider.ts): it collects everything the eight wallets sent and got. Payer, amounts, gas price, gas limits, number and order of the steps are the same for all four. What everybody can still find out:

- **Who came together.** One wallet pays the fees of all eight wallets, and the two halves lie about a minute apart. So the four who joined and the four who paid are one visit, and the rest of the list does not hide you.
- **That there was a visitor.** Each such group is one visit of the page, or one of our tests. Whoever knows when you were there knows your launch, and not which of the four you are.
- **What the node sees.** All four arrive through one exit and pay through another, so the exits tell none of them apart. When you try for two seats, the page asks the same question for all four, so the node does not learn who asked.
- **What you click.** The links to BscScan open directly. If you look up only your own wallet there, BscScan can guess who you are.
- **What we play.** The three are no real people, and the page knows which one is you. So this shows how a proof hides somebody among others. It does not show five people buying.

On `seat.html`, where people join somebody else's launch, the same test wallet pays, and nobody is played beside you. Joining and paying can lie days apart there, with other visitors in between. Then it is a guess. With few visitors it is a good one, and alone it gives you away.

**In earnest:** leave a day between joining and buying, fill each wallet from a different place that many people use, and never let one wallet pay for both. Do not fill the buying wallet from Binance, which knows whose BABT it is. What is left then is a guess among the people on the frozen list, and [the points below](#ways-to-give-yourself-away) say what makes it easier. The [offline signing path](buyer.md) takes two funded wallets. You can come back another day. In a five-seat example you stand out because the other four addresses get their fees from our tap. For an independent launch use the link from a Flap creator.

## Ways to give yourself away
1. **Money.** Coins sent from the verified wallet to the buying wallet connect them for good. So does a third wallet that pays the fees of both, unless it pays for others at the same moment, as [the tap of our demo](#what-our-demo-gives-away) does. Fund the buying wallet from somewhere many people do. It holds afterwards too: tokens or money sent from the buying wallet to the verified one, or from both to your own deposit address at an exchange, connect them as well.
2. **Time.** Join today, buy another day. The test pages do both within minutes, which is fine for a test and wrong in earnest.
3. **Joining for one launch.** Whoever joins between the opening of a launch and its freeze probably came for it. If that is only a few people, they are the likely buyers, however long the list is. Join before you need it.
4. **A short list.** The proof hides you among the people on the list, no more. With twelve people, a guess is right once in eleven, the creator aside. A launch needs a list at least twice as long as its people, which is a floor and not a comfort.
5. **Who did not join.** If somebody is known to have bought and only one verified wallet of that circle is on the list, the proof does not help.
6. **Your wallet program.** A browser wallet sends its requests itself, past the mixnet. The wallet-free demo signs with throwaway keys. The other buyer option signs offline, and the page sends only via the mixnet. The [creator page](creator.md) also uses a downloaded signer and routes chain requests through Nym. The creator and first seat stay public. The site host and entry gateway can see the visitor’s internet address. The earlier wallet page connected directly.
7. **Losing the secret.** Whoever gets the secret of an entry can find your seats, past ones too. In our two played launches it is stored in one browser tab, with those of the three played people. A buyer of somebody else's launch (`seat.html`) keeps it in the browser's storage, with the key of the paying wallet, because joining and paying can be days apart. The offline signing path stores the membership secret and both public addresses in the browser. The signing keys stay outside the buyer page. The creator page now saves its own membership secret, public address and signed transaction hashes locally. It cannot reconstruct an old wallet-derived membership. Keep the original browser data. Anyone with access to this profile can connect the entries.

## Ways to count twice, and what stops them

| Attack | Answer | What remains |
| --- | --- | --- |
| Many wallets | Same person, same mark, refused | nothing |
| Copying somebody's proof | It names the buying wallet and the token | nothing |
| Revoking the BABT and minting a new one | The old entry can be removed by anybody, who earns half of its deposit, the other half is burned. The new one waits an hour | If nobody removes it within the hour, one more count for each renewal. It costs half a deposit even when the cheat removes the old entry alone |
| Holding up the removal | Each change of the list makes a prepared removal stale, so it has to be sent again | Somebody who keeps joining just before a freeze can delay it, at a price of gas and deposits |
| Joining after the launch is known | The list is frozen before buying starts | People can join until then, that is the purpose |
| Buying or renting verified accounts | none | **Not solved.** It makes a fake person cost money instead of nothing |
| The creator's friends | none | They are different people. On OpenFour a friend's proof can also seat the creator's wallet in public, and the creator then takes one more seat in secret |

## Ways to keep somebody out, and what stops them

| Attack | Answer | What remains |
| --- | --- | --- |
| Copying a waiting entry, so that its owner cannot join (each entry counts once) | Joining shows only a seal. The entry behind it opens after the wait, when a copy comes too late. A second agent found this in review, the first version had the hole | nothing |
| Leaving the list just before it freezes, so that it is too short | The launch waits until enough people are there | A delay, if the list has nobody to spare |
| Filling seats on OpenFour and selling from another wallet. The seat stays full, the tokens are unsold again | A launch needs a list at least twice as long as its people, so more than half of the list has to take part | **Not solved.** If that many do it, nobody can finish the sale. The token stays on the curve, and holders can sell |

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
Tokens can be sent on during the sale, so a person can hold more than they may buy. A seat has room again only when its own wallet sells. There is no deadline, so with too few people the token stays on the curve. A router is one seat for everybody behind it. Seats are equal in tokens, not in price: the curve rises, and in our launch with five people the first seat cost 121 test dollars and the fifth 1,000. The [review pack](../openfour/REVIEW-PACK.md) lists more of this, with the tests that show it.
