<img src="apps/workbench/public/brand/lines/icons/gold/favicon.svg" width="56" alt="Lines">

# Lines

Lines builds decision rules for your EVE agent: race decision models on your own examples, sign the winner, and your agent acts, suggests, or asks.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/race-dark.gif">
  <img src="media/race-light.gif" width="100%" alt="Three made-up models race on one rule, side by side, to the flag. The table under them ranks them by how often each is right.">
</picture>

A stand-in race, with made-up models and made-up numbers.

An agent makes the same small choices all day. Which label fits this issue? Is it a bug report? How urgent is it? Lines turns each one into a **decision rule**: one question, and the answers it may give, each described in a sentence a person wrote. A decision model scores the answers. You decide how sure it has to be before your agent acts, and you sign that.

1. **Write the rule.** Pick its type, then write its question and answers, or draft them with the agent in the workbench.
2. **Race models on your own examples.** A case is something the rule was asked, with the answer a person gave. Closed GitHub issues are the first source. You see the cost before anything is called.
3. **Sign the winner's lines.**
4. **Your agent runs it.** In the Brief, it files, suggests, or asks, and every filing has Undo. Asked by your coding agent or a script, it answers, and files nothing.

A rule is one of three types:

| Type | What it asks | What it answers |
|---|---|---|
| **Sort** | Which one of its options fits? | One option |
| **Flag** | Is this so? | Yes or no |
| **Rate** | Which level is it, on a scale of three to seven levels? | One level |

A signed rule has up to two lines on the model's score, and they decide what happens. In the Brief:

| The score | The Brief |
|---|---|
| At or above the file line | **Files it.** It does the thing, and you can Undo |
| Between the two lines | **Suggests it.** It leads with its pick, and you say yes |
| Below the call line | **Asks.** It shows the answers, and you choose |

A Flag has its own two lines for yes and for no, and you may sign one side alone. When the Brief is sure of a no, it does nothing.

Asked by your coding agent or a script, a rule files nothing at any score. Its answer says sure or likely, or that a person decides.

**You sign every line.** With none signed, or with the model off, a rule asks, or, if all it does is mark something, it adds nothing. It never files what cannot be undone, or anything that reaches outside, such as a comment.

**Models never write.** They pick from answers a person wrote.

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

It runs on your own Vercel project, Slack, GitHub repo, and database, with your own keys. One button and one page set it up. No terminal.

### 1. Deploy it

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fnkaustin83%2Flines-app&root-directory=agents%2Fbrief&project-name=lines&repository-name=lines&env=LINES_SETUP_CODE&envDescription=Make%20up%20a%20code.%20You%20type%20it%20once%20on%20your%20app%27s%20setup%20page.&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D)

Vercel copies Lines into a new repo of yours, makes its project and a Neon database, and asks for one thing: `LINES_SETUP_CODE`. Make up a code. You type it once, on your app's setup page. The button sets the project's root directory to `agents/brief`, even when the form does not show it. To check it after the deploy, open your project in Vercel, then Settings, then Build and Deployment, and find Root Directory: it reads `agents/brief`. Lines makes its own tables the first time it runs.

### 2. Set it up

Open `<your app's address>/setup.html` and type your code. The page goes in five steps, and nothing waits on a second deploy:

1. **Email codes.** Optional. Paste a Resend API key, and the address it sends from, if you want to sign in with a code by email. Until you add a domain of your own at Resend, it sends only to your Resend account's own address. That is enough for you.
2. **Lines' GitHub App.** One press makes it in your GitHub, for your app's address.
3. **You, the owner.** Sign in, by any way that is on. With no email codes, make the App first, then sign in with GitHub. The first person to sign in here owns this Lines, and the page locks for good: after that, the code opens nothing.
4. **The repos.** Install the App on this Lines' own repo: the one Vercel made when you pressed Deploy, or the fork you deployed. Your rules are kept there, and Lines runs no others. Install it too on the repo whose issues the Brief reads. That may be the same one, or any other of yours.
5. **Slack, and the Brief's channel.** The page gives you a link that makes Lines' Slack app for your address. Install it, and paste its bot token and signing secret. Then, in the channel where the Brief should post, invite `@Lines`, and type `@Lines` and the code the page shows. That channel becomes the Brief's, and you become the owner in Slack too. The step's last switch posts the Brief at 8 each weekday, in UTC, or in `LINES_ZONE` once you set that in Vercel and deploy again.

