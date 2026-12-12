<img src="apps/workbench/public/brand/lines/icons/gold/favicon.svg" width="56" alt="Lines">

# Lines

Race decision models on your cases. Sign the winner. Your eve agent files, suggests, or asks.

An agent makes the same small choices all day. Which label fits this issue? How urgent is it? Lines turns each one into a **decision rule**: one question, with fixed options, each described in a sentence a person wrote. A decision model scores the options. You decide how sure it has to be before your agent acts, and you sign that.

Two lines on the model's score decide what your agent does:

| The score | Your agent |
|---|---|
| At or above the file line | **Files it.** It does the thing, and you can Undo |
| Between the two lines | **Suggests it.** It leads with its pick, and you say yes |
| Below the call line | **Asks.** It shows the options, and you choose |

**You sign both lines.** With none signed, or with the model off, a rule asks, or, if all it does is mark something, it adds nothing. It never files what cannot be undone, or anything that reaches outside, such as a comment.

**Models never write.** They pick from options a person wrote.

**The Brief** is the agent that comes with it. It lists a GitHub repo's new issues in Slack, as cards you tap. To see its cards, with no key, no account, and nothing sent anywhere:

```sh
git clone https://github.com/nkaustin83/lines-app
cd lines-app
pnpm install
pnpm --dir agents/brief cards
```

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

Anyone can make an account: at `<your app's address>/admin`, they press **Create an account** and sign in with GitHub. The account then waits. In **People**, you give it a yes, as an admin or a member, or a no, which deletes it. **Remove** ends someone's sessions and deletes them. Anyone `LINES_ADMINS` names is in already. `lines setup` makes your GitHub App public, so that people other than you can sign in with it.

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

## How it sits beside eve's `auto()`

[eve](https://eve.dev) already has an approval helper called `auto()`. It asks a decision model to review one tool call. A `clear` runs, and a `caution` goes to a person. Lines does not replace it. Keep using it to guard your tools.

Lines adds what `auto()` does not have: a choice among your own options, a score, two lines you set for each rule from your own cases, and your signature on them.

## Mount a rule in your own eve agent

> **Not on npm yet.** The steps below work from packed files, and nothing is published.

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
| The Brief, its taps, Undo, and the stop at 3 undos | Runs on a real Slack and GitHub: it labels by itself on signed lines, and a tap labels. Undo, and the stop at 3, are tested on stand-ins, and not yet on real ones |
| Connecting Slack from one link | Tested without Slack. Not yet run on a real one |
| Postgres | Runs on Neon. Tested with Neon's driver and the standard one, on a Postgres inside the tests |
| Export: a rule's folder, with its mount | Works from packed files. Not on npm |
| The workbench, on your own machine | Works |
| The workbench, on the web | Runs on Vercel, and its admin has signed in. Its yes is tested with a stand-in GitHub, and not yet on the real one |

To watch the Brief run, with real taps on the stand-ins: `pnpm --dir agents/brief prove`.

## Licence

The code is [MIT](LICENSE). The licence covers the code, not the Lines name or logo, which stay Built By APE's. See the [notice](apps/workbench/public/brand/lines/NOTICE.md) beside the logo.
