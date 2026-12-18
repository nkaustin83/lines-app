# Security

## Report a hole

Report it privately, on GitHub: this repo's **Security** tab, then **Report a vulnerability**. Please do not open an issue for it. Say what you did, what happened, and what you expected.

Fixes land on the newest version of `main`, and on no older one. One person keeps Lines, so there is no bounty and no promised time.

## What the guard does

The Brief reads strangers' words, in GitHub issues, and acts on them. So what it may do is written in code that those words cannot reach.

- **One way out.** Every call to Slack or GitHub passes through [`agents/brief/agent/lib/outside.ts`](agents/brief/agent/lib/outside.ts). It opens only in your production deploy. A preview, a test, or your laptop cannot reach your real Slack, your real repo, or your real database.
- **One channel, one repo.** In Slack, Lines posts in the channel you name, and sends no direct messages. On GitHub, it reads issues in the repo you name, and adds or takes off a label. It cannot comment, close, or push. The workbench goes through the same file, to write to the one repo your rules are in. So does the setup page, for what it needs alone: making your GitHub App from its manifest, finding the repos you installed it on, and checking your Slack token and listing its channels. Signing in is the one thing that does not: Better Auth asks GitHub or Google itself, and a code by email goes out through Resend's API.
- **One person.** Only the owner you name can tap a card or ask for a Brief. Anyone else's tap changes nothing. With no owner named, the code the setup page shows, typed after a mention of Lines in the Brief's channel within 30 minutes, names whoever typed it. Three wrong codes end it. Slack's signature is checked on every request, with the signing secret you set or the setup page kept.
- **No generated words on a card.** A model picks from options a person wrote. What an issue says can sway the pick. It cannot add an option, or make Lines do anything a rule does not.
- **Nothing files by itself until you sign.** A rule with no signed line asks. It files only what Undo can take back, and stops filing at 3 undos in a rule's last 20.
- **Zero data retention** on every model call, unless you sign an exception.
- **A cap.** The Brief stops asking models past 5 cents or 200 calls in a day.

## What sign-in covers

- **The setup page,** at `/setup.html`, asks first for `LINES_SETUP_CODE`, the code you made up at the Deploy button. It takes 5 tries from one network in 10 minutes, and opens the page for 30 minutes. The first person to sign in there owns this Lines, and then it locks for good: the code opens nothing, and only the owner may change what it kept.
- **The workbench,** the page where an admin gives a yes to a rule. [Better Auth](https://better-auth.com) signs people in, by each way you turn on: GitHub, a code by email, and Google. Anyone may make an account, and it waits for your yes. `LINES_ADMINS` names who is in already. A code is 6 digits, lasts 5 minutes, takes 3 wrong tries, and is kept only as a hash. At most 3 go to one address in 10 minutes. Asking for one tells no one whether an address has an account, and two accounts are never joined because their addresses match. A yes is a commit, or a pull request, in the repo your rules are in, made as that admin. One with no GitHub makes it through your own GitHub App: its private key, which only you can paste in, is kept sealed in your database, under a key made from `BETTER_AUTH_SECRET`, and never shown again. Its token reaches the rules repo alone, for an hour. One whose own GitHub key has ended gets none: the App's never stands in for it. With **Own tokens only** on, no one writes without their own GitHub. Each session, and each admin's GitHub key, is kept in your database, the key sealed. A session lasts 12 hours. To end one sooner, take the account off `LINES_ADMINS` and deploy.
- **A race on the web** starts only for an admin who is signed in. It shows its cost first, and stops at its cap. Past 5 cents, or the amount you set in `LINES_RACE_CAP`, it needs a typed yes, and no yes allows more than $25. It spends your project's AI Gateway.
- **The chat** in the workbench takes the same sign-in, so a visitor starts nothing. It answers in words, or drafts a rule, and has no tools: it cannot accept, sign, file, or label. It reads your rules, your races' counts, and the last Brief's cards, and never an issue's words. An ask stops at 5 cents. It spends your project's AI Gateway, with no cap of Lines' own on a day or a person, so put a budget on the Gateway. Lines keeps what each ask cost, and no word of it.
- **Your rules in a coding agent,** at `/eve/v1/mcp`. A person's agent signs in through Lines: their browser opens, they sign in as they always do, and press Allow. Nothing is copied or pasted but your address. Only the owner, admins and members may connect one, never one who waits, and no program may register itself. An agent can do one thing: ask one of your signed rules about one issue. No generative model runs, nothing is filed, and nothing of the issue is kept. A rule below its signed line answers "approval required", and no pick. On every call Lines reads again that the person is still let in and has not pressed Disconnect, so taking them off, or a Disconnect, ends it at the next call. It spends your project's AI Gateway, with no cap of Lines' own on a day or a person, and each answer says what it cost.
- **The rest of the app:** eve's own chat lets in your Vercel project and no browser. Slack's address takes only what Slack signed. `node agents/brief/scripts/check-deploy.mjs <your app's address>` tries every route as a stranger would.
- **The Try box** has no sign-in, so it is off unless you set `LINES_TRY` to `1` and give it a key of your own. **Every visitor's try spends that key,** up to 20 tries an hour each. Put a budget on it. Nothing a visitor types is kept.

## What you carry

- **Your keys.** They live in your Vercel project, or, from the setup page, sealed in your database. Anyone who can open that project can use them, and so can a preview of any branch, if you set them for previews. Unless you set `BETTER_AUTH_SECRET` in Vercel, Lines makes the secret they are sealed with, and keeps it in the same database: a copy of one table gives nothing away, but a copy of the whole database does. Give the GitHub token one repo, with Issues alone.
- **Skew Protection, off.** In Vercel's settings. With it on, an old deploy could let back in someone you took off the list, so Lines shuts sign-in and says why.
- **Your code.** Anyone who can push to your copy can change what it runs, and who it calls the owner.
- **Your data.** Your database keeps ids, options, scores, and times, and each person's name and email, their GitHub name if they have one, and where they signed in from, with each coding agent they let in, and when. A code, and the count of codes for an address, are kept only as hashes. **An email address never goes in git:** where Lines writes who did something, it writes a GitHub handle, or a Lines account's id and name, and a check refuses a commit with an address in a rule's folder or in `rules/yeses.json`. It never keeps an issue's words. Issue titles show in your Slack channel. Titles and bodies go to the models you sign, through your AI Gateway.
- **Your bill.** Models, Vercel, and the database are yours to pay for. A budget on the Gateway key is your backstop: Lines' own cap does not count your visitors' tries.

Lines is [MIT](LICENSE) licensed: it comes as is, with no warranty.