Every key the page takes is kept sealed in your own database, and never shown again. Lines makes the secret it seals them with the first time it runs, and keeps it in the same database. So a copy of one table gives nothing away, but a copy of the whole database does. To keep the secret apart, set `BETTER_AUTH_SECRET` in Vercel, to 32 or more random characters, before you open the page. One set there always wins. If it ever changes, what was sealed can no longer be read, and you paste those keys again.

#### Money

Every model call goes through your own project's AI Gateway, and Lines asks each one for zero data retention. Vercel allows that only on a paid Pro or Enterprise plan, or on a team that has bought AI Gateway credit. Free credit does not count, and a call that asks without it is refused. So, before your first race or chat, buy AI Gateway credit, any amount, and set a budget on your project, in AI Gateway, under Budgets. A Brief whose rules have no signed lines calls no model.

If your team has bought no AI Gateway credit, you can still race a model that keeps what it is sent, on public or made-up cases only. From your own machine, type `pnpm lines except <rule> --model <id>`, and then the rule's name when it asks. `pnpm lines models` says which models keep what they are sent. The press on the workbench comes later.

#### Or from your own machine

You need Node 24 or later, pnpm 10, and the Vercel CLI. Fork this repo, then clone your fork. In it:

```sh
pnpm install
pnpm test
pnpm lines init
```

`lines init` asks for your GitHub handle. From then on, only your yes counts. The rules that came with it turn back into drafts, for you to accept or delete.

Import your fork into Vercel, with `agents/brief` as its root directory, and deploy it. That gives you its address. Then:

```sh
vercel link --cwd agents/brief
pnpm lines setup
```

It connects your Slack, your repo, and your sign-in to the workbench, and saves each key in your Vercel project. `pnpm lines setup --dry-run` shows every step first, and does none of them. You also need a database: add Neon from the Vercel Marketplace, or set `DATABASE_URL` in Vercel to any Postgres. Lines makes its own tables in it.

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

The account then waits. Press your name at the foot of the rail, then the gear. That is **Settings**. On a phone the rail is closed, so open it first, with the square button at the bottom left. In **Settings, People**, you give it a yes, as an admin or a member, or a no, which deletes it. **Remove** ends someone's sessions and deletes them. Anyone `LINES_ADMINS` names is in already: a GitHub handle and its number, as ana:1234, or an email address, once they prove it by a code or by Google.

**One account, more ways in.** In **Settings, Integrations**, under **Ways in**, a person adds another way to sign in, from those that are on: GitHub, Google, or an email address. Each one opens the same account, with the same role, pins and keys.

- **To add one,** press **Add GitHub** or **Add Google**, and you go there and back. Or press **Add an email address**, and type the 6 digit code Lines sends to it. An account has one email address, so only one that began with GitHub can add one.
- **To take one off,** press **Remove**, then **Remove it**. You are signed out everywhere else, and your keys and applications stay. The way you first came in by stays.
- **A way that already opens another account here is refused,** and nothing changes. Lines never joins two accounts, and never because their addresses match. The owner can remove one in **Settings, People**, and then you add that way to the other. Removing an account deletes its pins, notes, keys, connected applications and ways in. That cannot be undone. What that person said in comments, and the drafts they sent, stay.
- **How Lines writes who did something never changes.** One who began with GitHub stays their GitHub handle.
- Someone whose account still waits can add nothing.

**Someone with no GitHub can still give a yes.** A yes is a commit in this Lines' own repo, where your rules are kept. One who began with GitHub, or has added it, makes it with their own GitHub key. One with none makes it through your GitHub App, the one people sign in with: in **Settings, People**, under **Lines' GitHub App key**, paste the private key GitHub gives you once, and press **Keep this key**. Lines keeps it sealed in your database and never shows it again, to anyone. The commit names the person by their Lines account. With **Own tokens only** on, no one writes without their own GitHub.

**An email address never goes in git.** Where Lines writes who did something, it writes a GitHub handle, or a Lines account's id and name. A check refuses a commit with an address in a rule's folder or in `rules/yeses.json`.

| | You, the owner | An admin | A member |
|---|---|---|---|
| Read the rules, the Brief, and the races | Yes | Yes | Yes |
| Chat, and draft rules with the agent | Yes | Yes | Yes |
| Start a race, which spends your money | Yes | Yes | No |
| Connect an application, such as a coding agent, whose asks spend your money | Yes | Yes | Yes |
| Accept a rule, and sign its lines | Yes | No | No |
| Say yes or no to people, and remove them | Yes | No | No |

An account that waits can do none of these, and a visitor who is not signed in starts nothing. Every ask in the chat spends your project's AI Gateway, up to 5 cents an ask, whoever asks it.

### 3. Write a rule

```sh
pnpm lines new size
pnpm lines accept size
```

