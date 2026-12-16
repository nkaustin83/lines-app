<img src="apps/workbench/public/brand/lines/icons/gold/favicon.svg" width="56" alt="Lines">

# Lines

Lines builds decision rules for your EVE agent: race decision models on your own examples, sign the winner, and your agent acts, suggests, or asks.

An agent makes the same small choices all day. Which label fits this issue? How urgent is it? Lines turns each one into a **decision rule**: one question, with fixed options, each described in a sentence a person wrote. A decision model scores the options. You decide how sure it has to be before your agent acts, and you sign that.

1. **Write the rule.** Type its question and options, or draft them with the agent in the workbench.
2. **Race models on your own examples.** A case is something the rule was asked, with the answer a person gave. Closed GitHub issues are the first source. You see the cost before anything is called.
3. **Sign the winner's two lines.**
4. **Your agent runs it.** It files, suggests, or asks. Every filing has Undo.

Two lines on the model's score decide what your agent does:

| The score | Your agent |
|---|---|
| At or above the file line | **Files it.** It does the thing, and you can Undo |
| Between the two lines | **Suggests it.** It leads with its pick, and you say yes |
| Below the call line | **Asks.** It shows the options, and you choose |

**You sign both lines.** With none signed, or with the model off, a rule asks, or, if all it does is mark something, it adds nothing. It never files what cannot be undone, or anything that reaches outside, such as a comment.

**Models never write.** They pick from options a person wrote.

