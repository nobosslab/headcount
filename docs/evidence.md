# Evidence on BNB Chain's public test network

Everybody in these launches was played by us, with separate wallets and separate secrets. The proofs and the contracts are real. The BABT is a stand-in that anybody can mint.

## On Flap's own site
- [Our first launch](https://testnet.flap.sh/launcher/0x5942322D32598f0fDeC50DC7b01FFEC8101eB6d1?chain=bnb-testnet), December 22. Flap's page shows its target, factory, creator and creation, not the tickets.
- [A launch by a visit of our page](https://testnet.flap.sh/launcher/0xeBf277BD21d3C57850B15283d610a8AE5310632d?chain=bnb-testnet), December 25, 2026.
- [The form of our launcher](https://testnet.flap.sh/create/launcher?chain=bnb-testnet&factory=0x9b2Eef1071D99e05cEF361C4681CdEd11827aD6B). Flap reads the fields from our factory. The form cannot send them: "This factory requires token or Launcher address generation. Use the project's launch page to create it." Our page `create.html` does that step. The creator signs in an offline file with a key of their own; the page does not connect to a browser wallet.
- [A launch opened there](https://testnet.flap.sh/launcher/0x36Df8A82da5dcB3B99d499300ab7639923323D6f?chain=bnb-testnet), December 24, 2026.

Do it yourself in two to three minutes, without a wallet: https://nobosslab.com/headcount/flap.html. With your own test address and offline signing: https://nobosslab.com/headcount/create.html

## What the buyers received

December 25, 2026. The [fifth ticket](https://nobosslab.com/headcount/#receipt-check) launched our five-seat testnet sale in block 150,592,059. In [block 150,592,069](https://testnet.bscscan.com/block/150592069), the launcher transferred 100,000 test tokens to each of the four non-creator ticket wallets. We played all roles.

| Ticket | Wallet and original purchase | Tokens and receipt |
| --- | --- | ---: |
| 2 | [`0x3625dd8b…fd3b6b`](https://testnet.bscscan.com/tx/0x70481398bd6b9b1da88b3d0b51d45030a744657ef1ca85501e7b199b7f28309c) | [100,000](https://testnet.bscscan.com/tx/0x046d8ac46a7eedec37d92ac4b10b2b33d25dd33afbdbec45eb117fbc8308f90b) |
| 3 | [`0x7bfd36b9…4d35e9`](https://testnet.bscscan.com/tx/0x96f90c683deb1cfbd3bbde8bd01563d38c33be11d3d04df29a8bb2cad312de36) | [100,000](https://testnet.bscscan.com/tx/0xa85069ad586f4ca1db0010ab4e963d53d4a074755b00ed8f24e1efcaa070fa37) |
| 4 | [`0xc7d35c7a…fa1b5f`](https://testnet.bscscan.com/tx/0x9cd80a17c7b225c70ccdc18eb9c6a7eac356f820e9fcef6804cf29e73f40ebf8) | [100,000](https://testnet.bscscan.com/tx/0x9532398e5860ed116cf2dbbb06f5cbcdbfcce199405f4b6915502ad30fa5e11c) |
| 5 | [`0xd630e4ee…240fd3`](https://testnet.bscscan.com/tx/0x556abb1fbf4720dd3871d9b347669111ec7f9cf7f2b7b5d2c0c7ffd64bb539f8) | [100,000](https://testnet.bscscan.com/tx/0x939ebd822d68924054364398449d802eac8df616763453408eec118f9bb0be1e) |

Check the token [0x0b4497…7777](https://testnet.bscscan.com/token/0x0b449735816cf39c766e9f50deffd2dd61327777). For each payout the ERC-20 Transfer event has the [launcher](https://testnet.bscscan.com/address/0xebf277bd21d3c57850b15283d610a8ae5310632d) as sender, the ticket wallet as recipient and 100,000 × 10¹⁸ units. The purchase and payout are separate transactions. These are test tokens with no cash value.

## Shared
| What | Where |
| --- | --- |
| List of people | [`0x207B3ae2eC3f278Bdec42fB8927B14671f412d48`](https://testnet.bscscan.com/address/0x207b3ae2ec3f278bdec42fb8927b14671f412d48), [source](https://repo.sourcify.dev/97/0x207B3ae2eC3f278Bdec42fB8927B14671f412d48), exact match |
| Semaphore verifier | [`0x6e62E4F48D5801B07732cE018c630fd4d6C65414`](https://testnet.bscscan.com/address/0x6e62e4f48d5801b07732ce018c630fd4d6c65414), no source on Sourcify |
| Stand-in for the BABT | [`0x19eF14F57998C93a89400a98858b2A7c9ace4aB6`](https://testnet.bscscan.com/address/0x19ef14f57998c93a89400a98858b2a7c9ace4ab6), no source on Sourcify |
| Twelve people joined | first [0x1ae5dbf2…](https://testnet.bscscan.com/tx/0x1ae5dbf20a7cb242dd37b9efe4ca28217223b143d18703359890075606d7993a), last [0x7f72e52f…](https://testnet.bscscan.com/tx/0x7f72e52f71e64829fecfd905a4976a753a72fb4b68d735852ad0cfa2868f0565) |

Newcomers wait 15 seconds here and leave 0.00001 test BNB. In earnest: an hour and about 0.002 BNB.

## Flap Pool Launch, December 22, 2026
| Step | Where |
| --- | --- |
| Factory | [`0x9b2Eef1071D99e05cEF361C4681CdEd11827aD6B`](https://testnet.bscscan.com/address/0x9b2eef1071d99e05cef361c4681cded11827ad6b), [source](https://repo.sourcify.dev/97/0x9b2Eef1071D99e05cEF361C4681CdEd11827aD6B), exact match |
| The launcher's code, which every launch uses | [`0x80ccE23dBEA15DB1A0e5bf368afA060113646CF1`](https://testnet.bscscan.com/address/0x80cce23dbea15db1a0e5bf368afa060113646cf1), [source](https://repo.sourcify.dev/97/0x80ccE23dBEA15DB1A0e5bf368afA060113646CF1), exact match |
| Launch created through Flap's Portal | [0x3d79aab3…](https://testnet.bscscan.com/tx/0x3d79aab373689df93887ff9f562bff65fc2e094271f64eabaa8fbd36427956f3) |
| Launcher | [`0x5942322D32598f0fDeC50DC7b01FFEC8101eB6d1`](https://testnet.bscscan.com/address/0x5942322D32598f0fDeC50DC7b01FFEC8101eB6d1) |
| List frozen | [0xa5886b2e…](https://testnet.bscscan.com/tx/0xa5886b2effece9dc2b685cbfbd6cd8d5b826189d752f12da725b2d93030df048) |
| Creator, then four people, one ticket each | [0xf5e65b59…](https://testnet.bscscan.com/tx/0xf5e65b59467d5f736cfcd3f38ec839527b06c1cb3608036b12fb1d839c21ef4d) [0x684daed9…](https://testnet.bscscan.com/tx/0x684daed9eba8108197f9667e63947a9b619ef665881f40862ae8bef9d90de446) [0xfb2ec09a…](https://testnet.bscscan.com/tx/0xfb2ec09a375dbf298f09198e98ba0f1dca528fca6dede4c78cf9ffd09646ccae) [0x6d22a711…](https://testnet.bscscan.com/tx/0x6d22a7119984cc9f35358ef0ffe3f39afb55f85524116ff5aeab869621afb7e2) [0xfa7b383b…](https://testnet.bscscan.com/tx/0xfa7b383b5087889b4c603877e8686538019af586ac8eb71ef8dd4ebec413e7b6) |
| The fifth ticket launched the token | [`0xc7a889BA18Db781F962Fe753ca369C7dc79F7777`](https://testnet.bscscan.com/address/0xc7a889BA18Db781F962Fe753ca369C7dc79F7777) |
| Five equal shares paid | [0x89ff22f2…](https://testnet.bscscan.com/tx/0x89ff22f25a2995fc4e858c14a98a3d86d948ba1da9cd2645e06a672338b92974) [0x5c1b4785…](https://testnet.bscscan.com/tx/0x5c1b47855f155b0c051afe4e53e05baab399b2149567220f7dc526e579c65688) [0x19d00c4e…](https://testnet.bscscan.com/tx/0x19d00c4e23ed62038312e3d06ccedfe45301ffecec21f793e46f4e9c3f0b6e92) [0xadf9b7fe…](https://testnet.bscscan.com/tx/0xadf9b7fe6ceddd8bbb80f389801004514ed1cb2430cf8ef04ceaca3b56933109) [0x6a2583bf…](https://testnet.bscscan.com/tx/0x6a2583bfdc8c5afc667c23ce0470211551611e80a94c58e995c5c8cb2b81046c) |

### A visit of the page, December 25, 2026
A script pressed the buttons of `flap.html`, every request went through Nym's mixnet. It cost 0.0062 test BNB, 0.005 of it Flap's fee. The creator and three of the four others were played by the page.

| Step | Where |
| --- | --- |
| Launcher | [`0xeBf277BD21d3C57850B15283d610a8AE5310632d`](https://testnet.bscscan.com/address/0xeBf277BD21d3C57850B15283d610a8AE5310632d) |
| People on the frozen list | 60 |
| The creator, then the four who paid at the same moment | [0x94146348…](https://testnet.bscscan.com/tx/0x9414634821e386dce06309cdde2ea1f53b1ed9004edcd0b19487df9498f3a612) [0x70481398…](https://testnet.bscscan.com/tx/0x70481398bd6b9b1da88b3d0b51d45030a744657ef1ca85501e7b199b7f28309c) [0x96f90c68…](https://testnet.bscscan.com/tx/0x96f90c683deb1cfbd3bbde8bd01563d38c33be11d3d04df29a8bb2cad312de36) [0x9cd80a17…](https://testnet.bscscan.com/tx/0x9cd80a17c7b225c70ccdc18eb9c6a7eac356f820e9fcef6804cf29e73f40ebf8) [0x556abb1f…](https://testnet.bscscan.com/tx/0x556abb1fbf4720dd3871d9b347669111ec7f9cf7f2b7b5d2c0c7ffd64bb539f8) |
| The fifth ticket launched the token | [`0x0b449735816cF39C766E9f50defFd2dd61327777`](https://testnet.bscscan.com/address/0x0b449735816cF39C766E9f50defFd2dd61327777) |

### Three wallets of their own, signed offline, December 27, 2026
The first finished round of the route that [creators](creator.md) and [buyers](buyer.md) use now. **All three people are us**, a script pressed the buttons in three separate browsers. Each had an address funded separately from our test account, each buyer another one for paying. Every signature was made in a browser without a network, and every request to the chain went through Nym's mixnet. The page's gas tap paid nothing.

| Step | Where |
| --- | --- |
| The creator takes a test card and joins the list | [0x1eabd598…](https://testnet.bscscan.com/tx/0x1eabd5986f6517f55edeabc5ee167fb3966f1c696d3be1a959d730a8d294c85f) [0xa68e8d07…](https://testnet.bscscan.com/tx/0xa68e8d072e9065b17bbf7343460ddabd6b9618a9fcec3fd750385c215e05d49d) |
| Launch created through Flap's Portal | [0xffc87bcf…](https://testnet.bscscan.com/tx/0xffc87bcf487016f8cd665b6a03bffb58f78de60f8aebc6b1546854b6b415a174) |
| Launcher | [`0xD6136714eE770bfd204075B3a5b4eF3115A5851E`](https://testnet.bscscan.com/address/0xD6136714eE770bfd204075B3a5b4eF3115A5851E), [on Flap's site](https://testnet.flap.sh/launcher/0xD6136714eE770bfd204075B3a5b4eF3115A5851E?chain=bnb-testnet) |
| Two buyers take a card and join, each from their first wallet | [0x63cd8ca8…](https://testnet.bscscan.com/tx/0x63cd8ca8e9e20b909a41889afe4c6d6638b8bd8c1fcb79d745269aaedbcdc6a5) [0xb2e7c198…](https://testnet.bscscan.com/tx/0xb2e7c198cc0abce8e25ad1dd3a495a9bc2956448cc3414a2834397721c3ee2b2) and [0x3cb41c8d…](https://testnet.bscscan.com/tx/0x3cb41c8d0975add2956b55f0fed070d29bc6bcb410bc0b6c7080f8c1a700f954) [0x26d8ffc4…](https://testnet.bscscan.com/tx/0x26d8ffc4bfb3ae29f73d8d9780aba8f2f79fe44d903bd71bdef419b06103853f) |
| List frozen, creator's ticket | [0x8268da89…](https://testnet.bscscan.com/tx/0x8268da89a0a68c73861a9edb4dfd7d216061f5878e9ec59713aa3e7c0a42cbef) [0x35018257…](https://testnet.bscscan.com/tx/0x35018257591145ba9ef00091d435e422ddcef2d657d19b7f9d9f2076bf623a98) |
| Two buyers pay, each from their second wallet. The third ticket launched the token | [0xb283f154…](https://testnet.bscscan.com/tx/0xb283f1546222e26b5ffe62baf5ccaf9ccdd139e4a61ca86d486caece881c78ee) [0xd89a8636…](https://testnet.bscscan.com/tx/0xd89a863691f5413c08d350939184c346f66435758ad393b16b3063e39a0c01c7), [`0x5eB9A4588F9a8B48613D8e5545bf63ACDA387777`](https://testnet.bscscan.com/address/0x5eB9A4588F9a8B48613D8e5545bf63ACDA387777) |
| Three equal shares paid | [0x989426b5…](https://testnet.bscscan.com/tx/0x989426b540290957a490a49702e9d0376c1f38aabeeaea1cb29b140b7f3deeea) [0xd4134761…](https://testnet.bscscan.com/tx/0xd4134761420e062a5f8fcec399c21c68acdfc8f7fd3007c2c6e788cf513b2f04) [0x26684d02…](https://testnet.bscscan.com/tx/0x26684d025b60a66942a23e72ccad1583ae5656506bca66464064a9a7859410a9) |

One account of ours funded all five wallets one after another, so on the chain anybody can see that they belong together. In earnest each person funds their own.

### A launch that did not fill, and its refunds, December 27, 2026
The first try of the same round, an hour earlier. The third Nym tunnel opened too slowly, the page stopped, and the deadline passed with two of three tickets paid. Also all ours. After the deadline another account of ours called `refund` for both. We checked the two purchases and refunds against the testnet receipts below. For each ticket, the sending wallet and the wallet on the ticket were the same. Each got its 550 test dollars back.

[Check both refunds in your browser](https://nobosslab.com/headcount/#refunds). The sale opened with an 18:39:12 UTC deadline. The creator’s refund was in block 150,967,800 at 18:39:14, the buyer’s in 150,967,810 at 18:39:18. Our browser record links the wallet that joined to the second wallet that paid. On chain anyone can follow the payment and refund for that second wallet. The [reader](../site/refunds.ts) checks the opened deadline, both ticket events, the refund events, all four test-dollar transfers and their block times.

**What happens if someone else pays?** Anyone can request a refund after a round fails. All tickets for one wallet are refunded together to the wallet named in the proof. The contract reads the ticket balance for that wallet, so paying for a friend can send the refund to your friend. See [the launch contract](../src/HeadcountLauncher.sol#L281-L290) and [the test with separate wallets](../test/Headcount.t.sol#L429-L467), where one wallet pays 600 test dollars and the other receives the refund.

| Step | Where |
| --- | --- |
| Launcher | [`0x3FE62ba45956864d41EA0e841E886cb88CA9CAe5`](https://testnet.bscscan.com/address/0x3FE62ba45956864d41EA0e841E886cb88CA9CAe5), three people needed, payment until 18:39:12 UTC |
| List frozen, creator's ticket, one buyer's ticket, 550 test dollars each | [0xce9f0284…](https://testnet.bscscan.com/tx/0xce9f0284f81895d6816d882ec40f6fe7a7ed72537ec0b236c0f2456654ba46dc) [0xd8327b10…](https://testnet.bscscan.com/tx/0xd8327b109467f99a254c987ee51c418d40f49d0b27fb9775a6ec6f07d68f442f) [0x6405f115…](https://testnet.bscscan.com/tx/0x6405f115447c1ed4663e7eaf16df9018ad6e0f823eafd5b4e1cfbb640f36016f) |
| Both tickets back in full, seconds after the deadline | [0x869bf3e7…](https://testnet.bscscan.com/tx/0x869bf3e79738055bd3dd2c19acd3d8c1e379f5f92e79e56405c2d14d61cbad5f) [0x0570d74f…](https://testnet.bscscan.com/tx/0x0570d74f6e3d12890017491c0af880c9fcb851d36082e62eaaefd5072db16d51) |

### A launch opened with a wallet, December 24, 2026
Three clean browsers, scripts pressed the buttons. The creator used `create.html` with a stand-in for a browser wallet, which signs with a key of ours. The two buyers used `seat.html` through Nym's mixnet. The creator paid 0.0052 test BNB, 0.005 of it Flap's fee.

| Step | Where |
| --- | --- |
| Launch created through Flap's Portal | [0x8689e223…](https://testnet.bscscan.com/tx/0x8689e223f2d520b8c348211a894528e866c788c45a034e583d20088bcd33e350) |
| Launcher | [`0x36Df8A82da5dcB3B99d499300ab7639923323D6f`](https://testnet.bscscan.com/address/0x36Df8A82da5dcB3B99d499300ab7639923323D6f) |
| List frozen, 32 people | [0x768697c1…](https://testnet.bscscan.com/tx/0x768697c1082cbbcf35e380f785660ea9526f282a0a6c72dcf699adf1123f9b4e) |
| Creator, then two people, one ticket each | [0x575eeb8d…](https://testnet.bscscan.com/tx/0x575eeb8d6bcbc79b24efc4180245ba1740da604b5019b7b69eccc7a3843909c2) [0xa19ba28c…](https://testnet.bscscan.com/tx/0xa19ba28c0e37242e69f0bbc71f704545980b1a828b213fd3487a2eadea31c211) [0x0b9d6e2e…](https://testnet.bscscan.com/tx/0x0b9d6e2eda592ea72cb858ac772cb45e05ee0000b73e6997cf29b91157b91e23) |
| The third ticket launched the token | [`0xf4bB725D398101002382b38F23CD1A0a961E7777`](https://testnet.bscscan.com/address/0xf4bB725D398101002382b38F23CD1A0a961E7777) |
| Three equal shares paid | [0x70c5a2d5…](https://testnet.bscscan.com/tx/0x70c5a2d5e1e60d25bc8c2178618467dcbedb3efe6d920c361d89bbbe9ed89264) [0xb3511859…](https://testnet.bscscan.com/tx/0xb35118599c464a11b1e39287acd2650a2359e0f98e39247a72c8895a1bccb69c) [0xd3c4b4ca…](https://testnet.bscscan.com/tx/0xd3c4b4ca9afb78c7fbeda441a49921a22bc2adc5fc3eec87d46ad8ee41e59c73) |

## OpenFour, December 22, 2026
On our own copy of OpenFour's contracts, made with their fork kit, because only OpenFour can add a preset to theirs. OpenFour has not reviewed or listed the preset. The owner of the copy's Core and Registry is our account [`0x14B1d3747a36dBBb2fbBF52A719f8Cbf080B6FF8`](https://testnet.bscscan.com/address/0x14B1d3747a36dBBb2fbBF52A719f8Cbf080B6FF8). OpenFour's own parts are the code that OpenFour put on the test network.

Our tests go further. They copy the state of a public network into the test and run inside OpenFour's own contracts:
- **Test network, 41 tests:** OpenFour's Core [`0xd6DAC7815A3B007822E0829bcDB3f193041285Db`](https://testnet.bscscan.com/address/0xd6DAC7815A3B007822E0829bcDB3f193041285Db) and Registry [`0xE5014c0616e528B0ABF7CC120A58032c1FbE7060`](https://testnet.bscscan.com/address/0xE5014c0616e528B0ABF7CC120A58032c1FbE7060), the addresses of their developer kit.
- **Main network, 2 tests:** the official Core and Registry with Binance's real BABT and the addresses of real holders, see [MAINNET-FORK.md](../openfour/MAINNET-FORK.md).

In both the test acts in place of OpenFour's owner to add our preset and to replace the key that signs launches. Nothing of this is sent.

| Step | Where |
| --- | --- |
| Core of our copy | [`0xD403B49Db27648C33d10DD3C8B36644b30A41672`](https://testnet.bscscan.com/address/0xD403B49Db27648C33d10DD3C8B36644b30A41672) |
| Registry of our copy | [`0xfcdeae6D52491A8b5FfF846C235cB1b4bbBa08Ae`](https://testnet.bscscan.com/address/0xfcdeae6D52491A8b5FfF846C235cB1b4bbBa08Ae) |
| PeopleDataModule | [`0x8bc625927eD37953ACa928030E0CAE233c285a11`](https://testnet.bscscan.com/address/0x8bc625927ed37953aca928030e0cae233c285a11), [source](https://repo.sourcify.dev/97/0x8bc625927eD37953ACa928030E0CAE233c285a11), exact match |
| PeopleTradeModule | [`0xCe6C48298Cf62134bae0b41c22A2AC9bF0993DB7`](https://testnet.bscscan.com/address/0xce6c48298cf62134bae0b41c22a2ac9bf0993db7), [source](https://repo.sourcify.dev/97/0xCe6C48298Cf62134bae0b41c22A2AC9bF0993DB7), exact match |
| PeoplePresetValidator | [`0x77Ed39e1D7837ccdDBb7b29266C2Dfde2660a6bE`](https://testnet.bscscan.com/address/0x77ed39e1d7837ccddbb7b29266c2dfde2660a6be), [source](https://repo.sourcify.dev/97/0x77Ed39e1D7837ccdDBb7b29266C2Dfde2660a6bE), exact match |
| Preset 20261224 | [0xeeb45394…](https://testnet.bscscan.com/tx/0xeeb45394b346b2b966131a032aa9a1c13b26813813f10c5ff7740318519d9eb7) |
| Token created | [0xc681dd71…](https://testnet.bscscan.com/tx/0xc681dd71b58a9d63301bfb165e54e30dcacade5b56eea55cede9094daed694f5), [`0x2169D54B5027FEA7C1Ef890183032f2D7e3cB13A`](https://testnet.bscscan.com/address/0x2169D54B5027FEA7C1Ef890183032f2D7e3cB13A) |
| List frozen | [0x8553516c…](https://testnet.bscscan.com/tx/0x8553516cd914d31b2bde212baf2b2fe6e2c6008b9a8123af0d85c69b0ce55447) |
| Creator, then four people | [0x7d336ddd…](https://testnet.bscscan.com/tx/0x7d336ddd8d83c3fe97045489806b9e5601bd28558c372f1b0c63466c1a757c17) [0xcadba2b0…](https://testnet.bscscan.com/tx/0xcadba2b09acdc6a99f8b5870f11b0baf811d8272c83bd8039e6047feef875290) [0x13cb5e9d…](https://testnet.bscscan.com/tx/0x13cb5e9d78cd818f267b5b8e09f0cae0c8623f5654a4ae305b5f370037849f79) [0x23dedca8…](https://testnet.bscscan.com/tx/0x23dedca80f12ec400a31e5819da86c784faf73f70490255f35d0493968aa27b4) [0x793f78e4…](https://testnet.bscscan.com/tx/0x793f78e4c30d36ff116a635d4dc279dfbb92b816042c0c1a0d9f83ffd8cfcb61) |
| The fifth purchase sold it out and moved it to PancakeSwap | [0x793f78e4…](https://testnet.bscscan.com/tx/0x793f78e4c30d36ff116a635d4dc279dfbb92b816042c0c1a0d9f83ffd8cfcb61) |

## The page's gas tap
[`0x0C4B25d51159Bb96ca8b342d7F62F2624028B06f`](https://testnet.bscscan.com/address/0x0C4B25d51159Bb96ca8b342d7F62F2624028B06f). Its key is in the page on purpose. It holds test BNB only. A visit costs 0.0062 on Flap and 0.0014 on OpenFour, after the wallets have given back what they did not need. When it is nearly empty, `flap.html` shows the last finished launch instead.

## Four joined, four paid. Find the visitor
The tap pays the fees of a visitor and of three people the page plays, so on the chain everybody sees which four came together. Which of them is the visitor, we found no way to tell, and a blind guess is right once in four. Two visits of ours, a script pressed the buttons:

| Page | Joined | Paid | Apart |
| --- | --- | --- | --- |
| `flap.html`, December 25, 2026 | [0x22a79954…](https://testnet.bscscan.com/tx/0x22a799542ab3c8ff561a2cc2cf86fb6b92c2ad98db12c8d2ad4a072255b66735) [0xced8b20c…](https://testnet.bscscan.com/tx/0xced8b20cd64d2bbcf65e20c649b89f6e0b4d0e8dc68ad5152d4e106e5efcc9d3) [0x7148f538…](https://testnet.bscscan.com/tx/0x7148f53879273251572d15d4658cc36ffdc43e643ae3847b2f4daad1a6ae1036) [0x91b88ecd…](https://testnet.bscscan.com/tx/0x91b88ecdc0e7b7a0037af6069e0c4d6c20f5751b8df38c52a4a491818d7bafe3) | [0x70481398…](https://testnet.bscscan.com/tx/0x70481398bd6b9b1da88b3d0b51d45030a744657ef1ca85501e7b199b7f28309c) [0x96f90c68…](https://testnet.bscscan.com/tx/0x96f90c683deb1cfbd3bbde8bd01563d38c33be11d3d04df29a8bb2cad312de36) [0x9cd80a17…](https://testnet.bscscan.com/tx/0x9cd80a17c7b225c70ccdc18eb9c6a7eac356f820e9fcef6804cf29e73f40ebf8) [0x556abb1f…](https://testnet.bscscan.com/tx/0x556abb1fbf4720dd3871d9b347669111ec7f9cf7f2b7b5d2c0c7ffd64bb539f8) | 50 seconds |
| `live.html`, December 25, 2026 | [0x8c174fba…](https://testnet.bscscan.com/tx/0x8c174fbaa476ba4bcf291743d7c89c6e9dd34a8123b8aa72eb72383b5c0f4575) [0x97a2a2b5…](https://testnet.bscscan.com/tx/0x97a2a2b5d7743a8945e34c6dd5c7d6b06f365e32982a66478f759f0a9cc546d6) [0xa14b4612…](https://testnet.bscscan.com/tx/0xa14b4612e1aa64eb3ba984cdd3f44d2a6dfd9b7626d6e6c52acdba4987085f22) [0xe913f762…](https://testnet.bscscan.com/tx/0xe913f7629a54744ba5694ef6bd1e75d88e6fff40f504a7fee451807bd774246f) | [0x024c2756…](https://testnet.bscscan.com/tx/0x024c2756ec2e854d57fffbb856887686c5639e2b8724cec651466c85d4aaaac0) [0x147813de…](https://testnet.bscscan.com/tx/0x147813de0dab361fc712248eaced67d57ad8fd35f1bcc0202af1253cd4d93f34) [0x3381cddc…](https://testnet.bscscan.com/tx/0x3381cddc5ac6eb0f549df3f9c82ccc5fcb7b1e213a4748b1020580de12e1fc23) [0xa2502937…](https://testnet.bscscan.com/tx/0xa2502937ca0530f86c497cf70ea87468a47c80f5cda3e2c1244c7a2da2f53084) | 42 seconds |

`node script/outsider.ts` compares the eight wallets of a visit, step by step. In visits of the older page nobody joined beside the visitor, so those can be read from the chain. What is still given away and what to do in earnest: [privacy.md](privacy.md#what-our-demo-gives-away).