The first asks for the rule's type, where it runs, its question, and its answers. A rule runs in the Brief, on each new issue, or only when asked, by an application you connect. The second shows you its words. To accept it, or to give any yes here, you type the rule's name. In the Brief, it now asks you about every case.

### 4. Race models on your cases

```sh
pnpm lines cases from owner/name
pnpm lines models
pnpm lines race size --cases owner-name --models vendor/model,vendor/other-model
```

A case is a closed issue whose label is one of your rule's options. A Flag's answers are yes and no, so you first say which labels mean each: [how, and the other places cases come from](packages/race/README.md), such as your own taps. The race says what it would cost, and calls nothing. Add `--go --cap 0.25` to run it, and it stops before it spends more than 25 cents. A race runs on your machine, so it needs a key: put `AI_GATEWAY_API_KEY` in `.env.local` at the top of your clone. On the web, a race reads its cases from `LINES_CASES_REPO`: the repo whose closed issues it reads, as owner/name, such as vercel/eve. Read only. Unset, `LINES_REPO`.

### 5. Sign its lines

```sh
pnpm lines sign size
```

It shows the winner, how often it was right, and where its lines sit. A Flag shows its yes and its no apart, and `--side yes` signs that side alone. If no model did well enough, there is nothing to sign, and the rule keeps asking.

### 6. Run the Brief

Commit, push, and let Vercel deploy. Then, in your channel, mention Lines with the word `brief`.

- **Undo** is on each card it files. After 3 undos in a rule's last 20, the rule stops filing by itself. `pnpm lines reopen size` starts it again.
- **`pnpm lines off size`** pauses a rule, and `on` brings it back.
- **`pnpm lines status`** shows what each rule may do.
- **Ask about it.** In the workbench, the chat says how your rules are doing, and drafts new ones with you. Only you accept a draft. It spends your AI Gateway, up to 5 cents an ask, so put a budget on the Gateway.
- **Every morning at 8:** set `LINES_MORNING` to `1` in Vercel, and `LINES_ZONE` to your time zone.

**The Try box** lets a visitor try your rules. It is off unless you set `LINES_TRY` to `1` and give it a key of your own, in `LINES_TRY_KEY`. Every visitor's try spends that key, so put a budget on it.

### 7. Use your rules in your coding agent, or a script

Your signed rules can answer your coding agent, or a script of your own: those in the Brief and those that run only when asked. Sign in at `<your app's address>/admin`, and in **Settings, Integrations**, press **Connect an application**. Pick what it is, and copy the one block the page shows. Your address is in it already. Open a new session in your agent, since one that was open may not see it, and ask. The page then says **Connected**.

There are two ways in, and the page shows first the one that fits:

- **With a key,** made for that application alone and shown once. No one has to press Allow, so a script can use it.
- **By signing in,** with no secret to copy. Your browser opens, and you press **Allow**.

For a script, start from [`ask-with-a-key.mjs`](agents/brief/scripts/ask-with-a-key.mjs): it asks one rule about one issue, and installs nothing.

An ask files nothing. What comes back:

- **A Sort:** its pick, and the score.
- **A Flag:** yes or no, and how likely yes is.
- **A Rate:** its level, the level's place on the scale, and the score.

Each says whether it is sure or likely, which model answered, and what the call cost. Where a person is needed, it says "approval required", and why.

- **Who can connect one:** you, an admin, or a member. Never an account that waits.
- **Every call spends your AI Gateway.** Lines puts no cap on it by day or by person, so put a budget on the Gateway.
- **One key may ask 60 times a minute,** to stop a loop that runs away. It is not a spending limit.
- **To stop one,** press **Disconnect** beside it. Its next ask is refused. If Codex then tells you to sign in, that is wrong for a key: make a new one. An answer of 503 is no refusal: Lines could not check who was asking, so keep the key, and ask again in a minute.
- **What was tried:** live, with a real model, Claude Code with a key, once. On the built app, with a stand-in for the model, Claude Code and Codex 0.178.0-alpha.5, each both ways, and a script with a key. All of it on Windows. Anything else is under **Something else**, and may not work. Lines lets no application register itself, so one that signs in must do it with a client ID metadata document, as those two do.

`pnpm lines help` lists every command. [`agents/brief/.env.example`](agents/brief/.env.example) names every variable. [`SECURITY.md`](SECURITY.md) says what Lines can and cannot reach.

## Watch a race in your terminal

You need Node 24 or later and pnpm 10. Clone this repo, and run `pnpm install` in it first. Then:

```sh
pnpm lines watch
pnpm lines watch type
```

