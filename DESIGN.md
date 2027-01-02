# Sweldo design guide

The reference for every screen in the web app (`src/`). When this guide and a screen disagree, fix
the screen.

> **Web only. Leave Flutter out.** Since 17 December 2026 the Flutter app (`sweldo_flutter/`) isn't
> part of changes. It stays as it is, with the earlier stepped design. Don't port new work to it, and
> don't update it to match this guide, unless someone asks for Flutter by name.

## Principles

Sweldo is made for somebody's first time: their first wallet, their first payroll, often their first
minutes with anything on a blockchain. It asks for one thing at a time, shows how it is done, and lets
people feel what comes next.

1. **One question per screen.** Each screen asks one question, says in one short line what to do, takes
   one answer and has one main button. If a screen needs two answers, it is two screens.
2. **Next means next.** People look for one word, so the button that goes on always says "Next" and
   nothing else. It never names what is coming. Only a button that does something real says what it does:
   "Lock payroll", "Claim 400 XLM", "Send". Whatever is left to do is a step like the ones before it, never
   something that waits behind a "Done".
3. **Show it.** Whatever has to be done is shown being done: a moving picture beside the line that says it,
   and for anything in another app, that app's own screens with a finger on the right button.
4. **Anticipation.** The next choice is always in view before it is chosen, the top of the page says how
   far along it is ("Step 2 of 9"), and the result of an answer updates while it is still being made.
   Nothing arrives without warning.
5. **Say it like a person.** Questions are the ones you would ask out loud, using the person's name
   once it is known: "What is Ana's wallet address?" Someone who has never used crypto should understand
   every label.
6. **Big type, quiet page.** The answer is the largest thing on screen, and what to do comes right after
   it. No second accent colour, and no decoration: a picture is there because it shows what to do.
7. **Thumb first.** Screens are designed at 375pt wide and fit without scrolling. The main button
   sits at the bottom, and stays above the keyboard. Desktop is the same screen with the payroll
   printing beside it, never a denser one. On anything wider than a phone no thumb is waiting at the
   bottom, so the button follows its answer.
8. **Motion answers people.** A wheel leans back before it rolls, rolls the way you push it, and
   settles onto its hole. Questions roll up for the next and down for the last. Nothing fades and
   slides up merely because it entered the viewport. The pictures that show what to do go on by themselves,
   with a rest after every turn, and stand still with reduced motion. The overview page adds one load sequence that
   runs once, the live numbers that keep ticking, and the strip of who Sweldo is built with, which
   drifts slowly, runs with the page's scroll and stops for a pointer, its pause button or reduced motion.
9. **Respect everyone.** 44pt touch targets, visible keyboard focus, AA contrast, reduced motion
   honoured everywhere.

## Don't

These read as templated or "AI-made" and are off-brand for Sweldo:

- Crypto clichés: coins, rockets, moons, blockchain cubes, neon, cyberpunk, holograms.
- Gradient blobs, glassmorphism, glows, sparkles, confetti, emoji in the interface.
- All-caps eyebrow labels, gradient text, one highlighted word in a headline.
- The SaaS card kit: every block in an identical rounded card with the same soft shadow.
- Meta strings joined with middle dots, arrows appended to button labels.
- A second instruction on a page. What else there is to know is said on the page where it's needed.
- A word from inside the machine where a plain one will do: "free test money", not "fund with Friendbot".
- Controls that exist only to demo the app (for example a "Shuffle" button). Demo data should
  simply be there.
- A fade-and-slide-up on every section as it scrolls into view. It is the clearest tell of a
  generated page. One orchestrated load, or a reveal the scroll drives, instead.
