# Sprint 2, Week 2: funding breakdown, summary, export and clearing

## Scope and expected output

The SOW's Week 2 task is:

> Complete D1 CSV, activity summary, opt-out and clearing; reconcile six confirmed QA events to Horizon. Build the employer funding breakdown and refresh action for D2.

Expected output:

> Export and summary reconcile to Testnet receipts; duplicate/pending/failed cases are excluded. Employer review separates payout-asset shortfall from XLM requirements.

| Task | Where |
| --- | --- |
| CSV export | **Download as CSV** in the activity log (`/#/activity`), [columns and rules](sprint-2-activity-event-schema.md#export) |
| Activity summary | The four counts on top of **Your records**, [what they count](sprint-2-activity-event-schema.md#summary) |
| Opt-out and clearing | **Turn it off** and **Clear them** in the same place, [what each one does](sprint-2-activity-event-schema.md#turning-it-off-and-clearing-it) |
| Six confirmed events reconciled | [QA run on Testnet](sprint-2-week-2-qa-run.md), `npm run sprint2:reconcile` |
| Funding breakdown and refresh | The line above the main button on **Ready to lock it?**, [specification](sprint-2-readiness-spec.md#1-funding-breakdown-employer) |

The conversion checklist, the ten acceptance tests and the Varial and xBull runs are Week 3. Sprint 2 is web only, so the Flutter app is unchanged.

![Week 2 flowchart](sprint-2-week-2-flowchart.svg)

## 1. Start the app

You need Node 22.18 or newer, Varial or xBull, and two Testnet accounts with free test XLM: one employer and one worker. Use test-only wallets.

```bash
npm install
npm run sprint2:test
npm run dev
```

Open the address Vite prints, normally `http://localhost:5173/`.

**Result:** all Sprint 2 tests pass and Sweldo opens.

## 2. Turn the log on

1. Open `http://localhost:5173/#/activity` and click **Turn on the activity log**.
2. Click **Connect wallet**, choose your wallet and approve with the employer's account.

**Result:** **1 record so far**, and a summary: **Payrolls locked** 0, **Claims** 0, **Wallet connections** 1, **Sessions** 1.

## 3. See what a payroll takes

1. Open **Pay your team**. If Sweldo asks what brings you here, choose **Paying my team** and click **Continue**. Otherwise click **Start a payroll**. Keep the sample name and click **Next: their wallet**. Paste the worker's address.
2. Click **Next: the amount** and enter `20000`, more than the wallet has. Then **Next: anyone else?** and **That's everyone**.
3. Turn the wheel to **Every minute**, click **Next: how many** and choose `2`. Then **Next: the first one**, **Right away**, and **Check it over**.

**Result:** **Short by ... XLM.** in amber, with the numbers open below it: **Payroll**, **Reserves and fees**, **Total**, **You can spend** and **Short**. The main button is **Change the amount**. Nothing can be locked.

4. Click **Change the amount**, enter `4` and click **Done**.

**Result:** **Your wallet covers it**, with what is to spare. The numbers fold away. Click the line to open them again: the punch slot is filled, and **Short** has become **Left over**.

5. Send the wallet some test XLM from another one. Then click the round button, **Check the ledger again**.

**Result:** **You can spend** goes up, and **Checked at** shows the new time.

An XLM payroll has one need, because everything comes out of the same XLM. To see the pay and the XLM apart, use the test-USDC from Sprint 1: stop the app, run `npm run week4:configure` and `npm run week4:dev`, choose **USDC** under the amount and ask for more than the wallet has.

**Result:** two needs, each with its own slot: **Payroll** in USDC, and **Reserves and fees** in XLM. If both are short, the line names both.

## 4. Make six payments

1. Click **Lock payroll on Stellar** and approve. If the payroll registry is set up, a second, optional approval follows.
2. Click **Start another payroll** and lock a second one the same way: `4` XLM, **Every minute**, `2` paydays, **Right away**.
3. Click **Done**. In the wallet menu, click **Disconnect**. Switch your wallet to the worker's account and connect it.
4. Open **My pay**. Claim all four paydays, one after the other. The last one arrives a minute after its payroll was locked.

**Result:** two payrolls and four claims. That is six transactions on Stellar.

## 5. Read the summary and save the file

1. Open the wallet menu and click **Activity log is on**.

**Result:** **Payrolls locked** 2, **Claims** 4, **Wallet connections** 2, **Sessions** 1. They are never added together, and connections and sessions don't count people.

2. Click **Download as CSV**.

**Result:** it counts the payments it checks with Stellar, then says **Saved 8 records. Stellar confirmed all 6 payments.** The file is `sweldo-activity-` with today's date. Open it in any spreadsheet: one line per record, and no name, email, address or key.

3. Hold the file against Stellar once more, outside the browser. It only reads:

```bash
npm run sprint2:reconcile -- ~/Downloads/sweldo-activity-2026-12-25.csv
```

**Result:** one line per record with its receipt, the same four counts, and **All 6 payments match Stellar Testnet. None is repeated.** Anything that doesn't hold up is marked `WRONG` with the reason.

## 6. Checks that must add nothing

| Do this | Expected |
| --- | --- |
| Decline a payroll or a claim in the wallet | The four counts and the file stay the same |
| Open the log right after locking, before Stellar lists it | **Waiting for Stellar. Not counted yet.** It isn't in the summary or the file |
| As the employer, open a past payroll and click **Cancel the rest** | Nothing changes. A cancellation is not a claim |
| Reload the page, or open the log in a second tab | Nothing changes |
| Download twice | The same file again |
| Turn off the internet, then download | **Stellar can't be reached right now, so nothing was saved.** No file |
| Turn off the internet, then click **Check the ledger again** on a payroll | The last numbers, faded, with the time they are from. It never says covered |

## 7. Turn it off, then clear it

1. In the log, click **Turn it off**. Lock another small payroll.

**Result:** nothing is recorded. The log says your 8 records are still in this browser, and they can still be downloaded.

2. Click **Clear them**, at the end of the sentence under the title. It asks first. Click **Clear 8 records**.

**Result:** the log is empty and asks **Keep a record of your test?** again. **Past payrolls** and **My pay** are unchanged, because they come from Stellar.

## 8. What to record

About 3 minutes, with your own wallet and new transactions:

1. A payroll that is short, the numbers behind it, and the refresh once the money is there.
2. Locking it, and the record it leaves.
3. The summary and the download, then `npm run sprint2:reconcile` with the same file.
4. One hash from the file on Stellar Expert.
5. A declined approval that adds nothing.
6. Turning the log off, and clearing it.

## Local checks, 25 December 2026

- **Automated:** 42 new tests pass, for the export, the summary, clearing, the breakdown and the reconcile command. The 38 from Week 1 and the 232 others still pass, the build succeeds, and lint has no errors and no new warnings.
- **On the real Testnet:** one run through the app with wallets made for it. 8 payments were confirmed and reconciled with Horizon, and the refused, failed, cancelled, pending, replayed and opted-out ones were left out. [What was sent, with receipts](sprint-2-week-2-qa-run.md).
- **In the browser:** this guide, step by step, on a laptop and a phone size, with a stand-in wallet and an in-memory ledger. So were a slow answer from Stellar and none at all, one stroop short, two open tabs, and opening and closing the numbers with the keyboard.
- **Sizes:** the breakdown and the log were checked from 320 x 568 to 1440 x 900.
- **Not done yet:** no run by hand with the real Varial or xBull. The recording needs one, and Week 3 covers both wallets.
