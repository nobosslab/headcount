# Review pack: the Headcount preset for OpenFour

What OpenFour's [developer guide](https://github.com/four-meme-community/openfour-docs/blob/079a45e9c3358c9f357c84f336c7d915c9f0e9fc/docs/developer-guide.md) (sections 17, 18, 19, 21 and 24) asks of a partner before a review. The temporary page the guide asks for is [`review/index.html`](review/index.html).

Read from the source and the chain on December 25, 2026, near block 150,591,000 of BSC testnet. Numbers from the chain are marked with their date where they can change.

| State | |
| --- | --- |
| OpenFour has reviewed or listed it | no |
| Outside audit | none |
| Official Core on the main network | not registered there. Tried on a local fork only, see [MAINNET-FORK.md](MAINNET-FORK.md) |
| Where it runs | BSC testnet, in our own copy of OpenFour's contracts, made with their fork kit |
| Real buyers | none that we know of. We played every person in the launches named here |

[1 The preset](#1-the-preset) · [2 Modules](#2-what-each-module-does) · [3 Tags and versions](#3-keys-tags-versions) · [4 Addresses](#4-addresses-on-bsc-testnet) · [5 Parameters](#5-parameters) · [6 Refused at creation](#6-what-is-refused-at-creation) · [7 Trading](#7-trading-limits-and-the-proof) · [8 Fees](#8-fees) · [9 Migration](#9-migration) · [10 Events](#10-events-for-indexers) · [11 Errors](#11-error-codes) · [12 Rights](#12-trust-and-admin-rights) · [13 Risks](#13-risk-notes) · [14 Tests](#14-tests-and-how-to-repeat-them) · [15 Screens](#15-screens-the-preset-needs) · [16 Checklist](#16-the-guide-point-by-point) · [17 Open](#17-open)

## 1. The preset

A bonding curve that sells out only when enough different people have bought. A buyer proves with a zero-knowledge proof: "I am on the list of people and have no seat in this launch". The proof does not say who. A person here is one Binance Account Bound Token (BABT).

| | |
| --- | --- |
| Name, version | `Headcount`, `1.0.0` |
| Description on chain | "One person, one seat. The curve sells out only when enough different people bought." |
| Preset id on our copy | `20261224` |
| Base | OpenFour's Bonding V1 (`1778027615722`) |
| Author | [No Boss Lab](https://nobosslab.com). Author address on our copy: `0x14B1d3747a36dBBb2fbBF52A719f8Cbf080B6FF8` |
| Source | [github.com/nobosslab/headcount](https://github.com/nobosslab/headcount), commit `5a961dd14dae0bdab6fe11364270215122cdde00`, MIT |
| Built against | openfour-docs commit `079a45e9c3358c9f357c84f336c7d915c9f0e9fc`, Developer Guide 0.0.2, Integration Guide 0.0.6 |
| Compiler | The three contracts: Hardhat, solc 0.8.24, optimizer 200 runs, viaIR, as OpenFour's starter sets it. The list: Foundry, solc 0.8.26, 10,000 runs |

**Composition.** Two slots and the validator are ours. The rest is Bonding V1, unchanged.

| Slot | Tag | Whose |
| --- | --- | --- |
| Token | `token.standard` | OpenFour |
| Token module | `module.token.standard` | OpenFour |
| Vault | `module.vault.standard` | OpenFour |
| Curve | `module.curve.bonding` | OpenFour |
| **Trade** | `module.trade.people` | [PeopleTradeModule](startup/contracts/modules/trade/PeopleTradeModule.sol) |
| Migrate | `module.migrate.pcs_v2` | OpenFour |
| **Custom data** | `module.data.people` | [PeopleDataModule](startup/contracts/modules/data/PeopleDataModule.sol) |
| **Validator** | none, validators carry no tag | [PeoplePresetValidator](startup/contracts/validators/PeoplePresetValidator.sol), asks Bonding V1's validator too |

Outside OpenFour there are two more contracts: the list of people ([PeopleRegistry](../src/PeopleRegistry.sol), ours) and Semaphore's verifier (version 4.14.5, not ours).

## 2. What each module does

| Contract | Interfaces | What Core calls | What it does |
| --- | --- | --- | --- |
| PeopleDataModule | `IOpenFourCustomDataModule`, `IOpenFourModuleSchema`, our `IPeopleData` | `init` once. `afterHook` after every buy and sell. `onMigrate` after migration | Keeps the seats. On a first buy `afterHook` marks the proof as used and seats the wallet. On every buy it adds to what the seat holds, on every sale it takes off. `onMigrate` only checks caller and token, it stores nothing |
| PeopleTradeModule | `IOpenFourTradeModule`, `IOpenFourModuleSchema` | `init` once. `evaluate`, view only | For a buy it hands trader and `proof` to `PeopleDataModule.admission` and returns the room left in the seat as `maxAmount`, or `allowed = false` with `revertData`. It allows every sale. It returns no fee tiers |
| PeoplePresetValidator | `IOpenFourPresetValidator` | `validate` at creation, view only | Checks our two fields, then calls Bonding V1's validator with `customDataParams` emptied |

**Two functions are open to everybody.** `freeze()` fixes the list of people for this launch, once, after the join window. `admission(wallet, proof)` is a view: how much may this wallet still buy, or why not.

**Calls out of OpenFour.** The data module asks the list at `init` (`admitDelay`) and at `freeze` (`snapshot`), Core at `freeze` (`tokens`), and Semaphore's verifier at the first buy of a wallet. It never sends money and holds none.

## 3. Keys, tags, versions

`key = keccak256(tag)`, `tagId = bytes8(key)`. Read from the Registry of our copy.

| | PeopleDataModule | PeopleTradeModule |
| --- | --- | --- |
| Key source and tag | `module.data.people` | `module.trade.people` |
| Registry key | `0x9a0a50b770655a5e13db72928e6bc869435a1789f738fd12cedb36c8b0bdd71b` | `0x9687f0c0f1faf176cbc8efd1faa9170eb569935bfb25bbbd159455344eb0c8a6` |
| `tagId` | `0x9a0a50b770655a5e` | `0x9687f0c0f1faf176` |
| `ModuleKind` | 5, CustomData | 3, Trade |
| Module version | `1.0.0` | `1.0.0` |
| Schema | kind `customData`, version 1, two fields | kind `trade`, version 1, no fields |
| `feeShareBps` | 0 | 0 |

- `encodedTags` of the preset (`encodePresetTags`): `0x01b52489072136df058d7988e142c484c8d4ea8aaaf7bafef8f4412cc23dbe8d049687f0c0f1faf17637d2350f0b6e04f09a0a50b770655a5e`. First byte is tag schema 1.
- OpenFour's interfaces carry no version number of their own. The commit above is the version we built against.
- `name` and `description` of both modules on our copy are just the tag. Proper texts are [open](#17-open).
- On December 22 we pointed the two keys of our copy at three builds, always as `1.0.0`. The guide wants a new version or key when meaning or storage changes. A registration at OpenFour starts with the build named here.

## 4. Addresses on BSC testnet

Sourcify was asked on December 25, 2026. "Exact" means creation code and runtime code both match, metadata included.

**Ours**

| Contract | Address | Sourcify |
| --- | --- | --- |
| PeopleDataModule | [`0x8bc625927eD37953ACa928030E0CAE233c285a11`](https://testnet.bscscan.com/address/0x8bc625927eD37953ACa928030E0CAE233c285a11) | [exact](https://repo.sourcify.dev/97/0x8bc625927eD37953ACa928030E0CAE233c285a11) |
| PeopleTradeModule | [`0xCe6C48298Cf62134bae0b41c22A2AC9bF0993DB7`](https://testnet.bscscan.com/address/0xCe6C48298Cf62134bae0b41c22A2AC9bF0993DB7) | [exact](https://repo.sourcify.dev/97/0xCe6C48298Cf62134bae0b41c22A2AC9bF0993DB7) |
| PeoplePresetValidator | [`0x77Ed39e1D7837ccdDBb7b29266C2Dfde2660a6bE`](https://testnet.bscscan.com/address/0x77Ed39e1D7837ccdDBb7b29266C2Dfde2660a6bE) | [exact](https://repo.sourcify.dev/97/0x77Ed39e1D7837ccdDBb7b29266C2Dfde2660a6bE) |
| PeopleRegistry, the list | [`0x207B3ae2eC3f278Bdec42fB8927B14671f412d48`](https://testnet.bscscan.com/address/0x207B3ae2eC3f278Bdec42fB8927B14671f412d48) | [exact](https://repo.sourcify.dev/97/0x207B3ae2eC3f278Bdec42fB8927B14671f412d48) |

**Used by ours, not verified on Sourcify**

| Contract | Address | What to know |
| --- | --- | --- |
| Semaphore verifier | [`0x6e62E4F48D5801B07732cE018c630fd4d6C65414`](https://testnet.bscscan.com/address/0x6e62E4F48D5801B07732cE018c630fd4d6C65414) | Not verified. We compared: its code is byte for byte what `@semaphore-protocol/contracts` 4.14.5 compiles to with solc 0.8.26 and 10,000 runs |
| Poseidon hash library | [`0xD40D8e379467d3B65A3C2CE88F6BCd9F7a4986E7`](https://testnet.bscscan.com/address/0xd40d8e379467d3b65a3c2ce88f6bcd9f7a4986e7) | Not verified. We compared: the same code as PoseidonT3 of `poseidon-solidity`, but for its own address |
| Test card in place of the BABT | [`0x19eF14F57998C93a89400a98858b2A7c9ace4aB6`](https://testnet.bscscan.com/address/0x19eF14F57998C93a89400a98858b2A7c9ace4aB6) | Not verified. Anybody can mint one |
| Test dollar, quote asset | [`0x190C989D5665a0e404B444b53CAE9AbCfb600157`](https://testnet.bscscan.com/address/0x190C989D5665a0e404B444b53CAE9AbCfb600157) | Not verified, not ours. Anybody can mint |

**Our copy of OpenFour's contracts.** None of these is verified on Sourcify. Each proxy runs the same implementation as OpenFour's own proxy on the test network, and the four reused modules, the token implementation and the Bonding validator are the same addresses. Compared on December 25.

| Contract | Address |
| --- | --- |
| Registry of our copy | [`0xfcdeae6D52491A8b5FfF846C235cB1b4bbBa08Ae`](https://testnet.bscscan.com/address/0xfcdeae6D52491A8b5FfF846C235cB1b4bbBa08Ae) |
| Core | [`0xD403B49Db27648C33d10DD3C8B36644b30A41672`](https://testnet.bscscan.com/address/0xD403B49Db27648C33d10DD3C8B36644b30A41672) |
| FeeRouter | [`0x1cC415F3e32BC0F3fBD0257f8f2FcCD9FcEd18c8`](https://testnet.bscscan.com/address/0x1cC415F3e32BC0F3fBD0257f8f2FcCD9FcEd18c8) |
| Tools | [`0x6D3E2AE2c619e95d2D32783D4De5122E55a98dFc`](https://testnet.bscscan.com/address/0x6D3E2AE2c619e95d2D32783D4De5122E55a98dFc) |
| CreateDeployer | [`0x95E312c08CC9D7bA29d8CA87110862449194DB14`](https://testnet.bscscan.com/address/0x95E312c08CC9D7bA29d8CA87110862449194DB14) |
| Beacon of PeopleDataModule | [`0x2Da60E420D776Ad64660EeD9292e63e53C8f07e6`](https://testnet.bscscan.com/address/0x2Da60E420D776Ad64660EeD9292e63e53C8f07e6) |
| Beacon of PeopleTradeModule | [`0xfB395676968c950EeF3DA6eF4b0FfD5B9a839060`](https://testnet.bscscan.com/address/0xfB395676968c950EeF3DA6eF4b0FfD5B9a839060) |
| Bonding V1's validator, OpenFour's | [`0xD8590b6914d4D60FcCfe08A2087B9A3d3F2d6A70`](https://testnet.bscscan.com/address/0xD8590b6914d4D60FcCfe08A2087B9A3d3F2d6A70) |

All implementations and beacons of OpenFour's parts: [deployment.json](deployment.json). Two older presets on our copy, `20261222` and `20261223`, still accept new launches. They are superseded, please look at `20261224` only.

**One whole launch, December 22, 2026.** Token [`0x2169D54B5027FEA7C1Ef890183032f2D7e3cB13A`](https://testnet.bscscan.com/address/0x2169D54B5027FEA7C1Ef890183032f2D7e3cB13A), five people needed, twelve on the frozen list, 800 million tokens for 2,000 test dollars.

| Step | Transaction | Paid | Gas |
| --- | --- | --- | --- |
| Preset registered | [0xeeb45394…](https://testnet.bscscan.com/tx/0xeeb45394b346b2b966131a032aa9a1c13b26813813f10c5ff7740318519d9eb7) | | 527,445 |
| Token created | [0xc681dd71…](https://testnet.bscscan.com/tx/0xc681dd71b58a9d63301bfb165e54e30dcacade5b56eea55cede9094daed694f5) | | 3,460,085 |
| List frozen | [0x8553516c…](https://testnet.bscscan.com/tx/0x8553516cd914d31b2bde212baf2b2fe6e2c6008b9a8123af0d85c69b0ce55447) | | 231,932 |
| Seat 1, the creator | [0x7d336ddd…](https://testnet.bscscan.com/tx/0x7d336ddd8d83c3fe97045489806b9e5601bd28558c372f1b0c63466c1a757c17) | 121.10 | 891,282 |
| Seat 2 | [0xcadba2b0…](https://testnet.bscscan.com/tx/0xcadba2b09acdc6a99f8b5870f11b0baf811d8272c83bd8039e6047feef875290) | 172.50 | 793,350 |
| Seat 3 | [0x13cb5e9d…](https://testnet.bscscan.com/tx/0x13cb5e9d78cd818f267b5b8e09f0cae0c8623f5654a4ae305b5f370037849f79) | 265.44 | 793,338 |
| Seat 4 | [0x23dedca8…](https://testnet.bscscan.com/tx/0x23dedca80f12ec400a31e5819da86c784faf73f70490255f35d0493968aa27b4) | 461.16 | 793,350 |
| Seat 5, sells out and migrates | [0x793f78e4…](https://testnet.bscscan.com/tx/0x793f78e4c30d36ff116a635d4dc279dfbb92b816042c0c1a0d9f83ffd8cfcb61) | 999.80 | 3,076,159 |

## 5. Parameters

**Constructors.** Set once by whoever deploys, not by a creator.

| Contract | Parameter | Checked in the contract | On testnet | Meant for the main network |
| --- | --- | --- | --- | --- |
| PeopleDataModule | `registry_`, the list | has code | our list | a new list on the real BABT |
| | `verifier_`, Semaphore | has code | see above | not deployed yet |
| PeopleTradeModule | none | | | |
| PeoplePresetValidator | `bonding_`, the validator asked second | has code | Bonding V1's | Bonding V1's |
| PeopleRegistry | `babt_` | not zero. Code is **not** checked | the test card | `0x2B09d47D550061f995A3b5C6F0Fd58005215D7c8` |
| | `admitDelay_`, seconds a newcomer waits | no limit | 15 | 3600 |
| | `deposit_`, BNB left when joining | no limit | 0.00001 | 0.002 |

**What a creator fills in.** `customDataParams = abi.encode((uint256 people, uint256 joinSeconds))`, 64 bytes. `tradeParams` is empty.

| Field | Meaning | Allowed | Default in the schema |
| --- | --- | --- | --- |
| `people` | different people needed before the curve can sell out | 3 up to `saleAmount` / 2 tokens | 100 |
| `joinSeconds` | how long nobody can freeze the list, so newcomers can still join | 0, or from twice the list's `admitDelay` up to 2,592,000 (30 days) | 86,400 (one day) |

**What the schema cannot say.** A front end has to add this:
- `people` has no `maxValue` in the schema. The limit depends on `saleAmount`.
- `joinSeconds` has `minValue` 0, yet 1 up to twice the waiting time minus one second is refused. The hint speaks of two hours, which holds for a list with a wait of one hour. On testnet the wait is 15 seconds, so 30 is the smallest value there.
- The list must hold at least 2 x `people` when it is frozen. Nothing checks that at creation. Show the current number (`people()` of the list) next to the field.
- `presaleQuote` must be 0. The creator cannot buy while creating the token, because the list is not frozen yet.

**Fixed in the code.** At least 3 people. The list is at least twice as long as the people needed. The first seat is kept for the creator for one day after the freeze. A seat holds `cap = saleAmount / people`, rounded up.

## 6. What is refused at creation

We asked the deployed validator and the Core of our copy on December 25, with read-only calls. Nothing was sent.

**By PeoplePresetValidator, first**

| Refused | Answer |
| --- | --- |
| `tradeParams` not empty | `PeopleValidator: tradeParams not empty` |
| `customDataParams` not exactly 64 bytes | `PeopleValidator: bad customDataParams` |
| `people` below 3 or above `saleAmount` / 2 tokens | `PeopleValidator: bad people` |
| `joinSeconds` above 30 days | `PeopleValidator: join window too long` |

Why two tokens a seat: the vault calls itself sold out when one token is left. With one token a seat, all people but one would be enough.

**By Bonding V1's validator, second.** These are OpenFour's rules. We hand its answer on unchanged.

| Refused | Answer |
| --- | --- |
| empty name, empty symbol | `Validator: empty name`, `Validator: empty symbol` |
| `maxSupply` 0, `raiseAmount` 0 | `Validator: zero maxSupply`, `Validator: zero raiseAmount` |
| `saleAmount` above `maxSupply` | `Validator: sale exceeds maxSupply` |
| `saleAmount` out of range | `Validator: initial sale out of range`. On testnet 100,000 to 100 billion tokens pass. **On the main network the same call takes 1,000 to 1 billion** |

**Later in the same transaction**

| Refused by | What | Answer |
| --- | --- | --- |
| PeopleDataModule | `joinSeconds` between 1 and twice the wait | `People: join window too short` |
| OpenFour's curve | half of the supply or less for sale, or all of it. Eight values from 51% to 99% passed | `BondingCurve: invalid sale ratio` |
| OpenFour's migrate module | `migrateParams` not empty | `BondingMigrate: params not empty` |
| OpenFour's vault and curve | a stray byte in `vaultParams` or `curveParams` | no text |
| OpenFour's vault | quote asset zero | `Vault: quote must be ERC20` |
| Core, asking our trade module | `presaleQuote` above 0 | `CoreErrTradeRejected()` |

**Not refused by anybody in this chain:** a quote address without code, and a symbol longer than the 8 characters of OpenFour's base form. We suppose OpenFour's signing service looks at that.

## 7. Trading limits and the proof

| Who | Can buy | Needs |
| --- | --- | --- |
| Anybody, before the freeze | nothing | |
| The creator's wallet, after the freeze | up to `cap` | a proof at its first buy |
| Other wallets, until the creator has bought, one day at most | nothing | |
| Other wallets, then | up to `cap` | a proof at the first buy of each wallet, none later |
| Any holder | sells any time, seat or not, unless OpenFour pauses the token | no proof |

`minAmount` is 0. `maxAmount` is what the seat has left. `buyByBudget` works and stops at the edge of the seat. Selling from the seat's own wallet makes room again, selling from another wallet does not.

**The `proof` field:** `abi.encode(uint256 nullifier, uint256[8] points)`, exactly 288 bytes, a Semaphore v4 proof with

| Input | Value |
| --- | --- |
| message | the address that calls Core, as a number |
| scope | the token address, as a number |
| root, depth | `root()` and `depth()` of the data module, fixed at the freeze |
| list | `entriesBetween(0, n)` of the list, as it was at the freeze |

The proof is made on the buyer's device. It needs the circuit files of that depth, about 3.7 to 4.2 MB for lists of 9 to 1,024 people. The verifier takes depths up to 32.

## 8. Fees

None of our contracts takes a fee. The trade module returns no fee tiers, and `feeShareBps` of both modules is 0. What is charged is OpenFour's. Seen on our copy, in the launch above and in one with another creator ([0x72be8f3a…](https://testnet.bscscan.com/tx/0x72be8f3a74f5dccbc62c934b0c4fda448c2924ba82e0e13815b2e8d820b39e45)):

| Fee | Rate | Goes to |
| --- | --- | --- |
| Protocol, each trade | 0.5% of the curve price, on top when buying, taken off when selling | the treasury, at once (`FeeAssigned` kind 1) |
| Developer pool, each trade | 0.5%, the same way | the preset's author, to be claimed from the FeeRouter |
| At migration | 1% of what was raised | the treasury (kind 4) |
| At migration | 1% of what was raised | the token's creator (kind 5) |
| Tax | none, `token.standard` has none | |
| Anti-sniper | only if the creator switches it on. We never traded with it | stays in the vault, says the integration guide |

On our copy treasury and author are our own test account. On the main network `previewDistribution` answers 1% a trade for Bonding V1 as well (December 25).

**Outside OpenFour:** joining the list costs a deposit, 0.00001 test BNB here, 0.002 BNB meant for the main network. Whoever leaves gets all of it back. If the BABT behind an entry is gone, anybody may remove the entry: half goes to whoever does it, half is burned. Nothing goes to us.

## 9. Migration

Unchanged from Bonding V1. When the curve has sold out, Core migrates in the same transaction. The launch above went from phase 1 (Trading) through 5 and 2 to 3 (Migrated).

- **Target:** PancakeSwap V2. `migrateTagId` `0x37d2350f0b6e04f0`, `migratedDataVersion` 1, `encodedMigratedData = abi.encode(address pair)`.
- **Example:** pair [`0x0fF852877602120de0D10AD8De79741799521A90`](https://testnet.bscscan.com/address/0x0fF852877602120de0D10AD8De79741799521A90), 1,960 test dollars and 200 million tokens. All LP tokens lie at `0x…dEaD`, but for the 1,000 units that PancakeSwap itself locks.
- **On the main network** Bonding V1 names another migrate module, `MIGRATE_BONDING_PCS_V2_OR_SIH`. Our fork test ran with that one, with BNB as quote asset, and ended in PancakeSwap V2. The path for 4Stock quotes is untried.
- If the migration fails, the last buy fails with it. The token stays in Trading and holders can sell (`test_ok_failedMigrationLeavesSellingOpen`).

## 10. Events for indexers

- **Recognize the preset** by the last 8 bytes of `TokenCreated.encodedTags`: `0x9a0a50b770655a5e`. The data module of the token is `customData` in the same event.
- **Count people** with `Seated`, or read `people()` and `peopleNeeded()`. Do not count traders in `TradeExecuted`, those are wallets.
- `people()` counts everybody who ever took a seat. It never goes down, not even when somebody sells everything. Write "5 people have bought", not "5 people hold".

| Event | From | `topic0` |
| --- | --- | --- |
| `Frozen(uint256 root, uint256 depth, uint256 peopleOnList, uint256 cap)` | data module | `0x28b1bb5a107d13c9c3ba1ceb18a313cbb911ae50c8706ac3ad0bd8aba8540d08` |
| `Seated(uint256 indexed number, address indexed wallet, uint256 nullifier, bool isCreator)` | data module | `0x5e43de010eba768448102c09dd82c735b7bd709665cfe0fda1517c8f855d481d` |
| `Requested(uint256 indexed tokenId, bytes32 seal, uint256 admitFrom)` | list | `0xdb87a13ef8feef4e3e6f0c227219d564e3c6938d92140ae20dd448eaff7c5e4a` |
| `Joined(uint256 indexed tokenId, uint256 indexed index, uint256 commitment, uint256 root)` | list | `0x37ddb8e3c3501798d0b5e03f86489e95c320157ca0872ac1764d843e0403ea2d` |
| `Evicted(uint256 indexed tokenId, uint256 commitment, uint256 root)` | list, also when somebody leaves | `0x6c22607fcb3b8e8d25b35fd3a16ca8662698fcd09eb6d2f49f3bdd46e4927e59` |
| `DepositPaid(uint256 indexed tokenId, address indexed to, uint256 amount)` | list | `0x0ab25ea2b2e5b35643aad63eb6201c5da140c2c8152b126272a85b2b9efd6122` |

Public nodes keep few old logs. The list can be read without them, with `entriesBetween`.

## 11. Error codes

**Ask first.** The Core on the test network answers every refusal of a trade module with `CoreErrTradeRejected()` (`0x57896ebc`). The official Core on the main network passes our own error on, as the guide describes. So a page should call `admission(wallet, proof)` before every buy: it returns the room and, if that is 0, the error below.

**When buying** (PeopleDataModule, one from PeopleTradeModule)

| Error | Selector | For the buyer | For the front end |
| --- | --- | --- | --- |
| `PeopleNotFrozen(uint256 joinDeadline)` | `0xfb26ff2f` | Buying has not started, the list is still open | Show the time. If it has passed, offer the button for `freeze()`. The same error comes when `freeze()` is called too early |
| `PeopleCreatorFirst(address creator)` | `0x35d19ad1` | The first seat belongs to the creator, for one day | Show `frozenAt()` plus one day |
| `PeopleProofMissing()` | `0x7722994c` | This wallet has no seat yet and sent no proof | Make a proof. Also comes when `proof` is not 288 bytes |
| `PeopleInvalidProof()` | `0x176d6c81` | The proof does not fit this wallet, this token or this list | Rebuild the list of the freeze, compare its root with `root()`, make the proof anew for the wallet that pays |
| `PeopleAlreadySeated(uint256 nullifier)` | `0x63c0b98a` | You already have a seat here, with another wallet | Send the person back to the wallet that sat first. Look for the nullifier among the `Seated` events before you ask: the question itself shows the node that both wallets are one person |
| `PeopleSeatFull(address wallet, uint256 cap)` | `0x5a9560e0` | Your seat is full | Show the cap. Selling from this wallet makes room |
| `PeopleMissingCustomData(address token)` | `0x6273d19c` | This token is set up wrongly | Block buying, tell OpenFour. Cannot happen with this preset as registered |

**When freezing** (PeopleDataModule)

| Error | Selector | Meaning |
| --- | --- | --- |
| `PeopleListTooShort(uint256 onList, uint256 needed)` | `0xea9f7954` | Too few people on the list. Show both numbers and the way to join. Nobody can buy until it is long enough |
| `PeopleAlreadyFrozen()` | `0xdcfd43d0` | Somebody was faster. Read the state again and go on |

**When joining** (PeopleRegistry)

| Error | Selector | Meaning |
| --- | --- | --- |
| `AlreadyJoined(uint256 tokenId)` | `0xf1564eca` | This BABT is on the list already |
| `WrongDeposit(uint256 needed)` | `0xc71ced64` | Send exactly `needed`. It is 0 when somebody asks a second time before `admit` |
| `NoRequest(uint256 tokenId)` | `0x9e38735c` | `admit` without a `join` before it, or already admitted |
| `TooEarly(uint256 admitFrom)` | `0x2a35a324` | The wait is not over, show the time |
| `WrongSeal(bytes32 seal)` | `0xa38677bd` | The entry does not fit what was sealed. The secret is another one: join again |
| `TokenGone(uint256 tokenId)` | `0x68f2925b` | The BABT was revoked or burned while waiting |
| `StillValid(uint256 tokenId)` | `0x6dc19110` | `evict` on somebody whose BABT is alive |
| `NotOnTheList(uint256 tokenId)` | `0xe353d440` | `evict` or `leave` without an entry |
| `ZeroAddress()`, `PaymentFailed()` | `0xd92e233d`, `0xf499da20` | No receiver given, or the receiver refused the deposit |
| `WrongSiblingNodes()` | `0x3fa930c6` | Somebody changed the list in between. Work out the siblings again and resend |
| `LeafAlreadyExists()`, `LeafCannotBeZero()`, `LeafGreaterThanSnarkScalarField()` | `0x258a195a`, `0x29691be2`, `0xc380a82e` | The entry is a copy or no valid Semaphore commitment |

A wallet without a BABT gets Binance's own text from `join`: `The wallet has not attested any SBT`.

**Core errors a buyer of this preset can meet:** `CoreErrTradeMax()` (`0xf6c76ebb`), more than the seat has left, use the room from `admission`. `CoreErrBadPhase()` (`0xc4e60bf5`), the token has moved to PancakeSwap. `CoreErrTokenPaused()` (`0x8719135f`), OpenFour paused it, selling included.

**Texts, not codes.** Wrong setups are refused with `require` texts that start with `People:`, `PeopleTrade:` or `PeopleValidator:`. A creator sees those of section 6. The others (`only fourCore`, `wrong token`, `zero address`, `no code`, `params not empty`, `too few people`, `Core.tokens failed`, `unknown token`) mean a wrong caller or a wrong registration.

## 12. Trust and admin rights

**Our contracts have no owner.** No pause, no upgrade function, no list of admins, no way for us to take money out. That holds for the two modules, the validator and the list. Changing something means deploying anew.

| Who | Can | Cannot |
| --- | --- | --- |
| OpenFour, on its own contracts | Upgrade Core and the other proxies. Point a module key at new code: **that changes running launches at once, our list and verifier included** (`test_finding_openFourCanReplaceListAndVerifierOfARunningLaunch`). Pause a token, selling too. Switch the preset off. Sign or not sign a launch | Learn from a proof who bought |
| We, on the test copy | All of the above. One account, `0x14B1d3747a36dBBb2fbBF52A719f8Cbf080B6FF8`, owns Registry, Core, FeeRouter, Tools and CreateDeployer of the copy | Nothing on OpenFour's own contracts |
| Anybody, on the test copy | Create launches: the signing key `0x0C4B25d51159Bb96ca8b342d7F62F2624028B06f` is public on purpose, so our demo needs no server | |
| Binance | Give and revoke BABTs. Change the BABT contract, it is a proxy | See from our contracts who bought |
| A creator | Choose `people` and `joinSeconds`. Has the first seat for a day | Change them later, stop buying or selling, take money out |
| Anybody | Call `freeze()` after the join window. Call `migrate`, which does nothing before the end. Remove list entries whose BABT is gone | Add somebody without a BABT |

Not ours and trusted: Semaphore's circuit and its setup ceremony. OpenFour's Core, Registry, FeeRouter and CreateDeployer are closed source, we know them by their behaviour only.

## 13. Risk notes

**Counting people**
- One BABT is one verified Binance account. Accounts can be bought or rented. We have no answer to that.
- A holder can burn a BABT, Binance can revoke it, and the user can get a new one with another number. Then the old entry should be removed. If nobody does so within the newcomer's hour, that human counts once more. In a test one human fills all three seats this way (`test_finding_oneHumanWithRenewedCardsGraduatesAlone`). Each renewal costs at least half a deposit.
- A list that is frozen stays frozen. Whoever loses the BABT afterwards still has a place in that launch.
- Today's BABT contract has no transfer function. It is a proxy, so a new version could move tokens. An entry belongs to the number of the BABT: a new holder of that number could take the entry off the list and get the deposit. If `ownerOf` ever failed for living tokens, everybody could be removed.
- The creator's wallet needs a proof, but it need not be the creator's own. With a friend's proof the creator can sit in public and sit once more in secret (`test_finding_aFriendSeatsTheCreatorAndTheCreatorSitsDownQuietly`).
- A router or any contract that buys for others is one seat for everybody behind it.

**The sale**
- Equal amount, not equal price. The curve rises: in the launch above the first seat cost 121.10 and the fifth 999.80 for the same number of tokens.
- The limit is on buying, not on holding. Tokens can be sent on during the sale.
- There is no deadline and no refund. With too few people the token stays on the curve, and holders can sell back at the curve's price.
- A sale can be blocked for good. Whoever buys a full seat, sends the tokens to another wallet and sells there leaves the seat full and the tokens unsold. If so many do it that fewer than `people` usable places on the frozen list remain, nobody can finish. With a list twice as long as needed that takes more than half of the list (`test_finding_sellingFromAnotherWalletBurnsSeatsUntilNobodyCanFinish`).
- The list stays open until somebody calls `freeze()`. People can join until that moment, and whoever calls it chooses the moment.
- With `joinSeconds` 0 anybody can freeze right after the creation. Newcomers then have no time to join.

**Privacy**
- Public: which wallets are on the list, and for each buy the wallet, the time and the amount. Hidden: which person of the frozen list bought.
- The proof hides a buyer among the frozen list, no more. For a launch of three people that can be a list of six.
- Payments give people away: one wallet that pays for the verified wallet and the buying wallet connects them. So do joining and buying within minutes, and a node that sees both from one internet address.
- Whoever gets the secret of an entry can find the seats taken with it, past ones too.
- More, with what our own demo gives away: [privacy.md](../docs/privacy.md).

**Nodes and gas**
- A node can lag a block behind. Right after the freeze, `admission` may still say `PeopleNotFrozen`, and the list may miss entries. Ask again before you show a refusal, and compare the root of the rebuilt list with `root()`.
- Gas on testnet, measured: `join` 75,901. `admit` 192,432 to 233,060. Creation 3.46 million. `freeze` 231,932. First buy of a wallet 0.79 to 0.89 million, because the proof is checked. A later buy below 250,000. The last buy, which also opens the PancakeSwap pool, 3.08 million: set its limit high enough.

## 14. Tests and how to repeat them

| Tests | What they show |
| --- | --- |
| 41 Foundry tests: [People.t.sol](test/People.t.sol) 17, [Review.t.sol](test/Review.t.sol) 24 | On a fork of the test network, inside **OpenFour's own** Core and Registry, with real Semaphore proofs |
| 2 Foundry tests: [MainnetFork.t.sol](test/MainnetFork.t.sol) | On a fork of the main network at block 141,230,000, inside the official Core, with the real BABT and the addresses of real holders, who took no part |
| 38 Hardhat tests: [People.modules.test.js](startup/test/People.modules.test.js) | The three contracts alone, with the starter's compiler settings |

In the Foundry tests the test acts as OpenFour's owner, to register the preset and to replace the signing key. In `Review.t.sol`, `test_ok_*` are attacks that failed, `test_fixed_*` were faults, and `test_finding_*` show limits that remain. All are named in section 13.

Once, with Node 22.18 or later, Bun and git:

```bash
git clone https://github.com/nobosslab/headcount && cd headcount && bun install
git clone --depth 1 --branch v1.9.7 https://github.com/foundry-rs/forge-std lib/forge-std
script/openfour-kit.sh   # fetches OpenFour's kit, pinned to the commit above
```

Then one command for the 41:

```bash
BSC_TESTNET_RPC_URL=https://bsc-testnet-rpc.publicnode.com FOUNDRY_PROFILE=openfour npx forge test --fuzz-runs 4
```

The other two groups:

```bash
BSC_ARCHIVE_RPC_URL=https://bsc-mainnet.public.blastapi.io FOUNDRY_PROFILE=openfour npx forge test --threads 1 --match-contract MainnetForkTest
(cd openfour/startup && npx hardhat test test/People.modules.test.js)
```

`npx forge` ends with exit code 0 even when a test failed, so read its last line. Nothing is sent to any network.

**Not tested:** the anti-sniper switch in a trade, 4Stock quotes, quote assets with other than 18 decimals, buying with BNB through OpenFour's ZapRouter, lists of more than 1,024 people.

## 15. Screens the preset needs

The shared create, buy and sell pages are not enough. [`review/index.html`](review/index.html) shows the flow with our real preset, in the style of `developer/frontend-style`. It only reads. A page that really does these steps on the test network, without a wallet: [nobosslab.com/headcount/live.html](https://nobosslab.com/headcount/live.html).

1. **Create:** two more fields, the limits of section 5, the current length of the list, no presale field.
2. **Join the list:** seal, deposit, wait, admit. A contract outside OpenFour.
3. **Waiting:** the end of the join window, people on the list against people needed, a button for `freeze()`.
4. **Take a seat:** make the proof on the device, ask `admission`, buy with the `proof` field.
5. **Counter:** seats taken of seats needed.

The secret of a list entry has to be kept from joining to buying, which can be days. Our demo keeps it in the browser. A wallet signature could derive it again. For production this needs a decision.

## 16. The guide, point by point

| Section | Asked | Here |
| --- | --- | --- |
| 17 | Contract code, purpose, schema, tag, version, author, composition | 1, 2, 3, 5 |
| 17 | Metadata: name, description | **Open**, both are the tag |
| 17 | Audit material | **Open**, no audit |
| 17 | Test material | 14 |
| 18 | Composition, mechanic, limits, validator rules, migration target, risk notes | 1, 2, 5, 6, 9, 13 |
| 18 | Temporary page in OpenFour's style | `review/index.html`, with a link to a working demo |
| 19 | Validator for what crosses modules | 6 |
| 20 | Copied preset file for `scripts/register.js`. The starter adds a pack from `pack-submit.js` | **Open.** We registered with [our own script](../script/openfour.ts), so neither file exists |
| 24 | Name, description, version, composition, tags, schema | 1, 3, 5 |
| 24 | Trading limits, fees | 7, 8 |
| 24 | Migration target and how to decode it | 9 |
| 24 | Events, error codes | 10, 11 |
| 24 | Audit status | none, see 17 |

**Security checklist, section 21**

| Rule | |
| --- | --- |
| `init` once, addresses not zero, raw params and version kept, stable descriptor, schema in the order of `Params` | yes, both modules |
| Context token equals the bound token | yes, in `evaluate`, `afterHook` and `onMigrate` |
| State written only by Core | yes, **but for `freeze()`**, which anybody may call once |
| Ordinary refusal returns `allowed = false` with `revertData` | yes. `evaluate` reverts only for a wrong token |
| Trade is view only, fees have a limit and a receiver | yes, there are no fees |
| Hooks only by Core, with a check of the token | yes |
| Hooks record facts and do not decide | **not quite.** `afterHook` checks nullifier and cap again and reverts, as a second lock. The decision before the trade is `admission`, a view in the data module that the trade module reads |
| Validator covers what crosses modules | yes, except the length of the list, which is only known at the freeze |

## 17. Open

- **No outside audit.** Three reviews by other AI agents of ours found faults that are fixed and limits that are listed. That is not an audit, and there is no report in the format of OpenFour's `audit.md`.
- **Not in the official Core.** Neither module key is registered on OpenFour's Registry, on the main network or on the test network (read on December 25).
- **No list on the main network.** It has to be deployed, with the verifier, and people have to join it before a first launch. For 100 people it needs 200.
- `name` and `description` for the two modules, a preset file for `register.js`, a submit pack from `pack-submit.js`.
- The untested points at the end of section 14.
- Source of the Semaphore verifier, the hash library and the test card on Sourcify.

**Questions to OpenFour**
1. Which is intended, our own error or `CoreErrTradeRejected()`? The two Cores differ.
2. Would your page call the list contract, so that people can join there?
3. What does `feeShareBps` of a module do? The guide names the preset's author as receiver of the developer pool. We left it at 0.
4. Is it right that a new version of a module changes running launches? For a list of people that matters more than for a price.
