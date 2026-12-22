# Sprint 2, Deliverable 2: readiness components

Specification, December 2026. Both components sit on existing screens, reuse existing calculations and follow the [design guide](../DESIGN.md): one thing in front, the numbers behind it a tap away. Neither changes how a transaction is built, and neither blocks a payroll or a claim that Stellar would accept. Together they are capped at 24 engineering hours.

| Component | Screen | Build |
| --- | --- | --- |
| Funding breakdown | The last payroll question, **Ready to lock it?** | Week 2 |
| Conversion checklist | My pay, **Claim as PHPT** sheet | Week 3 |

## 1. Funding breakdown (employer)

It replaces the one-line balance check under the slip (`coverage()` in `PayScheduleBuilder.tsx`). Today that line reports only the first problem it finds, so an employer short of both USDC and XLM learns about them one at a time.

### On screen

- **One sentence stays in front:** "Your wallet covers it." or "Short by 50 USDC and 1.80003 XLM." It names everything that is short.
- **Tapping it opens the numbers**, the way a past payroll opens. It starts open when something is short and closed when nothing is, so a payroll that is ready still fits one screen.
- **One line per need**, each with a punch slot: punched once the wallet covers it, empty while it is short. Under it: what it needs, what the wallet has, and what is missing.
- **The round refresh button**, "Check the ledger again", is the one already used on My pay and Past payrolls.
- **The main button does not change.** It is already the next thing that can work: **Get free test XLM** for a new wallet, or for one that a single helping would cover; then **Lock payroll on Stellar**, which stays off while the wallet is short.

### The numbers

For test-USDC, each line has its own balance:

| | Required | Available | Shortfall |
| --- | --- | --- | --- |
| Payroll | 400 USDC | 350 USDC | 50 USDC |
| Reserves and fees | 3.00003 XLM | 1.2 XLM | 1.80003 XLM |

For XLM, both lines draw on one balance, so a total line carries the comparison:

| | Required | Available | Shortfall |
| --- | --- | --- | --- |
| Payroll | 400 XLM | | |
| Reserves and fees | 3.00003 XLM | | |
| Total | 403.00003 XLM | 9,998.5 XLM | None |

### Where each number comes from

| Number | Source |
| --- | --- |
| Payroll required | `totalLockedUnits` in `state/payroll-form.tsx` |
| Payout count | `balanceCount` in `state/payroll-form.tsx` |
| Reserves | 1 XLM per payout: 0.5 XLM for each of its two claimants, in `payrollCover` (`lib/wallet-funds.ts`) |
| Fees | 100 stroops per payout, as `createBatchSchedule` sets. The optional registry proof is a separate transaction and is not included |
| Balances | `getBalances` in `lib/stellar.ts`, through `useAccount()` |

Amounts are compared in stroops, not floating point. `payrollCover` does this for the one-line check, and `createBatchSchedule` runs it again on a fresh read before the wallet is asked to approve anything. The breakdown needs the same numbers one need at a time.

### Fixed first: reserved XLM

`getBalances` used to work out the XLM a wallet must keep as `(2 + subentry_count) × 0.5`. Stellar also counts entries the account sponsors, and an employer sponsors two for every payout that is still open:

```text
(2 + subentry_count + num_sponsoring - num_sponsored) × 0.5, plus XLM selling liabilities
```

So the check overstated spendable XLM by 1 XLM per open payout. On 17 December 2026 a Testnet employer with 17 open payouts had `num_sponsoring` 34: the app reserved 1.5 XLM where Stellar requires 18.5. Such a wallet could read "Your wallet covers it" and still be refused.

Corrected on 22 December 2026 in `walletBalances` (`lib/wallet-funds.ts`), and checked on Testnet with a wallet that already had open payouts: a payroll of exactly what the check allows landed, and one stroop more was refused with `op_low_reserve`.

### States

| State | When | What it shows |
| --- | --- | --- |
| No wallet | Not connected | Nothing, as now. The main button reads **Connect wallet to lock** |
| New wallet | Testnet has never heard of it | "This wallet is new and still empty." The main button reads **Get free test XLM** |
| Checking | Balances are loading | "Checking this wallet's Testnet balance." |
| **Sufficient funds** | No shortfall | "Your wallet covers it", with what is left over. Every slot punched |
| **Insufficient payout asset** | Payroll exceeds the asset balance | The shortfall on the payroll line. The existing **Enable USDC** prompt still appears if the trustline is missing |
| **Insufficient XLM** | Reserves and fees exceed spendable XLM | The shortfall on the XLM line: add test XLM or use fewer paydays |
| Not refreshed | Horizon could not be read | The last numbers with their time, marked as old. Never "covered" |

