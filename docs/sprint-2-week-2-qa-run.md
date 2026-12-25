# Sprint 2, Week 2: QA run on Stellar Testnet

A technical test of the activity log and the funding breakdown on **25 December 2026, 11:20 to 11:26 in Manila** (03:20 to 03:26 UTC). Every payment below was built, approved and sent through Sweldo's own screens, and is public on Stellar Testnet.

**What it is not.** No person took part. A script pressed the buttons, the wallets were made for this run and thrown away after it, and a stand-in answered in place of Varial's extension. It signed what Sweldo asked for, which is why the file says `varial-extension`. None of this counts as users or adoption, and it doesn't replace the runs with the real Varial and xBull in Week 3.

## Result

| What the SOW asks for | What happened |
| --- | --- |
| At least six confirmed funding and claim events whose hashes match Horizon | 8: 3 payrolls and 5 claims. All of them match |
| A duplicate replay adds no confirmed event | All 8 were written into the log again under new IDs and reported a second time. Still 8 |
| Rejected, failed and pending actions are not counted | None was. See [what was left out](#what-was-left-out) |
| Opt-out stops collection | A payroll locked after it is on Stellar, and not in the log or the file |
| No names, emails, passwords or seeds are exported | The file was searched for the address and the key of every wallet used, for the workers' names and for `@`. It has none of them |
| The payout asset and the XLM are told apart | Short of both, then of XLM only, then covered. See [the funding breakdown](#the-funding-breakdown) |

## The 8 payments

[This file](sprint-2-week-2-qa-run.csv) is what **Download as CSV** saved, line for line: 11 records, of which 3 are wallet connections. The times are the ledger's own.

| Closed (UTC) | What | Receipt |
| --- | --- | --- |
| 03:21:24 | Payroll of 300 USDC in 3 paydays | [`2c13a7dc…420e99`](https://stellar.expert/explorer/testnet/tx/2c13a7dc9e95a3b398c25137a67f300e54de4ca3c9b53bf99af33934d7420e99) |
| 03:21:54 | Payroll of 6 XLM in 2 paydays | [`02f05b33…8ed4a1`](https://stellar.expert/explorer/testnet/tx/02f05b33e846306915c5b347af7388a2f5789c763379e73216a11b45ff8ed4a1) |
| 03:22:24 | Payroll of 3 XLM in 3 paydays | [`10723fa6…87c10f`](https://stellar.expert/explorer/testnet/tx/10723fa674f29deae13a5defab861ebb23a0e311deaa40ac82e079845287c10f) |
| 03:23:29 | Claim of 100 USDC, first worker | [`1149cfd0…a4de9f`](https://stellar.expert/explorer/testnet/tx/1149cfd00a64b06d6d19a1faa6373c202867a0f0269201138588c45afda4de9f) |
| 03:23:44 | Claim of 100 USDC, first worker | [`fd1d80aa…61e9d4`](https://stellar.expert/explorer/testnet/tx/fd1d80aa1b01b57c69e287214b8a3d6406299d2fc244ab7f98f998eaed61e9d4) |
| 03:23:54 | Claim of 1 XLM, first worker | [`0682f479…50eccf`](https://stellar.expert/explorer/testnet/tx/0682f47912f1cf1fdeb69c2480139e84f663e0c90524917d2f5082a8e150eccf) |
| 03:24:09 | Claim of 100 USDC, first worker | [`07c6d381…16d75d`](https://stellar.expert/explorer/testnet/tx/07c6d381e2bfe58c465b66eeb8ff0380499475d946fb7b29803d06998d16d75d) |
| 03:24:39 | Claim of 3 XLM, second worker | [`20daa406…94ae99`](https://stellar.expert/explorer/testnet/tx/20daa406b2be1ffbf2c5a508f37db963f35ed8b3fe24421af3fe6d1ae094ae99) |

Three wallets were connected one after the other in the same tab, so the log says 3 wallet connections and 1 session.

## What was left out

| What happened | On Stellar | In the log and the file |
| --- | --- | --- |
| A wallet connected before the log was turned on | Nothing | No |
| A payroll was refused in the wallet | Nothing | No |
| Stellar hadn't listed a payroll yet. For this case its answer was kept from the page for a few seconds | [`02f05b33…8ed4a1`](https://stellar.expert/explorer/testnet/tx/02f05b33e846306915c5b347af7388a2f5789c763379e73216a11b45ff8ed4a1) | Shown as waiting. A file saved at that moment held only the one payment confirmed so far. Counted once Stellar's answer got through |
| The employer cancelled the last two paydays of a payroll. On Stellar that is the same operation as a claim | [`dcd820d9…b8fbf3`](https://stellar.expert/explorer/testnet/tx/dcd820d9281ef648e20bcef076451b29fc7317972eaec3a79c3a51ac66b8fbf3) | No |
| A claim failed, because that payday had just been claimed from another device | [`1b87eeaa…83eb35`](https://stellar.expert/explorer/testnet/tx/1b87eeaa753b5bbe193e6869f3372394d91f998995e01d88c078c9461f83eb35), failed | No |
| Every payment was replayed | The 8 above | Once each |
| A wallet connected and a payroll was locked after the log was turned off | [`dbb8d275…b4c7fb`](https://stellar.expert/explorer/testnet/tx/dbb8d275f81b3008005564ce722ee29646dfb333b78c59fc7dc99b7fcbb4c7fb) | No. A second download gave the same file |

Clearing came last: the browser kept no record, and all of the above is still on Stellar.

## Check it yourself

This asks Horizon about every payment in the file. It only reads.

```bash
npm run sprint2:reconcile -- docs/sprint-2-week-2-qa-run.csv
```

After one line per record, it says:

```text
Payrolls locked     3
Claims              5
Wallet connections  3
Sessions            1

All 8 payments match Stellar Testnet. None is repeated. Connections and sessions don't count people.
```

With the cancellation, the failed claim and the payroll the log never saw written into the file by hand as claims, it marks those three `WRONG` and gives the reason for each.

Stellar wipes Testnet a few times a year. After that the receipts are gone, and the command says that Stellar does not list them.

## The funding breakdown

The first payroll was 300 USDC in 3 paydays, from a wallet that didn't have enough of either. The USDC is a test asset issued for this run.

| What happened | The line on **Ready to lock it?** | The pay, in USDC | Reserves and fees, in XLM |
| --- | --- | --- | --- |
| A new employer wallet with 250 USDC and 3 XLM | Short by 50 USDC and 1.50003 XLM. | Takes 300 USDC, has 250 USDC, short 50 USDC | Takes 3.00003 XLM, has 1.5 XLM, short 1.50003 XLM |
| 100 USDC arrives from outside Sweldo, then **Check the ledger again** | Short by 1.50003 XLM. More test XLM is free, and has no real value. | Takes 300 USDC, has 350 USDC, left over 50 USDC | Takes 3.00003 XLM, has 1.5 XLM, short 1.50003 XLM |
| **Get free test XLM** | Your wallet covers it, with 50 USDC to spare. | Takes 300 USDC, has 350 USDC, left over 50 USDC | Takes 3.00003 XLM, has 10,001.5 XLM, left over 9,998.49997 XLM |

It could only be locked in the last of the three.
