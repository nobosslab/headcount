# Headcount on Flap

[Download the source packages and take the two-minute tour](HANDOFF.md).

**One seat per registered test card.** The creator pays publicly. Other buyers can use a separate paying wallet. A test card is free, so this demo cannot count unique people.

Two components use the [Flap UI template](https://github.com/flap-sh/flap-vault-component-template/tree/1665d136efe89c63c761bf6f531c8da693db17f6) on BSC Testnet, chain 97. They still need a Flap preview and host approval. The testnet activity below predates these interfaces. We played all roles.

The Mini App ZIP includes Flap’s manifest schema and capability profiles. The packaged component contains the [Flap MIT notice](headcount-seats/Component.tsx#L1-L26).

## See the results without a wallet

1. Open [Make a seat code](https://nobosslab.com/headcount/seat-code.html). Choose **Check the five-seat example**. Headcount asks for the public launch state over Nym, checks the factory and shows the block, launcher, price, seat count and deadline. This read can take a minute.
2. In the **Headcount** Launcher UI, try **Explore testnet receipts**. Each hash identifies a transaction. The saved examples stay separate from the current host data. In **Headcount Seats**, choose **5 seats**, **3 seats** or **Refunds**, then check that launch on chain.
3. Compare with the [receipts](../docs/evidence.md). The launches use the same factory at `0x9b2eef1071d99e05cef361c4681cded11827ad6b`.

| 2026 | Launcher | Result |
| --- | --- | --- |
| Dec 25 | [0xeBf277BD21d3C57850B15283d610a8AE5310632d](https://testnet.bscscan.com/address/0xeBf277BD21d3C57850B15283d610a8AE5310632d) | Five seats at 400 test USD. The last payment launched HEADS. |
| Dec 27 | [0xD6136714eE770bfd204075B3a5b4eF3115A5851E](https://testnet.bscscan.com/address/0xD6136714eE770bfd204075B3a5b4eF3115A5851E) | Three seats at 550 test USD. All three wallets collected tokens. |
| Dec 27 | [0x3FE62ba45956864d41EA0e841E886cb88CA9CAe5](https://testnet.bscscan.com/address/0x3FE62ba45956864d41EA0e841E886cb88CA9CAe5) | Two of three seats filled. Each paying wallet got 550 test USD back. |

## Create a launch

In [headcount-launch](headcount-launch), enter **Garden Club**, **GARDEN**, three seats at 550 test USD, a zero wait and one hour to pay. Review a 1,650 test USD target and a minimum list of six test cards. Stop here for a preview.

The form uses the launcher's creation interface. Actual creation needs the host to enable the testnet bridge, the 7777 token salt helper and a separate wallet confirmation. The fee cap is 0.005 test BNB plus gas. Creation pays for no seat. The creator must be registered before the list freezes and pays for the first seat.

## Use Headcount Seats

The [Mini App](headcount-seats) declares its permitted reads and writes in its [manifest](headcount-seats/manifest.json). Host wallet approval is required. The companion [makes the proof on your device](../site/seat-code.ts) and keeps your secret there. This route uses a dedicated test card record in the same browser profile.

| Step | In the companion | In the Mini App |
| --- | --- | --- |
| Get a test card | Keep a dedicated browser profile. | **Check my test card**. If needed, review minting one free test card plus gas. |
| Join | Enter the test card wallet and number. Make a registration code. | Paste only the code. Review a 0.00001 tBNB deposit. It stays in the registry until exit. Exiting is outside this app. |
| Finish joining | At least 15 seconds after confirmation, make the second registration code. | Check it with the original wallet, then review registration. |
| Freeze | Read the launch. Copy its launch code. | The creator can freeze an eligible list. The freeze is permanent for this launch. |
| Pay for a seat | Read the launch again. Supply the paying and receiving wallet. Make a seat code. | Check the fee, launcher, token and amount. The creator pays first. The exact test USD allowance for one seat must already be in place. |
| Collect | Copy a fresh launch code. | The paying wallet can collect its tokens after launch or claim a refund after a shortfall. |

All signatures happen in the host wallet. Before a write, compare the wallet, contract and amounts. Type the eight separate characters for registration or payment. They detect copying mistakes. Anyone with a code can compute them. A code is public information, never a password or a wallet signature.

The app resolves the launcher through the fixed factory using creator and salt. It reads the launch terms, checks the price, currency and frozen list against the code, reads the balance and allowance and repeats its checks before simulating a transaction. It can pay up to 2,000 test USD per seat in launches of up to 10,000 test USD. It cannot grant an allowance, move funds to an arbitrary destination or pay on mainnet. For payments the spender must already be the exact launcher and the token must be [test USD](https://testnet.bscscan.com/address/0x190C989D5665a0e404B444b53CAE9AbCfb600157).

**Privacy limits.** The test card registry, payments, amounts, times and wallet addresses are public. Flap can link visits from the same device. The companion uses Nym for public launch and list reads. Flap's own reads and transactions use its SDK. The companion stores an encrypted record and its non-exportable browser key together in IndexedDB. A script running on this origin can use that key. Clearing browser data loses the local record. Use only a dedicated test profile and test funds. Never give either app passwords, private keys or recovery phrases.

## Check the source

Use a fresh official template checkout. We checked main at `1665d136efe89c63c761bf6f531c8da693db17f6` with `@flapsdk/vault-runtime` 0.1.56, Yarn 1.22.22 and Chromium. Flap checks the release against the current main branch, so rerun these checks on the supported release before submitting. From a clean checkout with `HC` set to this repository's absolute path, run the following.

```sh
yarn install --frozen-lockfile --ignore-scripts
yarn playwright install --only-shell chromium
d=examples/launcher-runtime/headcount-launch
mkdir -p "$d"
cp -R "$HC/flap-ui/headcount-launch/." "$d/"
yarn launcher:check-source "$d"
yarn launcher:package "$d"
yarn app:scaffold headcount-seats
cp -R "$HC/flap-ui/headcount-seats/." src/vaults/headcount-seats/
yarn tsc --noEmit --incremental false --skipLibCheck
yarn app:check headcount-seats
yarn app:e2e headcount-seats
yarn app:package headcount-seats
yarn app:verify-package dist/headcount-seats.zip
```

All six official Flap previews passed on Dec 29, 2026. The guest and connected states rendered on a phone, tablet and desktop. The format 7 Mini App ZIP passed Flap’s package verifier. The Mini App check reports five wallet declarations for manual review. We also checked the creation form against the 480 configuration bytes used on Dec 27 and tried all eight wallet actions with the template’s permission checks and a simulated wallet. In a separate browser test, a synthetic list and the local proof library produced codes for registration, freezing, payment and collection. Those codes went through the actual Mini App component into the simulated wallet. No transaction was sent from either component. The separate [site build](../script/site.sh) includes the companion and local proof files.
