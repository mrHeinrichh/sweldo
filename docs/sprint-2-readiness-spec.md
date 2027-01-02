# Sprint 2, Deliverable 2: readiness components

Specification, December 2026. Both components sit on existing screens, reuse existing calculations and follow the [design guide](../DESIGN.md): one thing in front, the numbers behind it a tap away. Neither changes how a transaction is built, and neither blocks a payroll or a claim that Stellar would accept. Together they are capped at 24 engineering hours.

| Component | Screen | Build |
| --- | --- | --- |
| Funding breakdown | The last payroll question, **Ready to lock it?** | Week 2, done 25 December 2026 |
| Conversion checklist | My pay, **Claim as PHPT** sheet | Week 3, built |

## 1. Funding breakdown (employer)

It replaces the one-line balance check above the main button. That line reported only the first problem it found, so an employer short of both USDC and XLM learned about them one at a time. The view is `FundingBreakdown.tsx`, and `Coverage` in `LockLine.tsx` gives it the numbers.

### On screen

- **One sentence stays in front:** "Your wallet covers it." or "Short by 50 USDC and 1.80003 XLM." It names everything that is short.
- **Tapping it opens the numbers**, the way a past payroll opens. It never opens by itself. Until 2 January 2027 it did when something was short or the numbers were old, and then it lay over the payroll on most screens.
- **One need at a time**, each with a punch slot: punched once the wallet covers it, empty while it is short. Beside the slot is a subtraction: what it takes, then **You can spend**, then **Short** or **Left over**. Where there is room, two needs stand side by side.
- **The round refresh button**, "Check the ledger again", is the one already used on My pay and Past payrolls. The time of the last answer stands beside it.
- **The main button does not change.** It is already the next thing that can work: **Get free money** for a new wallet, or for one that a single helping would cover; **Get free USDC** when it is the USDC that is short, as long as Stellar's test market has some; **Change the amount** when neither would cover it; then **Lock payroll**.

### The numbers

The three columns are the three lines of each subtraction: the need itself, **You can spend**, and **Short**. For test-USDC, each need has its own balance:

| | Required | Available | Shortfall |
| --- | --- | --- | --- |
| Payroll | 400 USDC | 350 USDC | 50 USDC |
| Reserves and fees | 3.00003 XLM | 1.2 XLM | 1.80003 XLM |

For XLM, both draw on one balance, so a total carries the comparison:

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
| Reserves | 1 XLM per payout: 0.5 XLM for each of its two claimants, in `payrollNeeds` (`lib/wallet-funds.ts`) |
| Fees | 100 stroops per payout, as `createBatchSchedule` sets. The optional registry proof is a separate transaction and is not included |
| Balances | `getBalances` in `lib/stellar.ts`, through `useAccount()` |

Amounts are compared in stroops, not floating point. `payrollNeeds` holds each need against what the wallet can spend. The breakdown shows its answer, `payrollCover` decides from the same answer whether the payroll can be locked, and `createBatchSchedule` asks again on a fresh read before the wallet is asked to approve anything. So what is shown and what is enforced cannot disagree.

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
| No wallet | Not connected | Nothing, as now. The main button reads **Connect wallet** |
| New wallet | Testnet has never heard of it | "Your wallet is empty." The main button reads **Get free money** |
| Checking | Balances are loading | "Checking this wallet's Testnet balance." |
| **Sufficient funds** | No shortfall | "Your wallet covers it", with what is to spare. Every slot punched |
| **Insufficient payout asset** | Payroll exceeds the asset balance | The shortfall on the payroll line. **Get free USDC** fills the wallet in one approval, the trustline included. With none on the market, the existing **Enable USDC** prompt still appears if the trustline is missing |
| **Insufficient XLM** | Reserves and fees exceed spendable XLM | The shortfall on the XLM line: add test XLM or use fewer paydays |
| Not refreshed | Horizon could not be read | The last numbers with their time, faded, every slot empty. Never "covered". With no numbers yet, **Check again** |

Both shortfalls can show at once. **Get free money** is offered only where one helping settles it: Friendbot gives 10,000 XLM to a wallet that holds less than that, and nothing to one that holds more. Otherwise the way out is a smaller payroll.

### Refresh

The button calls the existing `account.refresh()`, is disabled while loading, and the numbers say when the balances were last read. `useAccount()` has three small additions for it: `checkedAt`, the time of the last answer; `checking`; and `unanswered`, when the latest try got none. After 15 seconds no answer counts as none, and one that still comes is used.

## 2. Conversion checklist (worker)

It is the first thing in the **Claim as PHPT** sheet. Before, `quoteClaimConversion` stopped at the first problem, so a worker saw one error with no sign of what else was ready, and nothing looked at the XLM: a worker with 0.2 XLM to spend was offered a conversion that Stellar would have refused. The view is `ConversionReview.tsx`, its words are in `words.ts`, and `useConversionReadiness.ts` gives it the answers.