The first plays a made-up race that comes with Lines. The second plays the last race of the rule `type` again, once you have raced it. Neither calls a model, and nothing is spent. Not at a terminal, such as in a pipe, it says the race's result in words instead.

It needs at least 80 columns by 24 rows. It opens in paper on a light terminal, and in night on a dark one, or where the terminal does not say which it is.

It starts on the director, the camera that cuts between shots by itself. The keys:

- **Space** pauses and plays. At the finish, it plays the race again.
- **R** starts again, on the next circuit.
- **C** changes the camera: the director, the circuit, the chase, and focus.
- **D** or **Escape** goes back to the director. The race starts there, so D changes nothing until you pick another camera.
- **P** jumps to just before the next pass.
- **1**, **2**, **3**, and on, each follow one model, the same one all race, whatever its place. Its number again goes back to the director. **Up** and **Down** follow the model one row above or below it on the board, and go round at its ends.
- **=** goes faster and **-** slower, from half speed to double.
- **Left** and **Right** change the circuit.
- **L** changes the look, paper or night. **M** changes the motion, as `--still` does. **T** changes the layout. **B** switches between dots and squares.
- **Q** quits.

Dots are the default. `--blocks` starts in squares, `--still` with less motion, on the circuit's map, and `--look paper` or `--look night` in that look. With `NO_COLOR` set, it draws in no colour, and keeps the shapes and each model's name.

### The font

The dots are braille, and in many fonts braille leaves a thin dark band between rows. The squares are half-blocks in two colours, and octants, and many fonts have no octants. Lines Grid Mono draws both. It is in `packages/watch/fonts`, made from Microsoft's Cascadia Mono, under the SIL Open Font License. [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) says more.

Use it at size 12 or 18. There the rows meet with no band, and the squares join with no seam. At some other sizes, such as 10, 13 and 16, a thin line can show between rows. All of this was measured at a screen scale of 100%.

To install it:

- **Windows:** select both `.ttf` files, right-click, and Install.
- **macOS:** open each in Font Book, and press Install.
- **Linux:** run `mkdir -p ~/.local/share/fonts && cp packages/watch/fonts/*.ttf ~/.local/share/fonts/ && fc-cache -f`. Then `fc-list | grep 'Lines Grid Mono'` shows two lines.

Then choose it in your terminal, with no added line spacing:

- **Windows Terminal:** Settings, your profile, Appearance, Font face, Lines Grid Mono, and Font size 12. Leave Line height as it is.
- **GNOME Terminal:** Preferences, your profile, Text, Custom font, Lines Grid Mono 12, and Cell spacing 1.00.
- **Alacritty:** in `~/.config/alacritty/alacritty.toml`, under `[font]`, `size = 12` and `normal = { family = "Lines Grid Mono" }`.
- **WezTerm:** in `.wezterm.lua` in your home folder, `config.font = wezterm.font('Lines Grid Mono')`, `config.font_size = 12`, and `config.custom_block_glyphs = false`. Not tried yet.
- **Any other terminal:** choose Lines Grid Mono, size 12, and no added line spacing.

`pnpm lines watch --check-font` shows how your terminal draws the dots and the squares. It starts no race.

**What was tried:** Windows Terminal on Windows, and GNOME Terminal and Alacritty on Ubuntu 24.04, on a virtual screen. A Mac and WezTerm are not tried yet. If squares show as boxes, press B for dots.

## How it sits beside EVE's `auto()`

