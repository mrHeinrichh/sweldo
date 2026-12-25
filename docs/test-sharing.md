# Sharing tests with the Sweldo team

While Sweldo is on Testnet, people agree to share their test before they can connect a wallet. Each
payroll, claim and answer is then saved to a Google Form, a sheet and a Drive folder for each tester.
Web only, and off unless the build has an address to save to.

This is separate from the [activity log](sprint-2-week-1-demo.md), which stays optional and never
leaves the browser.

## What people see

1. **Connect wallet** asks "Can we keep your test?" first. It says what is kept, that the Stellar grant
   team sees it, and how to stop. **I agree** goes on; **Not now** connects nothing.
2. They use Sweldo as usual. Each payroll or claim adds its own Stellar link.
3. After their first payroll or claim the page says **One more step: 4 quick questions.** and its only button is
   **Next**. The questions are the last of the steps counted at the top, and can't be skipped: there is no "Not
   now" and no Close, nothing else can be locked or claimed first, and every other page opens the questions.
   Only the page with that payroll or claim stays open. Their Stellar links are already filled in. **Another
   Stellar link** is optional, and checks on Stellar that it is a payroll or a claim. What confused them and
   their name are optional too.
4. **Let someone else test** forgets this test and disconnects the wallet, so the next person
   agrees for themselves.

Disconnecting the wallet ends the test, as the agreement says. The questions stop too, and are back once that
person connects again.

If the answers can't be sent, the browser keeps trying for three days, and **Open the form** opens the
Google Form with the links already in it.

## What is sent

| When | What |
| --- | --- |
| Always | A random test ID, the time they agreed, and which wallet app they use |
| Connecting | That a wallet connected, without its address |
| Locking or claiming | The transaction hash. It publicly shows wallets and amounts |
| Answering | Their rating, what confused them, and a name if they give one |
| After their first payroll or claim | Screenshots of the Sweldo page: the payroll review, the locked payroll and each claim |
| After their first payroll or claim | A recording of the Sweldo page from the moment they agreed, sent in parts at least once a minute |

Nothing is sent before someone agrees. After they disconnect, only a step that was still waiting from
before is sent. Passwords, recovery phrases and names typed into a payroll are never sent: in the
screenshots and the recording those names show as dots, and so does anything in the wallet field that
isn't an address, like a secret key pasted there by mistake.

Recordings made before 25 December 2026 did keep the names people typed, because the recorder was asked
about password fields only. Treat those recordings as holding names.

Screenshots and the recording capture only the Sweldo page, never other tabs, other apps or the wallet's
own window, so the browser asks no permission for them. They are listed in "Can we keep your test?",
which people agree to before they can connect a wallet. Someone who never locks or claims anything is
not a tester, so their screenshots and recording are never sent.

## Turning it on

1. Put [`sweldo-onboarding.gs`](../scripts/google/sweldo-onboarding.gs) in a new project at
   script.google.com, run `setUp` and allow access. It makes the form and the sheet, and logs their links.
2. Testers never need a Google account. Keep it that way in the form's **Settings**: leave **Limit to 1
   response** and email collection off, and don't add a file upload question, because each of them
   requires signing in. Turn on **Disable autosave for all respondents** to remove Google's "Sign in to
   save your progress" line.
3. Choose **Deploy**, then **New deployment**, then **Web app**. Run it as yourself and let anyone use
   it. Copy the address that ends in `/exec`.
4. Build Sweldo with both addresses. The form's question IDs are in its pre-filled link:

```bash
VITE_TEST_SAVE_URL=https://script.google.com/macros/s/…/exec
VITE_TEST_FORM_URL=https://docs.google.com/forms/d/e/…/viewform?usp=pp_url&entry.1={did}&entry.2={receipts}
```

With only the form's address, nothing is sent from the app and nobody has to agree. "Tell us how it
went" opens the form with the Stellar link filled in.

After changing the script, choose **Deploy**, **Manage deployments**, **Edit** and a new version, or the
app keeps using the old one.

## What lands in each tester's folder

| Folder | What | Filled by |
| --- | --- | --- |
| Interview and user feedback | `Answers.txt` | The app, when they say how it went |
| Screenshots | One picture per payroll review, locked payroll and claim | The app |
| Transaction or wallet activity | `Stellar receipts.txt`, each checked on Stellar | The app |
| Other supporting evidence | `Watch the session.txt`, the recording in **Session recording**, and `Loom link.txt` | The app, and you for the Loom |

**Watching a session.** Open `Watch the session.txt`, or the **Session** column of the **Testers** tab.
The link plays the recording back on Sweldo itself, with no sign-in. The script only ever hands out
recordings it made, from a tester's folder.

## Every week

- Type the new week in cell B1 of the **Testers** tab. New testers start a new main folder at User 1.
- Paste each Loom link in the tester's row. It is saved in their folder. The Loom stays required: the
  recording supports it, it doesn't replace it.
- Share that week's main folder. The **Usage** tab counts activity for each day.
- Use the name "Setup test" for your own tries, then run `removeSetupTests`.

The script checks every receipt on Stellar itself, and the same browser or wallet is counted once. To
delete someone's test, remove their folder, their row and their lines in the **Activity** tab.

## Checking it

```bash
npm run sharing:test
```

Screenshots and recordings use [rrweb](https://github.com/rrweb-io/rrweb) and
[modern-screenshot](https://github.com/qq15725/modern-screenshot), loaded only for people sharing a test.
Each tester's recording stops growing at about 8 MB per visit, and a screenshot is about 40 to 250 KB. Mind
the free space in the Google Drive behind the script: when it is full, nothing more can be saved.

To turn sharing off, for example before Mainnet, build without the two addresses.