### On screen

- **Four lines, each with a punch slot:** empty while it is being checked, punched once it is ready. Each says what was found, such as "Varial, on Test Net" or "1 USDC is 57 PHPT", never only that it is fine.
- **When all four are ready they fold into one line**, "Ready to convert.", and the quote takes their place: what they get, at least how much, what is new in the wallet, and how long the rate lasts. Tapping the line opens the four again, with the two test issuers under them.
- **When one needs attention the four stay in front**, that slot stays empty, and the main button is the way out of it. What can't be put right comes first, then the order of the list.
- **The round refresh button**, "Check the ledger again", is there whenever the main button does something else.

### The four checks

| Check | Ready when | Source |
| --- | --- | --- |
| Your wallet | It is on Testnet and on the account that opened the sheet. xBull can't say which network it is on, so its line says only "connected", and every request names Testnet | `requireTestnetAccount`, the rule signing uses |
| Your payday | It is still open, this wallet is its worker and not the employer who can cancel it, and payday has come by ledger time | `currentPayout`, `checkPayout` in `lib/claim-convert.ts` |
| Your XLM | USDC and PHPT have the configured issuers, each trustline has room or can be added, and the wallet can spend 0.5 XLM for each one to add plus a fee for every step | `checkTrustlines`, `conversionShortage` in `lib/wallet-funds.ts` |
| The rate | A USDC to PHPT route exists and its quote is under 60 seconds old | `bestRoute`, `QUOTE_LIFETIME_MS` |

`conversionReadiness()` works out the four from what Stellar and the wallet answered. It is pure, and one failing check does not hide the others. `readConversion()` asks everything at once and only reads. After 15 seconds no answer counts as none, and one that still comes is used. `buildClaimConversion` and `claimAndConvert` still enforce every rule at signing.

### States

| State | What it says | Main button |
| --- | --- | --- |
| All ready | "Ready to convert." and the quote | **Claim and convert** |
| Checking | "Checking your pay." Each answer shows as it comes. When it looks again, what was found stays in front | **Checking**, off |
| Wrong network | "Varial isn’t on Test Net." | **Show me how**, then it goes on by itself |
| Wrong account, or a locked wallet | Which account to choose, by its last four characters | **Check again** |
| Still locked | How long until it opens by Stellar's clock | **Check again** |
| Claimed or cancelled, or not theirs | "This payday isn’t there anymore." | **Back to my pay** |
| Trustline missing | Ready. The quote lists it under "New in your wallet" | **Claim and convert** |
| Trustline full | Raise its limit in the wallet | **Check again** |
| Trustline not authorized | Only the issuer can change that | **Back to my pay** |
| Not enough XLM | How much more it needs, rounded up | **Get free money**, or **Check again** where that would not cover it |
| **Unavailable route** | "Nobody is trading PHPT." It can still be claimed as USDC | **Check again** |
| **Expired quote** | "The rate ran out." The numbers stay where they are | **Get a new rate** |
| Stellar can't be reached | "Stellar didn’t answer." | **Check again** |

It looks again by itself once Varial is back on Test Net, when somebody comes back to the page, when the test money has come, and after a try that did not go through. Only a rate that ran out waits to be asked for. **Claim USDC only** stays available on the payday itself.

### Approving it

**Claim and convert** asks the wallet once and follows the answer the way locking and claiming already do. The rules are in `approveConversion()` in `lib/conversion-approval.ts`, and the view is `ConversionRun.tsx`.

| What happens | What the worker sees | What is sent |
| --- | --- | --- |
| The wallet is asked | "Approve it in Varial.", with moving pictures of where to say yes, how long the rate still lasts, **Open Varial** on a phone that has it, and **Cancel** | Nothing |
| They say no, or close xBull's window | "You didn’t approve it, so nothing was claimed." | Nothing |
| They cancel, or close the sheet | "You cancelled it, so nothing was claimed.", or the payday as it was | Nothing, also when the wallet says yes afterwards |
| The rate runs out first | "The rate ran out while you were approving. Nothing was claimed.", with a new rate ready | Nothing, also when the wallet says yes afterwards |
| They say yes | "It’s on its way to you.", with Stellar's own clock | The transaction they reviewed, once |
| Stellar's answer gets lost | "Checking if it went in." It is looked up by its hash until it is found or can no longer land | The same transaction again, which can only land once |
| Nobody can say if it landed | "We can’t tell yet if it went in.", with the hash to look up. Doing it again is not offered | Nothing more |

The account and the network are checked before the wallet opens. xBull can't say which account it is on without opening, so it is opened for the approval only, and its answer goes through the same checks.

## 3. Acceptance

The SOW asks for five states to be correct before signing. The [Sprint 2 acceptance suite](sprint-2-acceptance-tests.md) renders these states using a local Horizon fixture and simulated wallets.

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
