# Sprint 2 baseline

Recorded on 17 December 2026 (Asia/Manila), before any Sprint 2 change. It fixes what Sprint 1 already delivered, so later work can be compared with it.

## Revision

| Item | Value |
| --- | --- |
| Commit | `927a4879fcaf287e53012c4a6aaed0293f0d5bc4` on `main` |
| Live site | [getsweldo.com](https://getsweldo.com) is built from the same commit. The deployed bundle names it |
| Rollback reference | The same commit |
| Sprint 1 pull requests | [#1](https://github.com/mrHeinrichh/sweldo/pull/1) to [#10](https://github.com/mrHeinrichh/sweldo/pull/10), all merged. Week 4 is [#8](https://github.com/mrHeinrichh/sweldo/pull/8) |

## Configuration

| Item | Value |
| --- | --- |
| Network | Stellar Testnet, `https://horizon-testnet.stellar.org` |
| Payroll registry | `CDAGOOIBW7EUHHHOXXNMFT23YWPE5F352HGKJOFCURU6S2KDG3XQLHUC`, present at ledger 6291522 |
| Test-USDC issuer | `GASWHRKW7OTWP2YAY4IFMRLUSDIHHYOROTLPCWAKF3OC5GOOZFAHIOCB` |
| PHPT issuer | `GBCCVYORYYZU5KZMKHCWDOYSZX2IYNCUHGLFERCZC4LHKISYQQZT5UVH` |
| Conversion route | Available: 25 test-USDC quoted 25 PHPT |
| Wallets | Stellar Wallets Kit 2.8.0, Varial SDK 7.0.0, xBull through the kit |
| Other versions | Stellar SDK 16.4.1, React 19.3.1, TypeScript 6.0.3, Vite 8.3.8 |

**To do before the Week 4 release:** the live site has the registry but not `VITE_ASSET_CODE`, `VITE_ASSET_ISSUER` or `VITE_PHPT_ISSUER`. It therefore offers XLM payroll only, and **Claim as PHPT** does not appear there. Deliverable 3 needs the conversion on the release build.

## Checks

Run on a clean install of the commit above, with Node 26.6.0. The project requires Node 22.18 or newer.

| Check | Result |
| --- | --- |
| `npm test` | 103 pass: 19 for Week 2, 12 for Week 3, 45 for Week 4, 27 for links, progress, wallets and rosters |
| `npm run build` | Passes, with the existing large-bundle notice |
| `npm run lint` | 0 errors, 43 existing warnings |
| `npm run contract:test` | 2 pass |
| Flutter | Not run. Sprint 2 is web only and leaves the mobile app unchanged |

These are automated and read-only checks. No transaction was sent.

## What exists and what is new

| Area | Delivered in Sprint 1 | New in Sprint 2 |
| --- | --- | --- |
| Wallets | Varial and xBull through Wallets Kit, Varial app pairing, signing checks | Nothing |
| Funding payroll | Batch payouts in XLM or test-USDC, roster import, a one-line balance check | Required, available and shortfall breakdown with a refresh (D2, Week 2) |
| Claiming pay | Claims, and USDC to PHPT conversion in one transaction | Checklist of what the conversion needs (D2, Week 3) |
| Ledger | Payroll rebuilt from Horizon, cancellation rules, registry proof | Funding and claims confirmed against Horizon before they count as activity (D1) |
| Activity | None | Opt-in, three events, export, summary and clearing (D1, Weeks 1 and 2) |
| Tests | The 103 above | Separate tests for D1 and D2, never relabelled old ones (D3) |
| Release | Live Testnet app | Release manifest, receipts and demo tied to one commit (D4) |

## What must not change

Sprint 2 does not touch how transactions are built, who can claim or cancel a payout and when, the signing checks, or the registry contract.
