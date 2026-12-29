# Headcount · Flap preview request

**BSC Testnet · chain 97 · Flap UI template 0.1.56**
One seat per registered test card. Please preview the Launcher and review the separate Mini App. The two ZIPs go through different Flap tools. No signing or funds needed for this tour.

| Download | Preview settings |
| --- | --- |
| [Launcher source ZIP](https://raw.githubusercontent.com/nobosslab/headcount/main/flap-ui/headcount-launcher.zip) | Bind `headcount-launch` to the factory below. Enable both `launcher-config` and `launcher-ui`. Use the example launcher for the launch page. |
| [Mini App source ZIP](https://raw.githubusercontent.com/nobosslab/headcount/main/flap-ui/headcount-seats.zip) | Open `headcount-seats` as a standalone Mini App, format 7, with no vault binding. Start in guest mode. |

| Contract | Address |
| --- | --- |
| Factory | `0x9b2eef1071d99e05cef361c4681cded11827ad6b` |
| Example launcher | `0xeBf277BD21d3C57850B15283d610a8AE5310632d` |
| Flap Portal | `0x000042108465206185A077Edc3F3fd2b49060000` |

## Two minutes without a wallet

1. **Launch page.** Look for five seats at 400 test USD, 60 test cards on the frozen list and the issued token HEADS. Open **Explore testnet receipts → Refunds**. Two wallets each received 550 test USD back in a separate launch. We played all roles.
2. **Creation form.** Enter Garden Club, GARDEN, three seats at 550 test USD, zero wait and one hour to pay. Choose **Review creation**. Check the target of 1,650 and minimum of six test cards. Stop before signing.
3. **Headcount Seats.** Select **5 seats → Check this launch on chain**. Alternatively, copy the five-seat example code from [Make a seat code](https://nobosslab.com/headcount/seat-code.html) into the app. The companion makes the proof locally and keeps the secret on the device.

## What needs Flap review

The Launcher requests creation only. Confirm testnet wallet support and the Portal’s 7777 token salt helper. The Mini App passed all six template previews and ZIP verification. Please review [five wallet declarations](headcount-seats/manifest.json) covering the test card, registry, factory and its resolved launchers, Portal and test USD. Payments require a separate exact one-seat allowance. The app cannot approve tokens.

[SHA-256 checksums](SHA256SUMS) · [Source and test details](README.md) · [Launch evidence](../docs/evidence.md)