- The generated-page palettes: warm cream with a terracotta accent, or near-black with one acid
  accent. Tinted near-black (#0B0B0B, #111) standing in for black.
- Numbered markers (01 / 02 / 03) on anything that isn't genuinely a sequence.
- Lorem ipsum or fake numbers that don't add up. Every sample payroll splits evenly.

## Tokens

Defined in `src/styles/tokens.css`.

| Role | Token | Light | Dark |
| --- | --- | --- | --- |
| Page | `paper` | `#F2F5F0` | `#0F1A2E` |
| Alternate rows | `greenbar` | `#E1EBDD` | `#1C3339` |
| Surfaces | `sheet` | `#FCFDFB` | `#152138` |
| Boxes, and the white band of the paper | `card` | `#FFFFFF` | `#1A2742` |
| Rules and borders | `rule` | `#D2DBCF` | `#2E3D58` |
| Text | `ink` / `ink-muted` / `ink-faint` | `#14213A` / `#52607A` / `#7D8799` | `#F2F5F0` / `#B0BACB` / `#8F9CB3` |
| Links, marks, stamps | `stamp` / `stamp-deep` / `stamp-wash` | `#5B3CC4` / `#452C9E` / `#EDE8FB` | `#B2A3FF` / `#CBC1FF` / `#2C2658` |
| Buttons with white words | `stamp-fill` / `payday-fill` / `danger-fill` | `#5B3CC4` / `#1C7449` / `#B3261E` | `#6B4FDB` / `#1F8050` / `#C2332A` |
| Money that's ready | `payday` / `payday-wash` | `#1C7449` / `#DCEFE2` | `#74D3A0` / `#173B33` |
| Problems | `danger` / `caution` | `#B3261E` / `#8F5207` | `#FF9C93` / `#F0B95A` |

**Dark mode.** The paper and the ink change places: the page is the ink blue the words have in the light, and the
words are the colour of the paper. Violet stays the one accent. Sweldo is light until somebody turns the switch in
the wallet's menu, and stays as they left it in that browser.

- No page names a colour. It uses a token, or a tint of one (`rgb(var(--ink-rgb) / .06)`), so both modes are right
  at once. A test fails on a colour written anywhere else.
- White words need a `-fill`. The violet and green for words on a dark page are too light to carry them.
- Shadows use `--shade`, which is black in the dark. Light never glows round a box.
- `.on-paper` keeps its part light, and is only for what is light by nature: the tutorial and the story, partners'
  logos, a tester's recording, a code a camera has to read, and the wallet's own screens.
- Without a wallet there is no menu, so the footer carries "Turn off dark mode" while it's on.

**Type.** Archivo for the interface, IBM Plex Mono only for keys and hashes people compare
character by character, Manrope ExtraBold only in the "sweldo." wordmark.
Scale: 12 caption, 14 body small and labels, 16 body, 18 to 22 what to do, 21 title, 24 amount,
36 headline, 48 to 60 display. Headlines run 800 weight with negative tracking.

**Display.** Every page's title is one size, `--page-title`, at 800 weight and -0.045em: 34 to 46 on
phones, 60 on tablets, 46 to 60 on desktop, a step smaller in short windows. The overview's headline is
44 to 56 on phones and 88 or more on desktop. Answers on the wheel are larger than the title and as
large as the longest one allows, up to 120.

**Space.** 4, 8, 12, 16, 24, 32, 48, 64. One pair of margins, `--page-left` and `--page-right`: 24 on
phones, 40 on tablets, 88 and 32 or more from `lg`. The logo, the title, the answer, the button and the
footer start on the left one. The wallet button and the paper end on the right one. No page sets margins
or a title size of its own. **Radius** follows hierarchy: 6 paper,
10 small fields, 14 panels, 16 boxes for an answer, 22 sheets, and buttons are pills. **Motion:** 160ms quick, 280ms standard,
480ms deliberate, ease-out-cubic to enter, ease-in-out-cubic to move.

**Breakpoints** follow Tailwind: `sm` 640, `md` 768, `lg` 1024 (desktop layout), `xl` 1280.

## Signature elements

Use these sparingly; each one means something.

- **The feed wheel.** The sprocket strip from the edge of payroll paper, wrapped round a drum. It
  comes in from the side of the screen and picks one thing from a list. One per screen. Laid flat,
  the same strip carries a menu.
- **Greenbar paper** with tractor-feed holes: any list that *is* a pay schedule.
- **Punch slots:** empty while ahead of you, ringed where you are or when payday comes, filled
  violet once done. They mark progress through the questions, the state of each payday, and each thing a
  wallet needs before it's asked to approve. The punch on the wheel works the same way while money moves.
- **The violet stamp:** only for something final (Claimed, Locked, Converted).
- **The moving pictures** (`Picture`): ink outlines filled flat with the payroll's own colours. Each one makes
  the movement it asks for: a finger presses, a bill drops into a wallet, a lock closes. A turn takes 3.6
  seconds and is mostly rest, and it starts and ends on the finished picture. One to a page. The green tick
  for something that worked pops up once, right away, and stays.
- **The iPhone frame:** whenever the product is shown on a phone. It plays the real screens.
- **Live numbers:** the countdown to the next payday, and the Testnet ledger closing in the hero.
  Both are real and both keep moving. A number that cannot be true is never shown, and a number
  that is only decoration is not a number worth printing.

## Patterns

**The page** (`Stage`). Every question, My pay, the start page, the activity log and the welcome are the
same page, so nothing moves from one to the next.

- From `lg` it has two columns: the question on the left, and on the right the paper it is about, 400
  wide, its top edge level with the title's capitals. The title and the paper are in the same place on
  every page, and the wheel and the button on every page with a wheel.
- Everything about a question hangs together: title, answer, a line about the answer, button. The page
  is no taller than it needs to be. Room left over in the window goes above and below that group, never
  between its parts.
- The paper (`Slip`) is exactly as long as what's on it. It feeds out a line when one is added, and its
  last line sums up the ones that don't fit.
- Tablets have the same page without the paper, set larger. Phones have the title at the top, the button
  under the thumb, and the wheel gets what's between them.
- In a window under 620 high, the app's own bars leave no room for a button that stays put: it would lie over the answer.
  So there the page moves as one piece, and two ways to claim share a row where they fit one.
- A phone on its side has the button beside the answer, never over it.
- A paper people open and read down, like past payrolls, makes the page scroll, not the paper. The
  question stays beside it.

**The wheel** (`Dial`). For choosing one of a known set: how often, how many, which payday.

- The choice on the reading line is full ink; the ones either side are half strength and curve
  away. Exactly one hole is punched violet, and it marks the choice.
- A choice is a whole word or it isn't there. The type is as large as it can be with the next one still
  whole (`sizeForWhole`), and it is never sliced or faded out by an edge.
- From `lg` the wheel is a whole ring running off the edges of the page. The answer starts exactly on the
  margin; the wheel keeps its distance from the answer, not the other way round.
- Paydays run on from the first (`lead`): it sits right under the title with the next one below it, and
  the button follows. A wheel of two opens with the pair in the middle of its space (`pairedOn`).
- Drag, flick, tap a neighbour, scroll over it, or use the arrow keys. Number wheels can be typed.
- It spins in when a screen opens, and keeps turning into the next question's answers.
- What the choice means sits right above the button and changes at every hole.
- Labels are short enough to be huge: three words at most.
- Inside a page that scrolls, a wheel leaves vertical swipes to the page and answers taps.
- Not for text, amounts or long lists that need searching.

**Menus** (`Menu`). For a few things to do with one object, like the connected wallet.

- The wheel's strip laid flat: one hole to a choice. One choice is always in front, its hole punched,
  and the others wait at half strength, so what a tap will do is seen before it is done.
- The front follows the pointer, a sliding finger or the arrow keys. One tap is still enough.
- It drops from its button on wide screens and comes up from the bottom on phones.
- Choices are verbs in large type, with no icons except the arrow on one that leaves the app.
- A setting is a switch in the same row (`on`). It says "On" or "Off" and is never at half strength. It turns right
  there, and the menu stays open to turn it back.
- Every choice is on screen at once: the rows get lower on a short screen, and a phone on its side gives the list
  its whole height.
- Not for picking a value; that's the wheel. Not for moving between pages; that's the navigation.

**Questions** (`Question`, `QuestionBar`).

- The title is the question. The line under it is the one thing to do, beside a moving picture of it.
- Back, how far along you are, and Close sit at the top: "Step 2 of 9" in words, with the progress slots
  under it. The questions about how it went are counted from the start. After the last one it says "All
  done", and never before. On phones the app's own bars step aside.
- Every question has its own address, so the phone's back gesture returns to the one before.
- The button says "Next". A second, quieter action is allowed when there is another way to
  answer ("Choose the last payday instead"), but never on a page where people have got stuck.
- The button is on screen without scrolling: on every phone, and on a computer from a window of 1024 x 593 up.
  A small laptop's window (up to 719 px high) has a smaller title and less air, and "Show me how" stands
  beside the label instead of under the box.
- Closing keeps the draft. Only the questions about how a test went have no Close.
- The line above the button (`detail`) is the only place a page talks back: what the answer means, what is
  happening, or what went wrong. It has its room even when it's empty, so the button never moves for it.
- With nothing to choose, the picture is the answer: on phones it comes under the words, as large as the
  room between them and the button. It gives way before any word does.
- A choice between two things nobody can turn a wheel to is two large cards with a picture on each
  (`PictureChoice`). Tapping one goes on at once.

**Typed answers** go in a box that looks like one (`Field`): what belongs in it stands above in bold, an
example waits inside in gray, and the edge turns green once it can be used and red when it can't.

- What nobody has typed is gray (`--ink-faint`). A sample that will be used if it's left alone also carries
  the word "Sample". Typing replaces either at once.
- A box that can be left empty says "(optional)" after its name. Never an asterisk, which people read as
  "required".
- What the amount is in stands in the box with it, at its right edge: "XLM" and "USDC", the chosen one in front. The line
  under the box says what it is, and that USDC can be claimed as pesos (PHPT). Never a row of its own, which pushes
  Next off a laptop's screen and under a phone's keyboard.
- A box whose answer is somewhere else has a "Paste" button in it. For a wallet address there is also "Show
  me how", which plays how to get one, and "Scan a code". Whoever presses Next twice with nothing in the box
  is shown how without asking.
- **A wallet address** (`lib/wallet-address.ts`) is checked while it's typed: starts with G, 56 characters, a
  real address, each ticked off as it comes true. An address inside a message is picked out of it. Anything
  else is called by its name ("This is an Ethereum address."), and an own wallet is refused at once.
- **A secret is never kept.** A pasted secret key or list of secret words doesn't reach the box. A stop sign
  says what it was, and that nobody else may see it.
- An error says what is wrong and what to do about it, in that order, and shakes once.
- With a phone's keyboard open, the box, what is wrong with it and the button are all in view. The page moves
  for them (`showTyped`).

**Guides** (`Guide`, `shots.tsx`) are for what has to be done in another app: getting Varial, saying yes in it,
switching it to Test Net, copying an address, making a second wallet.

- One tap to a picture. The screen is drawn as that app shows it, the thing to tap is ringed, and a finger
  taps it. All the taps are written out beside it, the one that's showing in front.
- The words are the ones on the screen: "Account 1", "Network", "Test Net". A test holds each line against
  its picture, so when Varial changes a word, change the drawing with it.
- "Tap" on a phone, "click" in a browser, and that device's own version of Varial. A wallet whose screens
  aren't drawn has no guide.
- It plays over and over by itself. Tapping a line stays on it, for whoever does it along with the picture.
- The picture takes the room that the words and the buttons leave. Every step says how far down its tap is
  (`y`), so a short picture moves along to it. While somebody approves, the app's own bars step aside.
- It stands where the help is needed: in the wallet's sheet, on the page that waits for an approval, and
  behind "Show me how". Never on a page of its own that has to be found.

**The review** (`PayrollTerms`, `useLockStep`) says the whole payroll in one sentence, the way you'd say
it out loud: "Liza Mendoza gets 120 XLM in 6 paydays of 20 XLM, every month from Thu, Jan 21."

- Each answer is full ink on its own ruled line; the words between are a step back. Tapping one opens
  that question alone, and Next returns. Lines break between phrases, never on "of" or "from".
- It never lists the answers a second time. On wide screens the paper that printed beside the
  questions is finished: it feeds up level with the title and stays there through the lock and the stamp.
- One line above the button, one thing at a time, the most urgent first: how the last try went, an
  answer that can't be used, a wallet that isn't set up, then whether the wallet covers it.
- That last line opens into its numbers (`FundingBreakdown`): what it takes, what the wallet can spend, and
  what is short or left over, with the pay and the XLM kept apart. One hole to a need, punched once it's
  covered. It never opens by itself, not even when something is short: there's no room for it beside the payroll
  on most screens. Opened, it makes the page longer and lies over nothing. Numbers Stellar didn't confirm just now
  carry their time and never say covered. The amounts are exact here, unlike everywhere else: it is a sum to check.
- One button, and it does whatever comes next: connect, switch the network, add the wallet that's missing,
  get free money, get free USDC, lock. Never a disabled button with the reason somewhere else.
- It fits a laptop or a small phone without scrolling, with the button in view.

**Claim as PHPT** (`ConversionReview`) needs four things to be right at once: the wallet, the payday, the XLM and
the rate. They stand on the wheel's strip, one hole to each, punched once it's right.

- Each line says what was found ("Varial, on Test Net", "0.81 short"), never only that it's fine.
- When all four are right, the strip folds into one line and what the person gets takes its place: the amount
  large, then at least how much, what is new in the wallet, and how long the rate lasts.
- When one isn't, the strip stays open on it and the one button is the way out: show how to switch, get free
  money, check again, get a new rate, or go back. What nobody can put right comes first.
- Looking again keeps what was found in front, so nothing jumps, and nothing can be approved meanwhile.
- It looks again by itself after whatever may have changed the answer: a wallet back on Test Net, somebody back
  on the page, money that came, a try that didn't go through. Only a rate that ran out waits to be asked for.
- Approving it (`ConversionRun`) is the claim's own waiting, in the sheet: what it does in one line, where to say
  yes in moving pictures, how long the rate still lasts, "Open Varial" on a phone that has it, and "Cancel".
  Closing the sheet is cancelling. Once it's sent there's nothing to press, and nothing to close.
- "Cancel" comes up where the button was, so the second half of a double tap doesn't count.

**Connecting is three small steps**, counted at the top of the sheet: do you have Varial, say yes in it, and is
it on Test Net. Each is a page with a picture, and one that's already done never comes up.

- A wallet on another network is the thing people get stuck on, so the sheet stays and plays how to switch.
  Varial in a browser is looked at every 1.5 seconds and the sheet goes on by itself. On a phone "Next" looks.
- Whoever did what the page asked is told so. "Varial is on Test Net." stays for at least 1.2 seconds, and with
  slow internet "You’re connected." fills the wait. No earlier question ever comes back (`sheetView`).
- An empty wallet gets its free money right after connecting, even when Stellar takes 8 seconds to say it's empty.
- Until it's switched, a yellow strip at the top of every page says so, and "Show me how" opens that page.

**Connecting is one tap.** On a phone Varial opens by itself and asks. On a computer Sweldo asks the
phone that connected last time, and whoever holds it opens Varial and taps Confirm. Nobody copies a
link, pastes one, or scans a code off the phone in their hand.

- The code is for a phone Sweldo doesn't know yet. It stands beside the request, never instead of it,
  and the first yes connects. On a phone it stays away until somebody asks for it.
- A device isn't taken at its word. A phone with "Desktop site" on says it's a computer, and so does an
  iPad. Whatever is used by hand gets the button; a tablet gets the code as well, since its owner's
  Varial may be on their phone.
- A computer can't open an app on a phone, and Varial sends no notifications. So the words say to open
  Varial, and after a while which account the request is waiting in.
- A no from the phone isn't the end. The reason, "Ask again" and the code are all right there.
- "Disconnect" lets go of the wallet and keeps the phone. "Forget this phone" ends both.
- The request is ready before anyone taps, while the wallets are on screen. A phone opens another app
  in answer to a tap, not for a page that needed a few seconds to think.
- One main button, "Open Varial", for whoever closed it or came back too early. It asks the same question again.
- The line above it says what to do next: come back, get Varial, switch it to Testnet, or leave
  Messenger for a real browser. Why a connection failed stays in the sheet, and is still there on the way back.
- Time spent in Varial isn't waiting. The page connects again the moment somebody is back, and reads
  again whatever their phone cut off meanwhile (`readInSight`), so nobody comes back to an old error.
- Only a person's answer counts. Varial closed with Android's Back and opened again answers twice, first
  with a refusal nobody gave (`answers.ts`). It carries no reason, so the page goes on waiting for theirs.

**Money comes before approval.** A new wallet is empty, and on Testnet filling it is free, so Sweldo
offers that the moment one connects, in the same sheet. Whoever says "Not now" finds the offer again
where the money is needed: on the start page, in place of the lock, and in place of the claim on payday.

- Nobody is asked to approve a payroll their wallet can't pay for. Where free money covers it, in XLM or in
  USDC, that's the button; where it doesn't, the button goes back to the amount.
- USDC takes one approval: what a wallet needs to hold it comes along in the same one, and is never a step or a
  word of its own. It comes from Stellar's own test market (`lib/refill.ts`), 10,000 at a time or as many times that
  as the payroll needs, for about 1 test XLM. When the market has none, nobody is offered any.
- **Refill my wallet** (`RefillSheet`) comes first in the wallet's menu. It shows XLM, USDC and PHPT, what the wallet can
  spend of each and what it's for, with "Get 10,000" beside what can be had right now. What can't has no button, and a
  few words about why. PHPT has none either, because nobody gives it: a worker gets it by claiming USDC as PHPT.
- One offer on screen at a time. It says that the money is free and has no real value.
- On a page it is the line above the button and the button itself, never a box (`useFreeMoney`). Whatever
  the page's button was turns quiet beside it.
- The money counts once Stellar shows it, not when the service that gives it says so.

**While money moves** (`useLockRun`, a claim on My pay, `ActivityProgress` everywhere else) it is the
only thing on screen, and it is never a spinner.

- The wheel stays where it was and keeps what is being paid on it, so it can still be rolled and
  checked. Locking feeds the paydays past one at a time and holds still when the answer is due.
- The punch over the reading line is the progress. Ringed and calling while it waits for a person,
  filling with Stellar's ledger once the payment is sent, then drawn back and through the paper: the
  hole lands, the disc it cut out drops, the stamp follows.
- The title says what is happening now, the line above the button what happens next. Every stage
  starts with something that really happened; time never moves one on.
- Any number is real. Testnet closes a ledger every 5 seconds, so the countdown is to the ledger
  carrying this payment, worked out from the ledger's own close time. A device whose clock is off
  gets no countdown rather than a wrong one.
- The result shows the moment the money has landed. Anything optional, like the registry record,
  follows on the receipt and never holds it up. Its approval is asked for in the seconds the ledger
  takes anyway, except on a phone whose wallet would cover the page: there it is a small line on the receipt
  that begins with "Optional". It never stands beside the button: testers took it for the next step.
- While a wallet has the request, the page plays how to say yes in it. The wheel comes after.
- Waiting for a wallet can always be cancelled. An approval that arrives afterwards is never sent.
- Nothing is called locked before it is. The approval says so, and after a cancel, a refusal or a
  failure the review says in so many words that nothing was locked. It never says that when the
  payment could be in.
- What a wallet says by mistake is answered beside the approval. Varial's extension can take a new
  wallet for an empty one for a few minutes, so its "Insufficient funds" is explained before it comes up.
- A lost answer from Stellar is looked up by its hash, never reported as a failure that would invite
  paying twice.
- Shorter waits, and waits inside a sheet, use the same strip laid flat: one hole to a step,
  finished steps punched, the one under way in front with the punch over it.

**The receipt** (`PayrollProofCard`) carries two records, the payroll's transaction and the registry's.
They sit side by side where they fit, so the receipt is as long with the second as without it and the
button under it doesn't move while that one catches up.

**My pay** puts the next payday in front. The same button waits, claims, then offers the next one. After a
claim in pesos the wheel makes way for its receipt, like it does after a lock, until they move on. Rolling
back to that payday still says what it came to, and links to the receipt.

- Claiming brings along whatever the wallet needs. The first time somebody is paid in USDC, the approval that claims it
  also lets their wallet hold it. Nothing on the page asks for that first, so the payday keeps its place.
- A wallet with too little XLM for that is offered free money in place of the claim, like an empty one.

**How it went** (`FeedbackPage`, `useFeedbackDue`) is part of the test, so it can't be skipped. The agreement
says so before anyone connects.

- It is the last step, not something after it. The steps count it from the start, the line under "Payroll
  locked." says "One more step: 4 quick questions.", and the only button is "Next", in the same place as all
  the others. There is no "Not now", and no Close on the questions.
- Until they have answered, every other page opens the questions instead. The page someone is on is never
  taken away: a receipt stays until they leave it.
- The page with their payroll or paydays stays open, so nobody loses sight of money. The same button stands
  where the next payroll or claim would be, and the line above it says why.
- What they typed is kept while they look at another page. Their name and any extra link are still theirs to leave out.
- Disconnecting ends the test, and this with it. It's what the agreement promises.

**The overview** says four things, in this order, and nothing else: what Sweldo is (the hero and its
wheel), who it is built with (the strip), how to use it (the tutorial), and where the money sits (the
facts). It ends with the two ways in. Anything that repeats one of these comes off the page.

- **Who it's built with** (`PartnerStrip`): one plain line about the Stellar Instawards grant, linked
  to the announcement, then the logos drifting left, each after the word for what it does for Sweldo
  ("Built on", "Written in"). Only things that are true today. Logos keep their owners' colours;
  Stellar's are used exactly as published, and the footer carries Stellar's trademark notice and the
  independence disclaimer its brand policy asks for. The Stellar Community Fund's logo stays out until
  its Program Policies say a grantee may use it, and nothing may suggest Sweldo is endorsed or approved.
- **The tutorial** (`TutorialVideo`): one minute of the real app, start to finish, in two cuts that
  share a timeline: a computer, and an iPhone. It opens on the visitor's kind of device, and switching
  keeps the place. The five steps sit beside it with punch slots: empty ahead, ringed on the step being
  shown, punched once passed. A step can be played from directly. It never plays by itself, it has
  captions of the narration, and the film says on screen that its wallet and ledger are simulated.
  The films are made in `showreel/film-tutorial`; rebuild them when the flow they show changes.

**Sample data.** A fresh payroll opens with a sample name, amount and schedule. The name waits in gray with the
word "Sample" beside it, and the line under it says to type over it or keep it for a test. Left alone, it's the
name that is used. Wallet addresses are never invented. A draft with a typed name or an address in it is kept until it's locked.
It goes when the page is opened again, which phones do by themselves. Then a later question never opens, because it would
ask to lock sample data (`placeInstead`): the payroll starts at its first question, or, if it was waiting to be locked, on
"Pay your team", where a payroll that did lock is listed.

**Notices** sit next to the action that caused them, say what happened and what to do next,
and never apologise. When something is in the way it is a yellow box with a warning sign that moves
(`Trouble`): what is wrong in bold, what to do under it, and one shake. A red stop sign is only for a secret.
What was the person's own choice, like declining in their wallet, is a plain line. A warning is never covered
by the button under it: the page moves until it can be read. A wallet is called by its name, and when no money moved, the line says so. What a browser or a server says
is never shown as it is ("Failed to fetch").

**Toasts** are for something that finished and needs nothing. They never cover a word of the page or any part of a
button, so they stand where there is neither. Below `lg` that's the bar at the top, which they replace for as long as
they're there: all of the app's own bar, and between Back and Close on a question. From `lg` it's the room over the paper.
Whatever somebody presses next puts them away.

**Never an empty screen** (`app/Lost.tsx`, `lib/again.ts`). A new version of Sweldo takes the files of the one
before away, and slow internet can lose one too.

- The pages everybody goes through (`EmployerPage`, `PayrollFlow`, `EmployeePage`, `FeedbackPage`) come with the
  app, so nobody gets stuck between "Payroll locked." and the feedback. Only pages few people open load on their own.
- A file that doesn't come is asked for twice. Then the site opens again by itself, once a minute at most.
- What's left ends on "This page didn’t open.", with one button: "Try again". It checks that Sweldo answers
  before it opens the page again. So does a mistake in the code.
- `index.html` says the same in plain HTML, for when the app itself didn't come or the browser is too old for it.
- Browsers are asked not to translate the page. They swap the text for their own, so amounts stop changing and
  the next question breaks.

**Sheets and dialogs.** Dialogs on wide screens, bottom sheets on phones. A sheet that is
signing something can't be dismissed by tapping outside it. Their buttons are the app's own, with the one
that does it first and what it does in its words: "Choose Feb 25", "Cancel 8 payouts", never "OK". On the
calendar the day picked is the biggest thing.

## Copy

- Sentence case everywhere. Active verbs on buttons; the result keeps the same word
  ("Lock payroll" leads to "Payroll locked").
- Write for the person getting paid: "Your pay is in your wallet", not "Claim transaction
  confirmed".
- Numbers carry units: "4 payouts of 110 XLM".
- Money is read, not audited: two decimals, or three figures of anything under 1 (`formatMoney`). A total
  that doesn't divide evenly says so once, "about 222.22 XLM". The exact amount is on the receipt.
- Errors explain the fix: "Add a wallet address for each employee."
- One sentence, one thing. If a line needs "and then", it is two pages.
- The network is "Test Net", as Varial writes it, wherever somebody has to look for those words.

## Marketing visuals

Posters and announcements follow the same rules: one idea, one hero, lots of air.
For image generators:

> A premium product announcement for Sweldo, a payroll app that lets anyone get paid on payday.
> Apple keynote calm: one real iPhone with the Sweldo app on screen, soft studio light, a single
> light neutral background (#F2F5F0), a left-aligned headline in a tight neo-grotesque in deep
> navy (#14213A), violet (#5B3CC4) and payroll green (#1C7449) only inside the app. Restraint
> over decoration; it should feel like apple.com, not a crypto ad.

Avoid: crypto symbols, coins, neon, holograms, gradient blobs, glassmorphism, sparkles, emoji,
stock people, hands, multiple phones, distorted devices, garbled text, all-caps labels.

## Before shipping a screen

- It asks one thing, shows how it's done, and going on is called "Next".
- Somebody who reads only the button gets through it.
- What can be chosen next is already in view.
- Its title, answer and button start on the margin, the paper is level with the title, and any empty space
  is around them, not between them.
- It reads cleanly without the accent colour, and in dark mode.
- The button that goes on is on screen without scrolling, with an error showing too.
- It still says what to do when something it needs doesn't load.
- It works at 320 x 568, 390pt, 768 x 1024, 1280 x 593, 1366 x 657 and 1440px, with the keyboard open, with keyboard only, and with
  reduced motion.
