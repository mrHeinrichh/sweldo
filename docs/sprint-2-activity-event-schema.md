# Sprint 2, Deliverable 1: activity event schema

Version 1, December 2026. Code: [`src/lib/activity/`](../src/lib/activity/). Checks: `npm run sprint2:test`.

The activity log is an opt-in record of what someone did in Sweldo on Stellar Testnet. It is kept in that person's browser. There is no analytics backend.

## Consent

Recording is off until the person presses **Turn on the activity log**. While it is off, Sweldo saves no record, creates no session ID and asks Horizon nothing by itself. Records saved before can still be downloaded, and that checks them with Horizon again. Nothing that happened while it was off is added later. Turning it off stops recording at once, including for a transaction that is still being checked.

## The three events

| `type` | Shown as | Recorded when | Confirmed by |
| --- | --- | --- | --- |
| `wallet_connected` | Wallet connected | The person approves a wallet connection on Testnet | The wallet |
| `schedule_funding_confirmed` | Payroll locked | The transaction that locks a payroll is confirmed | Horizon |
| `worker_claim_confirmed` | Pay claimed | A worker's claim is confirmed, with or without PHPT conversion | Horizon |

A wallet restored from an earlier visit is not a new connection. Cancellations are not recorded: they are neither funding nor a worker's claim.

## Fields

| Field | Value |
| --- | --- |
| `schemaVersion` | `1` |
| `eventId` | Random UUID for this record |
| `type` | One of the three types above |
| `time` | UTC, ISO 8601. Funding and claims use the time their ledger closed |
| `sessionId` | Random UUID for one browser session |
| `wallet` | `varial-extension`, `varial-app` or `xbull` |
| `network` | `testnet` |
| `transactionHash` | 64 lowercase hex characters. Funding and claims only |

A record with any other field is rejected, so a name, email, wallet address, password or recovery phrase cannot enter the log.

Sample records. The IDs, times and hashes are made up; they are not receipts.

```json
[
  {
    "schemaVersion": 1,
    "eventId": "a7d3f0c1-5b82-4e69-8c14-9f6e2d0b7a53",
    "type": "wallet_connected",
    "time": "2026-12-17T04:28:41.120Z",
    "sessionId": "c2f1b6d8-03a9-4e57-8b1c-6d9e4a7f2035",
    "wallet": "varial-extension",
    "network": "testnet"
  },
  {
    "schemaVersion": 1,
    "eventId": "5e0c7a52-8d41-4f6b-9a3e-2b7d10c4f8a6",
    "type": "schedule_funding_confirmed",
    "time": "2026-12-17T04:30:05.000Z",
    "sessionId": "c2f1b6d8-03a9-4e57-8b1c-6d9e4a7f2035",
    "wallet": "varial-extension",
    "network": "testnet",
    "transactionHash": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  },
  {
    "schemaVersion": 1,
    "eventId": "e91b4d27-7f06-4c3a-a58d-1c2e8b5f9047",
    "type": "worker_claim_confirmed",
    "time": "2026-12-17T04:33:20.000Z",
    "sessionId": "40d8e6b3-92c7-4a1f-b6e5-8f7a3c0d1b29",
    "wallet": "xbull",
    "network": "testnet",
    "transactionHash": "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"
  }
]
```

## Ledger confirmation

After the wallet signs and Horizon accepts a transaction, it is held as **pending**. It becomes an event only if Horizon then shows all of the following:

1. The transaction exists and `successful` is `true`. Horizon also lists the operations of failed transactions, so finding the operation is not enough.
2. For funding, it contains a payroll payout: a claimable balance the worker can claim from payday and the employer can cancel before it.
3. For a claim, the claimed balance came from such a payroll, and the claimant is its worker. An employer cancelling a payout uses the same ledger operation, so the claimant is compared with the payroll that created the balance.

| Horizon's answer | Result |
| --- | --- |
| Confirmed and matching | One event |
| Failed, or a different action | Dropped |
| Not listed yet | Stays pending. Checked twice more within seconds, then whenever the log is opened or Sweldo is loaded |
| Not listed an hour later | Dropped. Sweldo's transactions are only valid for 3 minutes |
| Horizon unreachable | Stays pending until Horizon answers |

Pending transactions are never counted as events.

## Duplicates

An event is added once per `eventId` and once per `transactionHash`. A reload, a second tab, a retry or the same hash reported as a different type adds nothing. Neither does a copy written straight into the browser's storage.

## Summary

The log adds its records up in four counts, which are never added together:

