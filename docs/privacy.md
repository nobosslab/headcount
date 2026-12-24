# Privacy and threat model

## What is protected
**Which person on the list took which seat.** The chain shows a list of verified wallets, and separately a set of buying wallets with proofs. Nothing on the chain connects the two, except the creator, who sits down in public.

The proof carries a mark (nullifier) that is the same for one person in one launch and different in every other launch. So nobody can follow a person from launch to launch.

## Who can see what

| | List: which verified wallet joined | Buying wallet, time, amount | That both are one person |
| --- | --- | --- | --- |
| Everybody, on the chain | yes | yes | no |
| The creator | yes | yes | no |
| Binance | yes, and the name behind it | yes | no |
| The network node (RPC) | yes | yes | not from the address, if you use this page. Perhaps from the timing |
| Nym's entry gateway | no, only that your address uses Nym | no | no |
| The address service (api.ipify.org) | no | no | no. It is asked once through each tunnel and sees two exits of the mixnet |
| We | yes | yes | no. There is no server of ours, the secret stays in your browser |

## Ways to give yourself away
1. **Money.** Coins sent from the verified wallet to the buying wallet connect them for good. Fund the buying wallet from somewhere many people do.
2. **Time.** Join today, buy another day. The test page does both within minutes, which is fine for a test and wrong in earnest.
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
- **OpenFour or Flap.** OpenFour can pause a token and replace modules of running launches, our list and verifier included. Flap's Guardian can upgrade a launcher. We hold no key to either.
- **Semaphore's** circuit and its setup ceremony.
- **Nym**, that not all nodes on your way work together.
- **The page itself.** It is static, has no server and loads nothing from others, and you can run it from the source.

## Limits of the OpenFour door
Tokens can be sent on during the sale, so a person can hold more than they may buy. A seat has room again only when its own wallet sells. There is no deadline, so with too few people the token stays on the curve. A router is one seat for everybody behind it.
