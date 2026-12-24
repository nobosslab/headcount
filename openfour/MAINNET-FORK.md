# Our preset in OpenFour's official Core, with real BABT holders

December 24, 2026. A test on a local fork of BNB Chain's main network. Nothing was sent to any network.

```bash
BSC_ARCHIVE_RPC_URL=https://bsc-mainnet.public.blastapi.io FOUNDRY_PROFILE=openfour npx forge test --threads 1 --match-contract MainnetForkTest
```

Result: 2 of 2 tests pass, about 40 seconds ([`test/MainnetFork.t.sol`](test/MainnetFork.t.sol)). The node must keep old state. Without the variable the tests are skipped.

| What | Where |
| --- | --- |
| Block | 141230000, December 24, 2026, 14:08:32 UTC |
| Official Core, from [OpenFour's integration guide](https://github.com/four-meme-community/openfour-docs/blob/079a45e9c3358c9f357c84f336c7d915c9f0e9fc/docs/integration-guide.md#2-address-discovery) | [`0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3`](https://bscscan.com/address/0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3) |
| Official Registry, same guide. It names the same Core on chain | [`0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94`](https://bscscan.com/address/0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94) |
| Code behind Core at that block, there since December 17 | [`0x7EEfCa3BBE5a91eb3551ec3B64432e6b21EF9F75`](https://bscscan.com/address/0x7EEfCa3BBE5a91eb3551ec3B64432e6b21EF9F75) |
| Binance's BABT, from [Binance's documentation](https://developers.binance.com/docs/babt/apis-spec) | [`0x2B09d47D550061f995A3b5C6F0Fd58005215D7c8`](https://bscscan.com/address/0x2B09d47D550061f995A3b5C6F0Fd58005215D7c8) |

**What passed**
- Our preset, OpenFour's Bonding V1 with our two modules and our validator, creates a token through the official Core.
- The holders of BABT 1, 3, 4, 5, 6 and 7 join the list. A wallet without a BABT cannot. The list freezes.
- The creator and a second person buy with real Semaphore proofs. Refused: the second person from another wallet, a listed holder without a proof, a copied proof, any purchase before the freeze, more than one seat holds.
- Selling works without a proof. Two people cannot sell the token out. The third does, and Core moves it to PancakeSwap in the same transaction: 17.64 BNB and 200 million tokens in the pool.
- The second test: nobody but OpenFour can add a preset or sign a creation.

**What the official Core does differently.** In this flow it refused nothing that our own copy allowed. It passes our reason on, for example `PeopleAlreadySeated`, where the Core on the test network only says `CoreErrTradeRejected()`. Too large a purchase is `CoreErrTradeMax()` on both.

**What this does not prove**
- OpenFour has not reviewed or listed the preset. The test takes the place of OpenFour's owner twice: it adds the preset, and it replaces the key that signs creations.
- The holders took no part. The fork acts from their addresses, and their secrets are ours. Balances are play money, and the test skips 25 hours of waiting.
- It is one block. OpenFour can upgrade Core, last on December 17.
