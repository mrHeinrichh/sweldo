# Sprint 2, Week 3 wallet QA

The matrix covers Claim as PHPT with the Varial and xBull desktop adapters. Run the automated cases against the local Horizon fixture.

```bash
npm run sprint2:wallet-matrix
```

The suite runs each row once for Varial and once for xBull. It uses the app's wallet and conversion code, a simulated wallet for each adapter, and a local Horizon fixture.

| Scenario | Varial stand-in | xBull stand-in | Manual check with each wallet |
| --- | --- | --- | --- |
| Approve at a valid rate | Approve and verify the claim and conversion receipt | Approve and verify the claim and conversion receipt | Accept the prompt. Record the transaction hash and verify the receipt. |
| Decline or close the wallet prompt | Decline the signature | Close the signing window | The sheet says nothing was claimed. The payday stays available. |
| Cancel with an approval still pending | Cancel in Sweldo, then deliver the late approval | Cancel in Sweldo, then deliver the late approval | Click **Cancel** in Sweldo, then approve in the wallet if it still offers the prompt. The payday stays available. |
| Let the rate expire during approval | Deliver approval after the rate expires | Deliver approval after the rate expires | Wait for the countdown to reach zero, then approve if the wallet still offers the prompt. Refresh the rate and check that the payday stayed available. |
| Check the XLM boundary | One stroop short blocks approval. The exact required balance allows approval. | One stroop short blocks approval. The exact required balance allows approval. | Check the two disposable Testnet worker balances described below. One stroop is 0.0000001 XLM. |

## Run the public Testnet smoke check

```bash
npm run sprint2:wallet-testnet
```

This provisions disposable Stellar Testnet accounts through Friendbot and creates its own USDC and PHPT test assets, liquidity, and paydays. For each simulated wallet, the app reads the worker's real Testnet account at 2.0000399 XLM, where it needs one more stroop. The script adds 0.0000001 XLM, then approves the conversion at exactly 2.0000400 XLM. The amount covers the account minimum, two new trustline reserves, and four operation fees at a 100-stroop base fee. The command checks the fee and reserve assumptions against Horizon before provisioning. The disposable keys are held in memory and discarded when it exits.

This run covers a funded conversion and the XLM boundary against public Horizon. The local matrix covers decline, cancellation, and expiry.

### Public Testnet results

On January 1, 2027, both programmatic signers converted 5 test-USDC to 5 PHPT at the exact XLM boundary. Each transaction charged 400 stroops, added both trustlines, claimed the payday, and converted the payout in the same transaction.

| Programmatic signer | One-stroop top-up | Successful conversion |
| --- | --- | --- |
| Varial stand-in | [Top-up receipt](https://stellar.expert/explorer/testnet/tx/d2c05c995a1b471887efd9b55389105667af7639b14db8c1bfde81f22522e2c9) | [Conversion receipt](https://stellar.expert/explorer/testnet/tx/980cf78f13555a57ecbf8a9c5505f4d70569cddf2aae062e472966e776ea5618) |
| xBull stand-in | [Top-up receipt](https://stellar.expert/explorer/testnet/tx/73581cc296acb29772bbaf08c02a5eb28ab71667e7e5f142c9e318c88005a024) | [Conversion receipt](https://stellar.expert/explorer/testnet/tx/a0e2fec404b91d5e554dc635d79d49f113df26b29d5955565370c17ab019a184) |

These receipts are from disposable Testnet accounts. The manual results below cover the installed wallet apps.

## Run the matrix by hand

Use the Week 3 build, the [Testnet setup and payout guide](week-2-claim-convert-demo.md), and disposable Testnet accounts. Install the relevant extension and switch it to Testnet. Use a separate worker for each wallet and prepare enough paydays to run the cases independently. Record the build commit, wallet and version, case result, and any resulting hash. Run the approval case for each wallet with an unlocked payday and a valid rate.

- **Varial.** Keep the extension open when testing the countdown or a late approval. A newly funded wallet can take time to show its updated balance in the extension.
- **xBull.** Start with the browser extension on localhost. The web-wallet fallback can open separate address and signature windows. If the signing window is missing, check behind the browser and check its popup settings. Closing the signing window should be treated as a declined approval.

Once both wallets have approved a conversion, pass the two hashes to the read-only checker.

```bash
npm run sprint2:wallet-receipts -- <varial-transaction-hash> <xbull-transaction-hash>
```

The checker verifies the successful atomic claim and USDC-to-PHPT strict-send on Stellar Testnet. Identify the wallet app beside each hash in the manual log. Horizon provides the ledger receipt, while the wallet app and version come from the tester's observation.

| Manual wallet run | Case results | Signed Testnet receipts |
| --- | --- | --- |
| Varial | Awaiting manual verification | Pending |
| xBull | Awaiting manual verification | Pending |