| Count | What it counts |
| --- | --- |
| Payrolls locked | `schedule_funding_confirmed` records |
| Claims | `worker_claim_confirmed` records |
| Wallet connections | `wallet_connected` records |
| Sessions | Different values of `sessionId` in those records |

A failed, rejected, cancelled or pending action has no record, so it is in none of them. A payment that the export can't confirm on Stellar stops being counted. The exported file gives the same four numbers.

## Export

**Download as CSV** saves the log as one file, `sweldo-activity-YYYY-MM-DD.csv`, on that person's device. It is not sent anywhere.

Before the file is written, Horizon is asked about every funding and claim again, by the same rules as when it was recorded:

| Horizon's answer | In the file |
| --- | --- |
| Confirmed and matching | One line, with the time its ledger closed |
| Failed, a different action, or not listed | Left out. The app says how many, and stops counting them |
| Unreachable | Nothing is saved, and the app says so |

Pending transactions are never in the file. A repeated `eventId` or `transactionHash` is written once.

One line per record, oldest first:

| Column | Value |
| --- | --- |
| `time_utc` | `time` |
| `event_type` | `type` |
| `confirmed_by` | `horizon` for funding and claims, `wallet` for connections, which are not on the ledger |
| `transaction_hash` | `transactionHash`. Empty for connections |
| `wallet`, `network` | The same |
| `session_id`, `event_id`, `schema_version` | `sessionId`, `eventId`, `schemaVersion` |

To hold a saved file against Stellar again, away from the browser that made it:

```bash
npm run sprint2:reconcile -- sweldo-activity-YYYY-MM-DD.csv
```

It refuses a file with any line Sweldo would not have written, asks Horizon about every payment, and names each one that is repeated, has the wrong time or isn't confirmed. It only reads. [A file from a real Testnet run](sprint-2-week-2-qa-run.md) is included.

The sample records above, exported:

```csv
time_utc,event_type,confirmed_by,transaction_hash,wallet,network,session_id,event_id,schema_version
2026-12-17T04:28:41.120Z,wallet_connected,wallet,,varial-extension,testnet,c2f1b6d8-03a9-4e57-8b1c-6d9e4a7f2035,a7d3f0c1-5b82-4e69-8c14-9f6e2d0b7a53,1
2026-12-17T04:30:05.000Z,schedule_funding_confirmed,horizon,0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef,varial-extension,testnet,c2f1b6d8-03a9-4e57-8b1c-6d9e4a7f2035,5e0c7a52-8d41-4f6b-9a3e-2b7d10c4f8a6,1
2026-12-17T04:33:20.000Z,worker_claim_confirmed,horizon,fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210,xbull,testnet,40d8e6b3-92c7-4a1f-b6e5-8f7a3c0d1b29,e91b4d27-7f06-4c3a-a58d-1c2e8b5f9047,1
```

## Turning it off and clearing it

These are two separate choices, and neither does the other.

| | **Turn it off** | **Clear them** |
| --- | --- | --- |
| New records | Stop at once, for all three types | Go on as before, on or off |
| Saved records | Stay, and can still be downloaded | Removed from this browser. The app says how many, and that it can't be undone, before it does |
| Transactions still being checked | Forgotten | Forgotten. One that is confirmed later doesn't come back as a record |
| Session ID | Removed | Removed. What is recorded next belongs to a new session |
| Other open tabs | Follow | Follow |

Neither changes anything on Stellar. Payrolls, claims and their public receipts stay as they are.

## Where it is kept

| Browser storage | Key | Holds |
| --- | --- | --- |
| Local | `sweldo-activity-consent-v1` | When recording was turned on. Removed when it is turned off |
| Local | `sweldo-activity-log-v1` | Events and pending transactions. Removed when they are cleared |
| Session | `sweldo-activity-session-v1` | The session ID. Gone when the tab closes, recording is turned off or the records are cleared |

## Limits

- The log is not the payroll source of truth. Payroll state is still rebuilt from Horizon, and anyone can check a hash there.
- People can edit their own browser storage, so the export asks Horizon about every hash again. That proves the payroll or the claim happened, not whose it was: the log holds no address to compare.
- A session is a browser tab, not a person, and a wallet is not a verified person.
- A transaction hash is public and leads to the wallets and amounts in it. The app says so before anyone turns the log on.
- xBull cannot report its network. Sweldo asks it for Testnet and checks the signature against Testnet.
- If Horizon times out while a funding transaction is being submitted, Sweldo has no hash and records nothing, even if it lands later. The log can undercount but not overcount.
