# Sprint 2 acceptance tests

From the repository root, run the ten cases in `scripts/sprint2-acceptance.test.mjs`.

```bash
npm run sprint2:acceptance
```

The cases also run under `npm run sprint2:test` and `npm test`. They exercise the app with a local Horizon HTTP fixture and simulated wallets. Signed Testnet flows with Varial and xBull are verified separately.

| Case | Statement of work requirement | Expected outcome |
| --- | --- | --- |
| 1 | Consent | Payroll and claim activity stays out of the log before opt-in and after opt-out. Opting in starts with an empty log. |
| 2 | Capture confirmed activity | The log records a wallet connection and each confirmed payroll or claim once. Payments use the ledger close time, and the log stores neither wallet addresses nor amounts. |
| 3 | Capture only confirmed activity | Declined, failed, cancelled, and unconfirmed payments stay out of the recorded totals and CSV. |
| 4 | Deduplicate | Reprocessing the same transactions in another tab or after a reload leaves one record and one CSV row per payment. |
| 5 | Export | The CSV contains the approved fields and payments Horizon can still confirm. The reconciliation command agrees with the export. |
| 6 | Sufficient funds | The funding breakdown handles USDC and XLM payrolls. The conversion checklist shows the PHPT offer and allows signing when all checks pass. |
| 7 | Insufficient payout asset | A one-stroop USDC shortfall is shown separately from XLM and blocks payroll signing. The exact required balance passes. |
| 8 | Insufficient XLM | A one-stroop XLM shortfall blocks payroll signing and conversion. The worker sees the option to get test XLM. |
| 9 | Unavailable route | A missing path or wrong asset issuer blocks conversion. The payday remains available to claim as USDC. |
| 10 | Expired quote | At 60 seconds the sheet asks for a new rate, and the old quote is rejected before signing. |
