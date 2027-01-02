# Sprint 2, Week 3: claim as PHPT

The worker checks their wallet, payday, spendable XLM, and conversion rate before approving a claim. The same Testnet transaction adds any missing trustlines, claims the payout, and converts its test-USDC to PHPT. The [readiness specification](sprint-2-readiness-spec.md#2-conversion-checklist-worker) describes what each check reads and how the sheet responds.

## Flowchart

```mermaid
flowchart TD
    A["Open My pay and select Claim as PHPT"] --> B{"Wallet, payday, XLM, and rate ready?"}
    B -->|Needs attention| C["Follow the suggested action and check again"]
    C --> B
    B -->|Ready| D["Review the PHPT quote, minimum, and new trustlines"]
    D --> E{"Wallet approval arrives before expiry?"}
    E -->|Declined, cancelled, or expired| F["Payday stays available"]
    F --> B
    E -->|Approved| G["Submit the claim and conversion together"]
    G -->|Confirmed| H["Show the PHPT receipt"]
    G -->|Response missing| I["Look up the transaction by hash"]
    I -->|Confirmed| H
    I -->|Still uncertain| J["Show the hash for verification"]
```

## 1. Run the automated checks

Run these from the project root with Node 22.18 or newer.

```bash
npm ci
npm run sprint2:acceptance
npm run sprint2:wallet-matrix
```

The [acceptance suite](sprint-2-acceptance-tests.md) covers the activity log, funding breakdown, and conversion readiness. The [wallet matrix](sprint-2-week-3-wallet-qa.md) exercises Varial and xBull with simulated wallet clients and links to the public Testnet smoke receipts.

## 2. Prepare a Testnet payday

### On getsweldo.com

1. Connect the employer on Stellar Testnet. Open the connected wallet menu and choose **Refill test wallet**. Add test XLM if needed, enable test-USDC with the wallet, then request 25 test-USDC.
2. In **Pay your team**, choose **Test-USDC** under **Pay in**. Lock a payout to a separate Testnet worker wallet.
3. Connect the worker and open **My pay** after the payday unlocks. Follow the approval steps below to claim it as PHPT.

The public refill uses a dedicated Testnet account with a finite test-USDC balance. It grants 25 test-USDC to a wallet with less than 25 spendable test-USDC. To renew the refill inventory, send the configured test-USDC to the dispenser's public address.

### With the local Testnet setup

You need the [controlled Testnet asset setup](week-1-testnet-demo.md), a worker account with Testnet XLM, and Varial or xBull. Use a separate Testnet worker for each wallet you want to verify. The worker needs spendable XLM for fees and up to two new trustlines. Each missing trustline currently requires 0.5 XLM in reserve.

```bash
npm run week2:configure
npm exec vite -- --mode week2 --host localhost
```

Open the localhost address Vite prints. Use `localhost` for the xBull browser extension. The configuration command reads the public issuers from the Week 1 evidence and writes the ignored `.env.week2.local`.

In another terminal, substitute the worker's public address. This command submits a Testnet transaction that schedules a 25 test-USDC payout.

```bash
npm run week2:prepare -- --testnet --worker YOUR_WORKER_PUBLIC_ADDRESS --delay 60
```

Save the funding hash and balance ID printed by the command. Use a fresh payout after each successful conversion. The [payout preparation guide](week-2-claim-convert-demo.md#3-prepare-a-payout-testnet-transaction) covers a missing asset setup or unavailable liquidity.

## 3. Review the checks and approve

1. In Sweldo, connect the Testnet worker and open **My pay**. After the scheduled time and the next ledger close, select **Claim as PHPT**.
2. If a check needs attention, follow the prompt. For example, **Get free money** offers test XLM when the worker is short, and **Get a new rate** refreshes an expired quote.
3. Open **Ready to convert.** to see the four checks and configured issuers. Review the estimated PHPT, the minimum, and any trustlines that will be added.
4. Select **Claim and convert**. Use the approval prompt for the selected wallet before the countdown expires.
5. On the successful receipt, copy the conversion hash, then open **Verify on Stellar Expert**. Check that the same transaction includes the claim and a strict-send path payment. Any missing trustlines are added before the claim.

For a safe retry demonstration, select **Cancel** while the wallet is waiting or let the rate expire before approving. The payday stays available. The [manual wallet cases](sprint-2-week-3-wallet-qa.md) list the expected result for each wallet.

## 4. Verify and record the result

After running both wallet flows, check their successful conversion hashes against Horizon.

```bash
npm run sprint2:wallet-receipts -- VARIAL_CONVERSION_HASH XBULL_CONVERSION_HASH
```

For the demo recording, show the build URL or commit, the checklist and quote, the wallet prompt, and the final Testnet receipt for each successful flow. Include the wallet label, funding hash, conversion hash, and verification output when recording the result in the [wallet QA matrix](sprint-2-week-3-wallet-qa.md). Keep recovery phrases, private keys, and wallet passwords out of the recording.

## Before and after

These captures came from the baseline and Week 3 development builds at a mobile viewport. They use simulated wallets and test balances. The [wallet QA report](sprint-2-week-3-wallet-qa.md) links the public Testnet receipts from the disposable accounts and records the status of manual wallet verification.

| Before | After |
| --- | --- |
| <img src="sprint-2-week-3-screenshots/before-quote.webp" width="280" alt="The original Claim as PHPT sheet leads with the quote and a general note about XLM reserves"> | <img src="sprint-2-week-3-screenshots/after-xlm.webp" width="280" alt="The updated checklist identifies the XLM shortage and offers Get free money"> |
| **Quote first.** The original view describes the reserves in a note. | **Readiness first.** The XLM check identifies the shortfall and offers the next step. |

| Varial approval | xBull cancellation |
| --- | --- |
| <img src="sprint-2-week-3-screenshots/after-varial-approval.webp" width="280" alt="The Varial approval guide shows how to confirm, a countdown, and a Cancel button"> | <img src="sprint-2-week-3-screenshots/after-xbull-cancel.webp" width="280" alt="The conversion sheet confirms that the worker cancelled and the payday remains available"> |
| The approval guide shows where to confirm and when the quote expires. | Cancelling while waiting returns to the quote and leaves the payday available. |