[EVE](https://eve.dev) already has an approval helper called `auto()`. It asks a decision model to review one tool call. A `clear` runs, and a `caution` goes to a person. Lines does not replace it. Keep using it to guard your tools.

Lines adds what `auto()` does not have: answers you wrote, a score, lines you set for each rule from your own cases, and your signature on them.

## Mount a rule in your own EVE agent

A rule's folder, such as [`rules/type`](rules/type), has a `SKILL.md` you can hand to a coding agent, and a ready-made mount. The Sorts that came with Lines have both. For a Sort of your own, accept it, as in step 3, then run this. It writes both beside its `rule.json`:

```sh
node agents/brief/scripts/export-rules.mjs
```

The mount takes a Sort alone today. It refuses a Flag or a Rate, and says why. Your coding agent can still ask those, as in step 7.

By hand, for a rule named `size`, it is five steps in your agent's own folder:

1. Install the extension: `pnpm add @eve-lines/eve`.
2. Copy the rule's `rule.json` to `agent/lib/rules/size/rule.json`, and its mount, `eve/size.ts`, to `agent/extensions/size.ts`.
3. In `agent/extensions/size.ts`, fill in one function: what a yes should do.
4. In your agent's instructions, say when to call the rule's tool, `size__decide`.
5. Build it: `pnpm exec eve build`.

If the build stops and says `"extractSummary" is not exported`, your app names an older `ai` package than EVE itself needs: from 1.13.0 on, EVE asks for `ai` 7.1.4 or later, with a rule mounted or without. Run `pnpm add ai@7.1.18`, or a later 7, and build again.

A dash in a rule's name becomes an underscore in the mount's name and the tool's, but not in the folder's: `made-up-size` gives `agent/lib/rules/made-up-size/rule.json`, `eve/made_up_size.ts`, and `made_up_size__decide`.

Your agent gets one tool. A person gets the question, and your function gets the answer. Your agent's own model never sees the options, so it cannot pick one.


## What works today

| | |
|---|---|
| Rules: write, accept, pause, undo, delete | Works |
| Cases, the race, and signing, from the command line | Works |
| The three types of rule: Sort, Flag, and Rate | Works. One of each has been raced on real issues, signed, and asked by a coding agent |
| Where a rule runs: in the Brief, or only when asked | Works. Live, only Sorts have run in the Brief. A Flag and a Rate have run only when asked |
| A Flag's and a Rate's cards in Slack | Tested on stand-ins only. No real Slack has shown one yet |
| The Brief in Slack, and its taps | Runs on a real Slack and GitHub. It labels by itself on signed lines, and a tap labels |
| Undo | Works on a real Slack and GitHub: it takes the label off the issue, and the rule counts it |
| The stop at 3 undos | Tested on stand-ins. Live, it has counted one undo, not yet three |
| Connecting Slack from one link | Proven live: the app made from the link, its address verified, the owner's claim, and a Brief with cards |
| Postgres | Runs on Neon. Tested with Neon's driver and the standard one, on a Postgres inside the tests |
| Export: a rule's folder, with its mount | Works, for a Sort alone. The mount is on npm as [`@eve-lines/eve`](https://www.npmjs.com/package/@eve-lines/eve) |
| The workbench, on your own machine | Works |
| The workbench, on the web: sign-in, accounts, and People | Works with real GitHub sign-in, tested with a second real person |
| The workbench, on the web: the chat | Works. A real model answers and drafts rules |
| The workbench, on the web: a race | Works. The 150-issue race above ran there |
| The workbench, on the web: a Flag and a Rate | Proven live, on closed issues of vercel/eve: each accepted, raced, and signed by the owner. The Flag's model was right on 713 of 750. The Rate's picked the exact level on 514 of 720, and its signed lines answer about one issue in three. The rest go to a person |
| The workbench, on the web: a yes becomes a commit | Proven live on a real repo: an owner signed in by email accepts, and a member's draft the owner accepted, each a commit naming the owner. A pull request in its place is tested on stand-ins only |
| The workbench, on the web: sign-in by email | Proven live: sign-up by a code, a wrong or spent code refused, the limit on codes, and an unknown address answered like a known one |
| One account, more ways in | Seen live on Dec 19, 2026: the owner, who came in by GitHub, added a real Google and signed in by it to the same account, and added a real email address by the code that came to its inbox. Not yet tried live: signing in by that address, and removing a way. On the built app, with a made-up GitHub, Google, and mail: GitHub then Google, GitHub then an email address, a code then Google, a code then GitHub, and Google then GitHub. Each was added, signed in by, and removed |
| Your rules in your coding agent | Works on a live Lines: Claude Code, on Windows, signed in and asked three signed rules, once each. The Sort and the Flag answered. The Rate's score was below its call line, so it said a person decides. A Rate that answers with a level is tested on stand-ins only. Not yet tried on a Mac, on Linux, or on a new copy |
| Connect an application: a key, or a sign-in | Seen live once, on Dec 19, 2026: Claude Code with a key asked a Sort, a real model answered for $0.000016, and after Disconnect its next call was refused. On the built app, with a stand-in for the model: Claude Code and Codex both ways, and a script with a key |
| Deploy it, on a new copy | Proven live: by the button and the setup page, in about 19 minutes |
| On a new copy: a member's chat, an admin's race, and the owner's sign | Proven with stand-ins only. Live model calls on a Vercel Hobby team need bought AI Gateway credit, and the page has no exception press yet |

To watch the Brief run, with real taps on the stand-ins: `pnpm --dir agents/brief prove`.

## Licence

The code is [MIT](LICENSE). The licence covers the code, not the Lines name or logo, which stay Built By APE's. See the [notice](apps/workbench/public/brand/lines/NOTICE.md) beside the logo.