Both shortfalls can show at once. **Get free test XLM** is offered only where one helping settles it: Friendbot gives 10,000 XLM to a wallet that holds less than that, and nothing to one that holds more. Otherwise the way out is a smaller payroll.

### Refresh

The button calls the existing `account.refresh()`, is disabled while loading, and the numbers say when the balances were last read. `useAccount()` needs two small additions: the time of the last successful read, and whether the latest one failed.

## 2. Conversion checklist (worker)

It opens the sheet, before the quote, and gives way to the progress card while signing. Today `quoteClaimConversion` stops at the first problem, so a worker sees one error with no sign of what else is ready.

### On screen

- **Four lines, each with a punch slot:** empty while it is being checked, punched once it is ready. A line that needs attention keeps an empty slot and says what to do.
- **When all four are ready they fold into one line**, "Ready to convert", and the quote takes their place in front. Tapping the line opens them again.
- **When one needs attention the checklist stays in front**, that line is open, and its fix is the main button.

### The four checks

| Check | Ready when | Source |
| --- | --- | --- |
| Testnet and account | The wallet is on Testnet and is the account that opened the sheet | `session.onTestnet`, `session.address` |
| Payout ready to claim | It is still open, this wallet is its worker, and payday has come by ledger time | `currentPayout`, `checkPayout` in `lib/claim-convert.ts` |
| Test assets | USDC and PHPT have the configured issuers; each trustline exists or can be added; the wallet has 0.5 spare XLM for each one to add, plus fees | `supportsConversion`, `checkTrustlines`, `getBalances` |
| Route and quote | A USDC to PHPT route exists and its quote is under 60 seconds old | `quoteClaimConversion`, `QUOTE_LIFETIME_MS` |

Each check is **Checking**, **Ready** or **Needs attention**. One failing check does not hide the others.

A new pure function, `conversionReadiness()`, runs these checks one by one and returns four results. It needs `currentPayout`, `checkPayout` and `checkTrustlines` exported; their logic stays as it is. `quoteClaimConversion`, `buildClaimConversion` and `claimAndConvert` are unchanged and still enforce every rule at signing.

### States

| State | Check | What it shows | Main button |
| --- | --- | --- | --- |
| All ready | All | One folded line, then the quote | Claim and convert |
| Wrong network or account | 1 | The existing "Switch your wallet to Testnet, then reconnect" | Reconnect |
| Still locked, claimed or cancelled | 2 | The existing message for each | Refresh |
| Trustline missing | 3 | Ready: "Sweldo adds PHPT in the same transaction" | Claim and convert |
| Trustline full or not authorized | 3 | The existing message: change it in the wallet | Refresh |
| Not enough XLM | 3 | The XLM still needed: add test XLM | Refresh |
| **Unavailable route** | 4 | The existing "No USDC to PHPT liquidity" message | Refresh |
| **Expired quote** | 4 | "Expired. Refresh it." | Refresh |

Refresh is the existing **Refresh quote** action and reruns all four checks. **Claim USDC only** stays available on the payday itself.

## 3. Acceptance

The SOW asks for five states to be correct before signing. Each gets at least one automated test in Week 3, rendered from fixed balances and quotes with no wallet or network.

| SOW state | Component | Test input |
| --- | --- | --- |
| Sufficient funds | Funding breakdown | Balances above both requirements, for XLM and for USDC |
| Insufficient payout asset | Funding breakdown | USDC one stroop short, XLM covered |
| Insufficient XLM | Funding breakdown | USDC covered, XLM one stroop short once open payouts are counted |
| Unavailable route | Conversion checklist | Horizon returns no path; the other three checks stay ready |
| Expired quote | Conversion checklist | A quote at exactly 60 seconds |

Both also pass the design guide's last check: they work at 360 x 600, 390 and 1440 pixels wide, by keyboard, and with reduced motion.

## Not included

New screens, wallets or asset pairs, changes to signing or payout rules, and the Flutter app.