**It has run for real.** A race on 150 closed issues of [vercel/eve](https://github.com/vercel/eve) got 140 right, for under one cent. In Slack, the Brief has labeled real GitHub issues by itself on signed lines, and a real Undo took one back.

**The Brief** is the agent that comes with it. It lists a GitHub repo's new issues in Slack, as cards you tap. To see its cards, with no key, no account, and nothing sent anywhere:

```sh
git clone https://github.com/nkaustin83/lines-app
cd lines-app
pnpm install
pnpm --dir agents/brief cards
```

More at [www.p-lines.co](https://www.p-lines.co). The workbench is built on [WX base](https://github.com/nkaustin83/wxbase), also MIT.

## Run it yourself

It runs on your own Vercel project, Slack, GitHub repo, and database, with your own keys. You need Node 24 or later, pnpm 10, and the Vercel CLI.

### 1. Make it yours

Fork this repo, then clone your fork. In it:

```sh
pnpm install
pnpm test
pnpm lines init
```

`lines init` asks for your GitHub handle. From then on, only your yes counts. The rules that came with it turn back into drafts, for you to accept or delete.

### 2. Set it up

Import your fork into Vercel, with `agents/brief` as its root directory, and deploy it. That gives you its address. Then:

```sh
vercel link --cwd agents/brief
pnpm lines setup
```

It connects your Slack, your repo, and your sign-in to the workbench, and saves each key in your Vercel project. `pnpm lines setup --dry-run` shows every step first, and does none of them. You also need:

- **A database.** Add Neon from the Vercel Marketplace, or set `DATABASE_URL` in Vercel to any Postgres. Run [`agents/brief/tables.sql`](agents/brief/tables.sql) in it once.
- **No model key.** The Brief's calls go through your project's AI Gateway.

Deploy again, then sign in with GitHub at `<your app's address>/admin`. That page, the workbench, shows your rules and takes your yes to them. Vercel builds it by itself. To run it on your own machine:

```sh
node apps/workbench/scripts/get-base.mjs
pnpm --dir apps/workbench install
pnpm --dir apps/workbench dev
```

To check that a stranger can reach nothing: `node agents/brief/scripts/check-deploy.mjs <your app's address>`.

#### Who else gets in

Anyone can make an account: at `<your app's address>/admin`, they press **Create an account** and come in by one of three ways. Each is on only when you set what it needs, in Vercel:

| Way in | What it needs |
|---|---|
| GitHub | `LINES_GITHUB_CLIENT_ID` and `LINES_GITHUB_CLIENT_SECRET`, which `lines setup` writes. It makes your GitHub App public, so that people other than you can sign in with it |
| A code by email | `RESEND_API_KEY`, which Resend sets when you add it from the Vercel Marketplace, and `LINES_EMAIL_FROM`, the address it sends from. A code is 6 digits, lasts 5 minutes, and takes 3 wrong tries |
| Google | `LINES_GOOGLE_CLIENT_ID` and `LINES_GOOGLE_CLIENT_SECRET`, from an OAuth client in your Google Cloud account. Its redirect address is `<your app's address>/eve/v1/lines/auth/callback/google` |

The account then waits. In **People**, you give it a yes, as an admin or a member, or a no, which deletes it. **Remove** ends someone's sessions and deletes them. Anyone `LINES_ADMINS` names is in already: a GitHub handle and its number, as ana:1234, or an email address, once they prove it by a code or by Google. Lines never joins two accounts because their addresses match.

**Someone with no GitHub can still give a yes.** A yes is a commit in your rules repo. One who has GitHub linked makes it with their own GitHub key, as before. One with none makes it through your GitHub App, the one people sign in with: in **People**, under **Lines' GitHub App key**, paste the private key GitHub gives you once, and press **Keep this key**. Lines keeps it sealed in your database and never shows it again, to anyone. The commit names the person by their Lines account. With **Own tokens only** on, no one writes without their own GitHub.

**An email address never goes in git.** Where Lines writes who did something, it writes a GitHub handle, or a Lines account's id and name. A check refuses a commit with an address in a rule's folder or in `rules/yeses.json`.

| | You, the owner | An admin | A member |
|---|---|---|---|
| Read the rules, the Brief, and the races | Yes | Yes | Yes |
| Chat, and draft rules with the agent | Yes | Yes | Yes |
| Start a race, which spends your money | Yes | Yes | No |
| Accept a rule, and sign its lines | Yes | No | No |
| Say yes or no to people, and remove them | Yes | No | No |

An account that waits can do none of these, and a visitor who is not signed in starts nothing. Every ask in the chat spends your project's AI Gateway, up to 5 cents an ask, whoever asks it.

### 3. Write a rule

```sh
pnpm lines new size
pnpm lines accept size
```

The first asks for the rule's question and its options. The second shows you its words. To accept it, or to give any yes here, you type the rule's name. It now asks you about every case.

### 4. Race models on your cases

```sh
pnpm lines cases from owner/name
pnpm lines models
pnpm lines race size --cases owner-name --models vendor/model,vendor/other-model
```

A case is a closed issue whose label is one of your rule's options. You can also use your own taps, or [write your own](packages/race/README.md). The race says what it would cost, and calls nothing. Add `--go --cap 0.25` to run it, and it stops before it spends more than 25 cents. A race runs on your machine, so it needs a key: put `AI_GATEWAY_API_KEY` in `.env.local` at the top of your clone. On the web, a race reads its cases from `LINES_CASES_REPO`: the repo whose closed issues it reads, as owner/name, such as vercel/eve. Read only. Unset, `LINES_REPO`.

### 5. Sign its lines

```sh
pnpm lines sign size
```

It shows the winner, how often it was right, and where its two lines sit. If no model did well enough, there is nothing to sign, and the rule keeps asking.

### 6. Run the Brief

Commit, push, and let Vercel deploy. Then, in your channel, mention Lines with the word `brief`.

- **Undo** is on each card it files. After 3 undos in a rule's last 20, the rule stops filing by itself. `pnpm lines reopen size` starts it again.
- **`pnpm lines off size`** pauses a rule, and `on` brings it back.
- **`pnpm lines status`** shows what each rule may do.
- **Ask about it.** In the workbench, the chat says how your rules are doing, and drafts new ones with you. Only you accept a draft. It spends your AI Gateway, up to 5 cents an ask, so put a budget on the Gateway.
- **Every morning at 8:** set `LINES_MORNING` to `1` in Vercel, and `LINES_ZONE` to your time zone.

**The Try box** lets a visitor try your rules. It is off unless you set `LINES_TRY` to `1` and give it a key of your own, in `LINES_TRY_KEY`. Every visitor's try spends that key, so put a budget on it.

`pnpm lines help` lists every command. [`agents/brief/.env.example`](agents/brief/.env.example) names every variable. [`SECURITY.md`](SECURITY.md) says what Lines can and cannot reach.

## How it sits beside EVE's `auto()`

[EVE](https://eve.dev) already has an approval helper called `auto()`. It asks a decision model to review one tool call. A `clear` runs, and a `caution` goes to a person. Lines does not replace it. Keep using it to guard your tools.

Lines adds what `auto()` does not have: a choice among your own options, a score, two lines you set for each rule from your own cases, and your signature on them.

## Mount a rule in your own EVE agent

Each rule's folder, such as [`rules/type`](rules/type), has a `SKILL.md` you can hand to a coding agent, and a ready-made mount. By hand, it is three steps:

1. Install the extension: `pnpm add @eve-lines/eve`.
2. Copy the rule's `rule.json` and its mount into your agent.
3. Fill in one function: what a yes should do.

Your agent gets one tool. A person gets the question, and your function gets the answer. Your agent's own model never sees the options, so it cannot pick one.


## What works today

| | |
|---|---|
| Rules: write, accept, pause, undo, delete | Works |
| Cases, the race, and signing, from the command line | Works |
| The Brief in Slack, and its taps | Runs on a real Slack and GitHub. It labels by itself on signed lines, and a tap labels |
| Undo | Works on a real Slack and GitHub: it takes the label off the issue, and the rule counts it |
| The stop at 3 undos | Tested on stand-ins. Live, it has counted one undo, not yet three |
| Connecting Slack from one link | Tested without Slack. Not yet run on a real one |
| Postgres | Runs on Neon. Tested with Neon's driver and the standard one, on a Postgres inside the tests |
| Export: a rule's folder, with its mount | Works. The mount is on npm as [`@eve-lines/eve`](https://www.npmjs.com/package/@eve-lines/eve) |
| The workbench, on your own machine | Works |
| The workbench, on the web: sign-in, accounts, and People | Works with real GitHub sign-in, tested with a second real person |
| The workbench, on the web: the chat | Works. A real model answers and drafts rules |
| The workbench, on the web: a race | Works. The 150-issue race above ran there |
| The workbench, on the web: a yes becomes a commit | Tested with a stand-in GitHub. Not yet on a real repo |

To watch the Brief run, with real taps on the stand-ins: `pnpm --dir agents/brief prove`.

## Licence

The code is [MIT](LICENSE). The licence covers the code, not the Lines name or logo, which stay Built By APE's. See the [notice](apps/workbench/public/brand/lines/NOTICE.md) beside the logo.
