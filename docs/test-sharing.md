# Sharing tests with the Sweldo team

While Sweldo is on Testnet, people agree to share their test before they can connect a wallet. Each
payroll, claim and answer is then saved to a Google Form, a sheet and a Drive folder for each tester.
Web only, and off unless the build has an address to save to.

This is separate from the [activity log](sprint-2-week-1-demo.md), which stays optional and never
leaves the browser.

## What people see

1. **Connect wallet** asks "Can we keep your test?" first. It says what is kept, that the Stellar grant
   team sees it, and how to stop. **Agree and choose a wallet** goes on; **Not now** connects nothing.
2. They use Sweldo as usual. Each payroll or claim adds its own Stellar link.
3. **Tell us how it went** asks four short questions. Their Stellar links are already filled in.
   **Paste another link** adds one that is missing, after checking on Stellar that it is a payroll or a
   claim.
4. **Someone else is testing next** forgets this test and disconnects the wallet, so the next person
   agrees for themselves.

If the answers can't be sent, the browser keeps trying for three days, and **Open the form** opens the
Google Form with the links already in it.

## What is sent

| When | What |
| --- | --- |
| Always | A random test ID, the time they agreed, and which wallet app they use |
| Connecting | That a wallet connected, without its address |
| Locking or claiming | The transaction hash. It publicly shows wallets and amounts |
| Answering | Their rating, what confused them, and a name if they give one |

Nothing is sent before someone agrees. After they disconnect, only a step that was still waiting from
before is sent. Passwords, recovery phrases and names typed into a payroll are never sent.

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

## Every week

- Type the new week in cell B1 of the **Testers** tab. New testers start a new main folder at User 1.
- Paste each Loom link in the tester's row. It is saved in their folder.
- Share that week's main folder. The **Usage** tab counts activity for each day.
- Use the name "Setup test" for your own tries, then run `removeSetupTests`.

The script checks every receipt on Stellar itself, and the same browser or wallet is counted once. To
delete someone's test, remove their folder, their row and their lines in the **Activity** tab.

## Checking it

```bash
npm run sharing:test
```

To turn sharing off, for example before Mainnet, build without the two addresses.
