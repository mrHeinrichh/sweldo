# Sweldo

**Payroll that keeps its promise.** Sweldo is a non-custodial payroll app on Stellar Testnet. An employer signs once to lock an entire pay schedule into protocol-native claimable balances; employees claim each payout (tranche) directly to their own wallet when it unlocks. Employers can cancel only future payouts before payday, while unlocked pay remains protected.

Sweldo now includes a Soroban Payroll Registry contract. The contract records payroll schedule proof metadata on Stellar Testnet, while Stellar native claimable balances continue to execute the actual non-custodial payout flow.

## Why Stellar

Sweldo uses Soroban for registry/auditability and Stellar native operations for payout execution:

- `createClaimableBalance` locks each salary payout with mutually exclusive employee and employer time predicates.
- `claimClaimableBalance` moves unlocked pay directly to the employee.
- Before payday, the employer can use the same operation to return an unearned future payout to the funding wallet.
- `contracts/payroll_registry` is a Soroban contract that stores schedule proof references: employer, worker, amount, asset code, cadence, claimable balance ID, and payout transaction hash.
- Your wallet signs every transaction; the app never sees private keys.
- Horizon provides the employee's live vesting timeline.
- Issued assets use standard Stellar trustlines.

## Run locally

Requirements: Node 22.18+, [Varial](https://varialwallet.com/) or [xBull](https://xbull.app/) for the local Week 4 flow, and a funded Testnet account.

```bash
npm install
npm run dev
```

The app uses XLM by default. The switch inside **Total pay** on **Pay your team** offers XLM and, when configured, USDC (the controlled Test-USDC asset). It selects the asset for the whole payroll. Choose USDC explicitly for the USDC-to-PHPT flow: a worker who is paid USDC can claim it as USDC or as PHPT. Use the existing Week 1/2 configuration helpers for the controlled issuer. No real funds are supported. Historical payouts keep their actual ledger asset when the draft selection changes.

### Free test money

**Refill my wallet**, first in the wallet's menu, shows the wallet's XLM, USDC and PHPT and refills the first two, 10,000 at a time. XLM comes from Friendbot. USDC comes from Stellar's own Testnet market in one wallet approval, for about 1 test XLM. The last page of a payroll offers the same as **Get free USDC** when the wallet is short. There is no server and no secret key behind it, so it works the same locally, on previews and on the live site.

It needs two standing offers by the issuers of the test assets. Without them the website leaves the offer out.

```bash
npm run market:check   # what the market gives right now; changes nothing
npm run market:open    # puts up what is missing, signed with the Testnet keys of `npm run week1:setup`
```

Stellar resets Testnet now and then. Afterwards run `npm run week1:setup` and `npm run market:open` again. The issuers keep their addresses.

## Soroban contract

The Soroban contract lives in `contracts/payroll_registry`.

```bash
npm run contract:test
npm run contract:build
```

Deploy to Stellar Testnet with the Stellar CLI:

```bash
stellar network add --global testnet \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015"
stellar keys generate --global sweldo-deployer --network testnet
stellar contract deploy \
  --wasm target/wasm32v1-none/release/sweldo_payroll_registry.wasm \
  --source sweldo-deployer \
  --network testnet
```

Set the resulting `C...` contract ID as `VITE_PAYROLL_REGISTRY_CONTRACT_ID` for the web app and submission materials.

Current Testnet deployment:

- Contract ID: `CDAGOOIBW7EUHHHOXXNMFT23YWPE5F352HGKJOFCURU6S2KDG3XQLHUC`
- Wasm hash: `01a64d7e028d336ce305611cb254ddc714e3063c6367ee7a352e6b17681c6e57`
- Wasm upload transaction: `https://stellar.expert/explorer/testnet/tx/cd499f788185ba9fe89d4edffede0e5941926fb1f5f06ac3315aad9d3976a647`
- Contract deploy transaction: `https://stellar.expert/explorer/testnet/tx/a7a4cc42eccc449b83d9a76ccf6db1a77615dfac4922c2cb3f39d14a51966acc`

## Demo flow

1. Open **For employers** and connect a funded Varial Testnet account.
2. Enter the employee's public key, amount, tranche count, and cadence.
3. For a live demo, select **Every minute** and fund the schedule.
4. Switch Varial to the employee account and open **For employees**.
5. Watch the countdown reach zero, then claim the unlocked balance.
6. Follow the Stellar Expert links to verify every transaction and balance on-chain.

To demonstrate offboarding, create a schedule with multiple future payouts, stay connected as the employer, and select **Cancel remaining payroll** in Recent schedules. The app excludes payouts whose payday has already arrived.

## Instaward Week 1: PHPT path-payment validation

Week 1 is implemented as a local Testnet harness. It creates controlled PHPT and test-USDC assets, seeds a direct Stellar DEX offer, executes a USDC-to-PHPT strict-send path payment, and stores the transaction evidence in the ignored `.sweldo-local` directory.

```bash
npm run week1:all
```

See [`docs/week-1-testnet-demo.md`](docs/week-1-testnet-demo.md) for the flow chart, individual commands, expected balances, and verification steps. The test-USDC asset has no real value and is not Circle-issued USDC.

## Instaward Week 2: Worker claim-and-convert

The worker UI can claim a scheduled payout as PHPT for the configured Week 1 test-USDC/PHPT pair. It first checks the wallet, the payday, the XLM and the rate, and names whatever is in the way. Then it previews a quote with a 1% slippage limit, adds missing trustlines, combines the claim and path payment in one Testnet transaction, and displays a transaction-hash receipt.

```bash
npm run week2:test
npm run week2:configure
npm run week2:dev
```

Tests run locally without sending transactions. The dev server uses ignored `.env.week2.local`. See [the Week 2 flowchart and demo guide](docs/week-2-claim-convert-demo.md) for Testnet preparation, browser steps, expected results, failure checks, and a recording script. The test command requires Node 22.18+.

## Instaward Week 3: Ledger/Horizon payroll state

The employer dashboard reconstructs schedules, balance IDs, payout claims/cancellations and future-payout eligibility from Horizon operation history, creation effects and live claimable balances. A fresh browser can inspect any employer's public Testnet address without copying stored schedules. CSV or spreadsheet paste imports a validated roster into the existing batch funding form.

```bash
npm run week3:test
npm run week3:dev
npm run week3:inspect -- EMPLOYER_PUBLIC_KEY
```

See [the Week 3 flowchart and step-by-step demo](docs/week-3-ledger-payroll-demo.md) and [sample roster](docs/week-3-roster-example.csv). The inspect command only reads Horizon. Worker names are optional session labels; recovered payroll state uses public addresses and ledger records. The development server runs locally; wallet-signed demo transactions use Stellar Testnet.

## November 2026 maintenance update

Freighter is now **Varial**. Sweldo uses Stellar Wallets Kit **2.8.0** with its `VarialModule` and the official `@stellar/varial-sdk` **7.0.0**. Wallet labels, installation links, signing prompts, tours and both clients’ guides use the new name. Existing session IDs, the `freighterwallet://wc-redirect` mobile scheme and Android package remain compatible; receipt verification accepts both `varial` and historical `freighter` entries. See the [official rebrand announcement](https://stellar.org/blog/foundation-news/freighter-is-now-varial).

```bash
npm ci
npm test
npm run lint
npm run build
npm run flutter:wallet-kit
```

`npm test` runs all Week 2–4 regression suites. The Flutter wallet-kit build also refreshes the vendored Varial SDK used for silent extension detection. Copy `.env.example` to `.env.local` for XLM defaults, or run `npm run week4:configure` after preparing the controlled Testnet assets to enable USDC/PHPT conversion. Flutter’s compatible dependencies are refreshed; use Flutter 3.47+ / Dart 3.13+. The Cupertino page-transition import is included for the current SDK. See the [maintenance verification notes](docs/maintenance-2026-11.md) for checks and remaining items.

## Connect with Varial Mobile

**Connect wallet** takes three small steps: get Varial, say yes in it, and be on Test Net. Each is a page
that plays how it's done on Varial's own screens (`src/features/wallet/shots.tsx`), and one that's already
done never comes up. A wallet that is on Main Net keeps the sheet open until it has been switched. xBull is
there as another choice.

The browser extension works as before. The Varial app pairs over WalletConnect:

- **On a phone**, the tap opens Varial through its registered link (`freighterwallet://wc-redirect`),
  also when the browser poses as a computer ("Desktop site"). If Varial isn't installed, the sheet says
  where to get it. A tablet offers the same button with a QR code beside it.
- **On a computer**, the first connection takes one scan of a QR code from the app. After that Sweldo
  asks that phone over the same connection: open Varial, tap **Confirm**, and the page carries on. The
  code stays beside the request for any other phone or account.

Varial has no notifications, so on a computer it has to be opened by hand. A phone stays known for 7
days after it was last used, until somebody picks **Forget this phone** or removes Sweldo in Varial.
Signatures happen in the app too, and the page says so while one is waiting. A paired session survives
reloads.

Pairing needs `VITE_WALLETCONNECT_PROJECT_ID`; without it the option shows as not set up.

## Guide

A highlighting guide walks through the app: it dims the page, spotlights one control at a time, and
explains it, switching between the home, employer and pay pages as it goes. Highlighted controls stay
usable (turn the wheel mid-tour). It opens any time from the compass in the top bar; → / ← move,
Esc closes.

## One question at a time

Creating a payroll is eight short questions, each on its own screen: who, their wallet, how much,
anyone else, how often, how many, starting when, then a review to lock it. Each has its own address
(`/#/employer/new/often`), so a phone's back gesture returns to the question before. The button that goes
on always says **Next**, a line with a moving picture says the one thing to do, and closing keeps the draft.

How often, how many and when are picked on the **feed wheel** (`src/ui/Dial.tsx`): the sprocket strip
of payroll paper wrapped round a drum. The chosen value sits at the punched hole with the next ones
already in view. Drag or flick it, tap a neighbour, scroll over it, use the arrow keys, or type a
number. The line above the button shows what the choice means as it turns. "On a date" and "Choose the
last payday instead" open a calendar, and the count stops at what one signature can hold for the team.

The review says the whole payroll in one sentence; tapping an answer in it opens that question alone. It also checks
transaction capacity, whether the connected wallet covers the total plus payout reserves, and anything
still missing. On wide screens the pay slip prints beside the questions as they're answered.

**My pay** puts the next payday in front on the same wheel, counting down, with one button that claims
it when it arrives.

A new payroll opens with a sample name, pay and schedule. Wallet addresses are never invented, and a
draft someone has started is kept until it's locked.

## Web app and Flutter app

> **Leave Flutter out of changes.** Since 17 December 2026, new work goes into the web app only. The
> Flutter app (`sweldo_flutter/`) stays as it is, with the earlier design, and isn't updated to match
> unless someone asks for Flutter by name.

[`DESIGN.md`](DESIGN.md) is the design reference for the web app: principles, what to avoid, tokens,
signature elements, patterns and copy.

Until then the two rendered the same screens, so their code still lines up. They also reach Varial
differently: the web uses the browser extension or WalletConnect for the Varial app, while
iOS and Android open the Varial app directly.

Where each part lives:

| Web (`src/`) | Flutter (`sweldo_flutter/lib/`) |
| --- | --- |
| `styles/tokens.css` | `core/theme/` |
| `ui/` (button, paper, stamp, motion, sheet, dialogs) | `core/widgets/`, `core/motion/` |
| `app/` (shell, hash router) | `app/shell/`, `app/router/` |
| `state/` (wallet, account, payroll form, schedules, payouts) | `features/*/bloc/` |
| `features/home`, `payroll`, `payouts`, `conversion`, `story`, `tour`, `wallet` | `features/*/view/` |
| `lib/` (Stellar, Varial, claim-and-convert) | `features/*/data/`, `core/stellar/` |

## Configuration

| Variable | Purpose |
| --- | --- |
| `VITE_ASSET_CODE` | Issued asset code such as `USDC` |
| `VITE_ASSET_ISSUER` | Issuer's Stellar public key |
| `VITE_PHPT_ISSUER` | Controlled PHPT Testnet issuer; enables conversion for the configured USDC issuer |
| `VITE_TEST_SAVE_URL` | Address that saves shared tests; people must agree before connecting when it is set |
| `VITE_TEST_FORM_URL` | Google Form that opens with someone's Stellar links filled in |
| `VITE_WALLETCONNECT_PROJECT_ID` | Turns on **Varial Mobile**: a QR code the first time on a computer, a deep link on phones. Free at [dashboard.reown.com](https://dashboard.reown.com); add your site's domain there. |

`VITE_ASSET_CODE` and `VITE_ASSET_ISSUER` are both required for issued-asset mode. If omitted, Sweldo uses native XLM. The first time a worker claims an issued asset, the same approval adds its trustline to their wallet.

## Architecture

The app is fully client-side (React on the web, Flutter on phones). The web client builds payout operations, the connected wallet signs them, and the signed transaction is submitted to Stellar Testnet through Horizon. The existing Soroban Payroll Registry stores optional proof metadata. The web employer dashboard reconstructs payroll schedules, balance IDs and claim/cancellation status from Horizon; worker names remain optional session labels. Private keys never enter the app.

## Week 4 Local Wallets Kit Validation

The web integration uses Stellar Wallets Kit 2.8.0 with Varial and xBull, preserving the configured Varial Mobile adapter. Shared Testnet/account/envelope checks cover existing payroll, claim-and-convert, cancellation and Soroban proof signing. The existing Flutter app has matching ledger reconstruction, CSV import and wallet/signing behavior; see the [Flutter parity demo](docs/flutter-web-parity-demo.md). No new contract or mainnet work is included.

```bash
npm run week4:configure
npm run week4:test
npm run week4:dev -- --port 5174 --strictPort
```

Open the local address printed by Vite. Follow the [Week 4 demo and test guide](docs/week-4-wallets-demo.md), [flowchart](docs/week-4-flowchart.svg), and [verification package checklist](docs/week-4-verification-package.md). xBull cannot report its current network; every request explicitly targets Testnet and returned signatures are verified for that network. The Week 4 source and guides were merged in [PR #8](https://github.com/mrHeinrichh/sweldo/pull/8). A [demo recording](https://drive.google.com/file/d/1b8a5aGYPnLdT1uSq54mbWJX-d-z0HCRu/view?usp=sharing) is available. Pushes to this branch trigger a Vercel preview; use the [Vercel deployment check](https://github.com/mrHeinrichh/sweldo/commits/heinric/week-4-wallets-kit) to find the build for the exact revision. Final wallet-by-wallet transaction-hash verification remains pending.

## Instaward Sprint 2, Week 1: opt-in activity log

The **activity log** (`/#/activity`) lets people keep a record of what they test. It asks one question, is off until they turn it on, and stays in their browser. It records three events: a wallet connection, a locked payroll and a worker's claim. Payrolls and claims count only once Horizon shows the transaction succeeded. Open it from the footer, the wallet menu or the wallet picker. Web only.

```bash
npm run sprint2:test
npm run dev
```

See the [step-by-step demo](docs/sprint-2-week-1-demo.md), the [event schema](docs/sprint-2-activity-event-schema.md), the [Sprint 1 baseline](docs/sprint-2-baseline.md) and the [specification for the Week 2 and 3 readiness components](docs/sprint-2-readiness-spec.md).

## Instaward Sprint 2, Week 2: funding breakdown, summary and export

Before a payroll is locked, **Ready to lock it?** shows what it takes against what the wallet can spend. The pay and the XLM for reserves and fees are kept apart, and the balance is read again when asked. The activity log now adds its records up, saves them as a CSV file once Stellar has confirmed every payment in it again, and can be cleared. Web only.

```bash
npm run sprint2:test
npm run sprint2:reconcile -- docs/sprint-2-week-2-qa-run.csv
```

See the [step-by-step demo](docs/sprint-2-week-2-demo.md) and the [QA run on Testnet](docs/sprint-2-week-2-qa-run.md), whose file the second command checks.

## Instaward Sprint 2, Week 3

**Claim as PHPT** checks the wallet, payday, spendable XLM, and rate before asking for approval. Follow the [Week 3 demo](docs/sprint-2-week-3-demo.md), see the [flowchart](docs/sprint-2-week-3-demo.md#flowchart) and [before/after screenshots](docs/sprint-2-week-3-demo.md#before-and-after), or run the [ten acceptance tests](docs/sprint-2-acceptance-tests.md) and [Varial and xBull wallet matrix](docs/sprint-2-week-3-wallet-qa.md).

```bash
npm run sprint2:acceptance
npm run sprint2:wallet-matrix
```

## Sharing tests on Testnet

When it is switched on, people agree to share their test before they connect a wallet, and answer four short questions after their first payroll or claim before they go on. Their Stellar links are filled in for them and saved with their answers to a Google Form, a sheet and a Drive folder for each tester. It is off by default and separate from the activity log. See [how it works and how to turn it on](docs/test-sharing.md).

## Safety and current scope

- Testnet only; this build does not represent real USDC or production payroll.
- Soroban registry records proof metadata only; it does not custody funds or replace claimable balances.
- New schedules allow the employer to cancel only future payouts before payday. At payday, the employer predicate expires and the employee predicate activates.
- Schedules created before cancellation support remain irrevocable because existing on-chain claimants cannot be edited.
- Unlocked or claimed pay cannot be cancelled through Sweldo.
- One transaction supports up to 50 tranches in the UI, leaving room below Stellar's 100-operation limit.
- A claimable balance adds ledger reserve requirements for its creator.
- Testnet can reset, so demo accounts and balances may need reseeding.

## Roadmap

- Local anchor integrations and real regional assets
- Broader asset support and liquidity for claim-and-convert
- Persistent team administration and payroll roles
- Team-level offboarding policies and approval workflows
- Mainnet hardening, compliance, and independent security review

Built for the APAC Stellar Hackathon 2026.
