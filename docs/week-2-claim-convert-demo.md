# Sweldo Instaward Week 2: Worker claim-and-convert

## Approved scope

The latest SOW assigns Week 2: "Integrate claim-and-convert into worker claim flow, including trustline handling, slippage/no-liquidity errors, and transaction-hash display."

Expected output: a worker claims a scheduled payout and receives PHPT through the claim/conversion flow, with a recording and transaction hash.

This change uses the existing Week 1 controlled test-USDC and PHPT assets and liquidity. Both assets have no real value; test-USDC is not Circle-issued USDC. Only the configured issuers are supported. Varial signs the worker's transaction.

Week 3 dashboard reconstruction/CSV, Week 4 Wallets Kit/deployment, and new Soroban contracts are outside this change.

## Local work and Testnet evidence

The app runs on your computer. No command in this guide commits, pushes, or deploys code. Automated tests use fixtures and send no Stellar transactions.

A real Stellar Expert hash requires a Stellar Testnet transaction. The explicitly marked Testnet steps below do that when you run them. Local tests and simulated screenshots do not count as on-chain completion evidence.

## Flowchart

![Week 2 worker claim-and-convert flow](week-2-flowchart.svg)

Editable Mermaid version:

```mermaid
flowchart TD
    A[Open local app; connect worker Varial on Testnet] --> B[Read scheduled payout from Horizon]
    B --> C{Worker payout unlocked?}
    C -->|No| D[Show countdown; wait and refresh]
    D --> B
    C -->|Yes| E[Choose Claim as PHPT]
    E --> F[Check the wallet, the payday, the XLM and the rate]
    F -->|Something is in the way| G[Say what, and offer the way out; payout stays unclaimed]
    F -->|All four ready| H[Preview expected PHPT and 1% slippage minimum]
    H --> I{Quote still valid?}
    I -->|No| E
    I -->|Yes| J[Worker approves one transaction in Varial]
    J --> K[Add missing trustlines, claim payout, path-pay to worker]
    K -->|All operations succeed| L[Receive PHPT; show hash and explorer link]
    K -->|Slippage or liquidity failure| M[Operations roll back; the sheet gets a new rate]
    K -->|Response unavailable| N[Show submitted hash; check explorer before retrying]
    L --> O[Record worker flow and verify on Stellar Expert Testnet]
```

One transaction contains `changeTrust` for each missing test-USDC/PHPT trustline, then `claimClaimableBalance`, then `pathPaymentStrictSend` to the same worker. All payout operations roll back if an operation fails. A submitted transaction may still charge a network fee. There is no automatic fallback claim after a failed conversion.

## 1. Run local checks

Use Node 22.18+ for the TypeScript test runner. From the project folder:

```bash
npm install
npm run week2:test
npm run lint
npm run build
```

Expected: all tests pass, lint has no new warnings, and the build completes. Vite may print its existing large-chunk advisory. Tests cover operation order, missing trustlines, issuer matching, locked payouts, no liquidity, expiry, changed wallet/payout, authorization/limits, slippage arithmetic, and errors.

## 2. Open the local worker UI

```bash
npm run week2:configure
npm run week2:dev
```

Open the URL printed by Vite, usually `http://127.0.0.1:5173`. Use the next printed port if it is occupied.

Configuration reads public issuer addresses from `.sweldo-local/week1-result.json` and writes ignored `.env.week2.local`. It sends no transactions and includes no secret keys. Your normal `.env.local` and production settings are untouched. Restart the server after changing the issuer configuration.

If Week 1 evidence is missing or Testnet was reset, restore the Week 1 setup first. Do not substitute unrelated issuers with the same asset codes.

## 3. Prepare a payout (Testnet transaction)

1. Switch Varial to **Testnet** and select a separate worker wallet you control.
2. Fund the worker with Testnet XLM using Varial's Testnet funding option/Friendbot. It needs XLM for up to two trustline reserves and fees.
3. Copy the worker's public `G...` address and replace the placeholder:

```bash
npm run week2:prepare -- --testnet --worker YOUR_WORKER_PUBLIC_ADDRESS --delay 60
```

The command uses the disposable Week 1 worker as the demo employer, locks **25 test-USDC** for your Varial worker, and schedules its unlock 60 seconds ahead. The demo funding key stays in the ignored local Week 1 state file and is never served to the browser. No contract is changed.

Expected output: worker/employer public addresses, balance ID, unlock time, funding hash, and Stellar Expert link. These public details are saved to `.sweldo-local/week2-payout.json`.

Each run creates a new 25 test-USDC payout. Do not rerun just to refresh the page. Missing liquidity or depleted demo funds require restoring the Week 1 setup.

## 4. Claim in the browser (Testnet transaction)

1. Choose **For employees** and connect the same worker in Varial.
2. Find **25 USDC** in the timeline. Before payday, it shows **LOCKED** and a countdown.
3. After payday, allow a ledger to close, then select **Claim as PHPT**.
4. Four checks run: your wallet, your payday, your XLM and the rate. When all four are ready they fold into **Ready to convert.** and the quote takes their place. At the Week 1 1:1 offer:

| Line | Expected |
| --- | --- |
| You get about | 25 PHPT |
| At least | 24.75 PHPT, 1% less |
| New in your wallet | The missing trustlines, USDC and PHPT. The line is left out when the wallet has both |
| This rate lasts | 60 seconds, counting down |

   Tap **Ready to convert.** to see the four checks again, with the exact test issuers.

5. Select **Claim and convert** and approve in Varial before expiry. Missing trustlines are included in the same transaction.
6. Expect **Payout claimed as PHPT**, the amount, full hash, copy button, and **Verify on Stellar Expert**. The receipt stays until you move on to another payday. That payout then shows as claimed, and **Claimed** lists it.
7. Open the explorer receipt and confirm `Claim Claimable Balance` followed by `Path Payment Strict Send`. Any needed `Change Trust` operations appear first.

At an unchanged 1:1 price:

| Item | Before | After |
| --- | --- | --- |
| Scheduled payout | 25 test-USDC claimable | Claimed |
| Worker test-USDC balance | B | B: claimed and converted together |
| Worker PHPT balance | P | P + 25 PHPT |
| Worker XLM | Existing Testnet balance | Fee deducted; additional reserve committed for new trustlines |

Actual PHPT may differ from the preview when liquidity changes. The reviewed minimum stays fixed. For a 25 PHPT quote, receiving less than 24.75 PHPT fails the transaction.

## 5. Verify the real receipt

Use the successful claim-and-convert hash from the UI, not the Week 1 conversion hash or the Week 2 funding hash:

```bash
npm run week2:verify -- YOUR_CLAIM_AND_CONVERT_TRANSACTION_HASH
```

Expected:

```text
PASS  successful
PASS  scheduledPayoutClaimed
PASS  convertedInSameTransaction
PASS  receivedPHPT
```

The read-only verifier binds the claim and conversion to your prepared payout, worker, and issuers. Public results go to `.sweldo-local/week2-result.json`.

## Failure checks

| Check | How | Expected |
| --- | --- | --- |
| Missing trustlines | Use a fresh funded worker | Listed under **New in your wallet**; added with the same approval |
| Quote expiry | Wait over 60 seconds in the preview | **The rate ran out.** The button turns into **Get a new rate** |
| Rejected signature | Cancel Varial approval | Nothing submitted; payout remains |
| Wrong network | Switch Varial after opening the sheet, then tap the refresh button | **Varial isn’t on Test Net.** **Show me how** plays how to switch back |
| Changed wallet | Switch Varial account, then tap the refresh button | **Varial is on another account.** Names the one to choose |
| No liquidity | Automated local no-route test | **Nobody is trading PHPT.** There is nothing to approve |
| Slippage | Automated local `op_under_dest_min` test | Says that the rate moved more than 1% and nothing was claimed, and gets a new rate |
| Low reserve | Use a worker with under 1 XLM to spend and no trustlines | Says how much XLM is missing, before anything is approved. **Get free money** adds it |
| Cancelled | **Cancel** while Varial is waiting, then approve there anyway | Nothing submitted; payout remains |
| Uncertain submission | Local browser test interrupts response | Looked up by its hash. If nobody can say, the hash is displayed for verification |

Controlled local fixtures test no-liquidity/slippage UI behavior without changing shared Testnet offers. They are QA evidence, not on-chain receipts.

## Recording script (2-3 minutes)

1. Show the local URL and Varial Testnet account: "Week 2 connects our conversion setup to a worker's scheduled payout."
2. Show the prepared payout and funding hash: "This 25 test-USDC payout unlocks at payday."
3. Show **Ready to convert.**, the PHPT quote, the minimum and what is new in the wallet: "The worker reviews the conversion before approving it."
4. Approve in Varial: "Trustline setup, claim, and conversion are submitted together." Do not record secret keys or recovery phrases.
5. Show the success receipt and PHPT wallet balance: "The worker received PHPT, with the transaction hash here."
6. Show explorer claim/path-payment operations and the four verifier PASS lines.

For a separate failure clip, let a fresh payout's quote expire. Label any simulated recording clearly; it does not replace the real Testnet recording.

## Evidence still needed after local QA

- [ ] Real worker claim-and-convert video.
- [ ] Funding hash and successful claim-and-convert hash.
- [ ] PHPT receipt and explorer operation screenshots.
- [ ] `.sweldo-local/week2-result.json` reports `passed: true`.

Leave these unchecked until the real Testnet run is complete.

## References

- [Claimable balances](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances)
- [Path payments](https://developers.stellar.org/docs/build/guides/transactions/path-payments)
- [Strict-send error codes](https://developers.stellar.org/docs/data/apis/horizon/api-reference/errors/result-codes/operation-specific/path-payment-strict-send)
