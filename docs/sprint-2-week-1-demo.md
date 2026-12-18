# Sprint 2, Week 1: opt-in activity log

## Scope and expected output

The SOW's Week 1 task is:

> Pin the current code/QA baseline. Implement D1 consent, session schema and event hooks; define ledger-confirmation and deduplication fixtures. Specify the two D2 readiness components using existing calculations.

Expected output:

> Reviewable PR; opt-in controls and sample event schema; no capture before consent. Baseline distinguishes completed Sprint 1 features from new changes.

| Task | Where |
| --- | --- |
| Code and QA baseline | [Baseline](sprint-2-baseline.md) |
| Consent, sessions and the three events | The **activity log** in the app (`/#/activity`), [event schema](sprint-2-activity-event-schema.md), `src/lib/activity/` |
| Confirmation and duplicate fixtures | `scripts/fixtures/sprint2-horizon.mjs`, `npm run sprint2:test` |
| Readiness components | [Specification](sprint-2-readiness-spec.md). Built in Weeks 2 and 3 |

CSV export, the activity summary and clearing saved records are Week 2. Sprint 2 is web only, so the Flutter app is unchanged.

The web app was redesigned in December 2026, after the baseline, to ask one question per screen ([design guide](../DESIGN.md)). That redesign is separate from this sprint. The Week 1 screen follows it.

![Week 1 flowchart](sprint-2-week-1-flowchart.svg)

## 1. Start the app

You need Node 22.18 or newer, Varial or xBull, and two Testnet accounts with free test XLM: one employer and one worker. Use test-only wallets.

```bash
npm install
npm run sprint2:test
npm run dev
```

Open the address Vite prints, normally `http://localhost:5173/`. Use `localhost` rather than `127.0.0.1`, which xBull's extension does not support.

**Result:** all Sprint 2 tests pass and Sweldo opens.

## 2. See that the log is off

1. Open `http://localhost:5173/#/activity`.
2. Read **Keep a record of your test?** The three slots are empty: nothing is being recorded.
3. Click **Payroll locked**.

**Result:** a sample opens, showing every field a record can hold. It is an example, not your activity.

In the app, the same page opens from the footer of **Overview** and **Pay your team**, from the wallet menu on every page, and from **Keep a record first** in the wallet picker.

## 3. Turn it on and connect a wallet

1. Click **Turn on the activity log**. It answers **Your activity log is on.** and the slots get a violet ring.
2. Click **Connect wallet**. The picker says **Your activity log is on, so this connection will be recorded.**
3. Choose your employer wallet and approve.

**Result:** **1 record so far, kept only in this browser.** The line **Wallet connected** has a filled slot. Click it to see the wallet you chose, Testnet and a random session ID. Your address is not in it.

## 4. Lock a payroll

1. Open **Pay your team**. If Sweldo asks what brings you here, choose **Paying my team** and click **Continue**. Otherwise click **Start a payroll**.
2. Keep the sample name and click **Next: their wallet**. Paste the worker's address.
3. Click **Next: the amount**, enter `3`, then **Next: anyone else?** and **That's everyone**.
4. Turn the wheel to **Every minute** and click **Next: how many**. Choose `3`, then **Next: the first one**. Choose **Right away**, then **Check it over**.
5. Click **Lock payroll on Stellar** and approve. If the payroll registry is set up, a second, optional approval follows.
6. Click **Done**. Open the wallet menu, which shows your address at the top right, and click **Activity log is on**.

**Result:** **2 records so far.** The newest is **Payroll locked**. Click it, then **See the receipt**: the hash and the time match the ledger.

If Stellar has not listed the transaction yet, the line says **Waiting for Stellar. Not counted yet.** and its slot is ringed, not filled. The app checks twice more over the next few seconds, then whenever you open the log or reload the page.

## 5. Claim as the worker

1. In the wallet menu, click **Disconnect**. Switch your wallet to the worker's account and connect it.
2. Open **My pay**. When it says **It's payday!**, click the **Claim** button and approve.
3. Open the wallet menu and click **Activity log is on**.

**Result:** **4 records so far.** The two new ones are **Wallet connected** and **Pay claimed**.

## 6. Checks that must add nothing

| Do this | Expected |
| --- | --- |
| In a private window, leave the log off, then connect and lock a payroll | The log still asks **Keep a record of your test?** Browser storage has no `sweldo-activity-` entry |
| Decline a connection or a signature | Count unchanged |
| Reload the page | Count unchanged. A restored wallet is not a new connection |
| As the employer, open a past payroll and click **Cancel the rest** | Count unchanged. A cancellation is not a claim |
| Connect a wallet set to Mainnet | Count unchanged |
| Click **Turn it off**, then connect or lock a payroll | Count unchanged. The log says your records are still in this browser |

To look at browser storage in Chrome: right-click the page, choose **Inspect**, then **Application**, **Local storage**.

## 7. What to record

About 2 minutes:

1. The log switched off, and the sample record.
2. Turning it on, connecting, and the first record.
3. Locking a payroll, its record, and the same hash on Stellar Expert.
4. A declined signature that adds nothing.
5. `npm run sprint2:test` passing.

Use your own new Testnet transactions. Do not present test fixtures or older transactions as new activity.

## Local checks, 17 to 19 December 2026

- **Automated:** 38 new tests pass, covering consent, the schema, ledger confirmation, duplicates and the screen. The 103 baseline tests and the redesign's 15 still pass, the build succeeds, and lint has no errors and no new warnings.
- **In the browser:** every step above, and every check in section 6, was run against a simulated Varial wallet and an in-memory ledger. So were claiming as PHPT, a lost reply from Stellar, two open tabs, blocked storage, keyboard use and reduced motion.
- **Sizes:** checked from 320 x 568 to 1440 x 900, and in Safari on the iPhone simulator.
- **Against real Testnet history, read only:** a successful funding and a worker's claim were confirmed. A failed funding, a failed claim and an employer's cancellation were rejected. An unknown hash stayed pending.
- **Not done yet:** no transaction was sent. A run with real Varial and xBull approvals is still needed, and only that produces receipts.
