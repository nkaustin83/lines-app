// An owner's whole path through a deployed Lines, as a stranger's one-button copy runs it, by the orchestrator's order of Dec 17,
// planning's call: C12 broke one step at a time on real copies, and this walks every step before a copy does. The app is the real
// production build, the Brief's with the workbench's pages served before it as Vercel serves them, over a real Postgres on this
// machine, pressed in a real browser. Resend, GitHub, Slack and the AI Gateway are stand-ins in the app's own process,
// test/owner-stand-ins.mjs, and every other call beyond this machine is written down and stopped. No key, no model, no money.
//
// It walks it twice: as an owner who signs in by an email code, and as one who signs in with GitHub. Each: the setup code; the
// App, made on GitHub's page; the owner; the repos, whose step writes config/owner.json, and the redeploy that carries it, after
// which the page stays open; Slack, and the claim typed in the channel, kept with its answer sent; Convert of one rule; a second
// person let in from People; their draft, sent and accepted; a race and the signing of its lines, each a commit naming the owner;
// and the rules repo held to Lines' own rules for a yes.
//
//   pnpm --dir apps/workbench prove:owner            both
//   pnpm --dir apps/workbench prove:owner email      one
//
// While it builds it writes the copy's config/owner.json as the copy has it then, and puts it back after, whatever happens.
import { execSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, request as ask } from "node:http";
import { join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { chromium } from "@playwright/test";

import { agentDir, check, finish, freePort, reached, seedCatalog, wait, watcher, work } from "../../../agents/brief/scripts/harness.mjs";
import { postgresHere } from "../../../agents/brief/scripts/postgres-here.mjs";

const bench = fileURLToPath(new URL("..", import.meta.url));
const root = join(bench, "..", "..");
const began = Date.now();
// elsewhere: an email owner whose rules repo is not the copy's own. Planning's call, Dec 17: the repo step keeps the repos first.
const KINDS = (process.argv[2] ? [process.argv[2]] : ["email", "github", "elsewhere"]).filter((k) => ["email", "github", "elsewhere"].includes(k));
/** The copy's own repo, as Vercel names it: the rules repo on the one-button path, and another one for elsewhere. */
const COPY_OWN = (kind) => (kind === "elsewhere" ? "made-up/lines" : RULES_REPO);
if (KINDS.length === 0) {
  console.log("FAIL  Say email, github or elsewhere, or nothing for all three.");
  process.exit(1);
}

// The copy's own config/owner.json, put back however this ends.
const ownerFile = join(root, "config", "owner.json");
const asItWas = readFileSync(ownerFile, "utf8");
const putBack = () => {
  if (readFileSync(ownerFile, "utf8") !== asItWas) writeFileSync(ownerFile, asItWas);
};
process.on("exit", putBack);
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => process.exit(130));

const RULES_REPO = "made-up/rules";
const ISSUES_REPO = "made-up/issues";
const MODEL = "made-up/careful-1";
const RULE = "type";
const CODE = "made-up setup code";
const CHANNEL = "C0MADEUP01";
const TEAM = "T0MADEUP";
const SLACK_PERSON = "U0OWNER";
/** Made up, at run time: no file of Lines holds a token's shape. */
const BOT = ["xoxb", "1234567890", "madeup"].join("-");
const SIGNING = "0123456789abcdef0123456789abcdef";
const GITHUB_OWNER = { login: "made-up-owner", id: 4242 };
const plain = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(path|systemroot|temp|tmp|tmpdir|home|userprofile|comspec|pathext|appdata|localappdata|programdata|lang)$/i.test(name)));
const sh = (command, cwd, env = plain) => execSync(command, { cwd, env, stdio: ["ignore", "ignore", "inherit"], timeout: 600_000 });

/** The production build, with config/owner.json as the copy has it then: the Brief's server, and the workbench's pages. */
function buildWith(label, owner) {
  const out = join(work, `built-${label}`);
  writeFileSync(ownerFile, `${JSON.stringify(owner, null, 2)}\n`);
  try {
    seedCatalog(agentDir);
    sh("pnpm exec eve build", agentDir, { ...plain, LINES_ZONE: "" });
    cpSync(join(agentDir, ".output"), out, { recursive: true });
    sh("pnpm run build", bench);
    cpSync(join(bench, "dist"), join(out, "pages"), { recursive: true });
  } finally {
    putBack();
  }
  return out;
}

/** A Slack request, signed as Slack signs it, with the secret the owner kept. */
const signed = (body) => {
  const stamp = String(Math.floor(Date.now() / 1000));
  return { "content-type": "application/json", "x-slack-request-timestamp": stamp, "x-slack-signature": `v0=${createHmac("sha256", SIGNING).update(`v0:${stamp}:${body}`).digest("hex")}` };
};
let mentions = 0;
const mention = (words) => {
  mentions += 1;
  const ts = `1765200${String(mentions).padStart(3, "0")}.000100`;
  return JSON.stringify({
    type: "event_callback", team_id: TEAM, api_app_id: "A0MADEUP", event_id: `EvOwner${mentions}`, event_time: 1765200000 + mentions,
    authorizations: [{ team_id: TEAM, user_id: "U0BOT", is_bot: true }],
    event: { type: "app_mention", user: SLACK_PERSON, channel: CHANNEL, channel_type: "channel", team: TEAM, ts, event_ts: ts, text: `<@U0BOT> ${words}` },
  });
};

const lines = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon", ".png": "image/png", ".json": "application/json" };

// A build already made, named by LINES_PROVE_OWNER_FIRST, while a step is being mended. A proof that counts builds its own.
const first = process.env.LINES_PROVE_OWNER_FIRST && existsSync(join(process.env.LINES_PROVE_OWNER_FIRST, "pages")) ? process.env.LINES_PROVE_OWNER_FIRST : buildWith("first", { about: "The one person whose yes counts here, by GitHub handle. lines init writes it.", github: null });
let peakApp = 0;

for (const kind of KINDS) {
  const byEmail = kind !== "github";
  console.log(`\nAs an owner who signs in ${byEmail ? "by an email code" : "with GitHub"}${kind === "elsewhere" ? ", whose rules repo is not the copy's own" : ""}:`);
  const say = (name) => `${{ email: "Email owner", github: "GitHub owner", elsewhere: "Rules elsewhere" }[kind]}: ${name}`;
  const dir = join(work, `owner-${kind}`);
  mkdirSync(dir, { recursive: true });
  // The copy's rules repo, as the public cut leaves it: its rules, accepted by someone else, and no one's yes.
  const seed = { "rules/lists.json": readFileSync(join(root, "rules", "lists.json"), "utf8"), "config/owner.json": `${JSON.stringify({ github: null }, null, 2)}\n` };
  for (const id of ["area", "has-proof", "priority", "type"]) for (const f of ["rule.json", "labels.json"]) seed[`rules/${id}/${f}`] = readFileSync(join(root, "rules", id, f), "utf8");
  writeFileSync(join(dir, "seed.json"), JSON.stringify({ files: seed }));
  const options = JSON.parse(seed[`rules/${RULE}/rule.json`]).options.map((o) => o.id);
  const how = { dir, person: kind === "github" ? GITHUB_OWNER : null, rulesRepo: RULES_REPO, issuesRepo: ISSUES_REPO, copyOwn: COPY_OWN(kind), model: MODEL, options };
  const repo = () => JSON.parse(readFileSync(join(dir, "repo.json"), "utf8")).files;
  const commits = () => lines(join(dir, "commits.jsonl"));
  const watch = join(dir, "out.txt");

  const postgres = await postgresHere();
  for (const statement of readFileSync(join(agentDir, "tables.sql"), "utf8").replace(/^--.*$/gm, "").split(";")) if (statement.trim() !== "") await postgres.db.query(statement);
  const frontPort = await freePort();
  const base = `http://localhost:${frontPort}`;
  let app = null;
  let appPort = 0;
  let pages = "";
  const start = async (built) => {
    appPort = await freePort();
    pages = join(built, "pages");
    app = spawn(process.execPath, [join(built, "server", "index.mjs")], {
      cwd: built,
      stdio: ["ignore", openSync(join(dir, "app-log.txt"), "a"), openSync(join(dir, "app-log.txt"), "a")],
      env: {
        ...plain, NODE_ENV: "production", VERCEL_ENV: "production", PORT: String(appPort), HOST: "127.0.0.1",
        NODE_OPTIONS: `--import ${pathToFileURL(join(bench, "test", "owner-stand-ins.mjs")).href} ${watcher}`, WATCH_FILE: watch, OWNER_STAND_IN: JSON.stringify(how),
        // A stranger's copy, on the one-button path: its database, its address, the setup code, and Resend from the Marketplace.
        // What Vercel sets on a copy deployed from its own repo, which on the one-button path is the rules repo: the door out reads
        // it as the rules repo until the repo step keeps one.
        VERCEL_GIT_REPO_OWNER: COPY_OWN(kind).split("/")[0], VERCEL_GIT_REPO_SLUG: COPY_OWN(kind).split("/")[1], VERCEL_GIT_COMMIT_REF: "main",
        DATABASE_URL: postgres.url, BETTER_AUTH_URL: base, LINES_SETUP_CODE: CODE, RESEND_API_KEY: "re_madeUpKey123", LINES_EMAIL_FROM: "Lines <sign-in@lines.example>", AI_GATEWAY_API_KEY: "made-up",
      },
    });
    for (const end = Date.now() + 60_000; ; await wait(250)) {
      if ((await fetch(`http://127.0.0.1:${appPort}/eve/v1/health`).catch(() => null)) !== null) return;
      if (Date.now() > end || app.exitCode !== null) throw new Error("the built app did not start");
    }
  };
  const stop = () => {
    if (!app) return;
    try {
      if (process.platform === "win32") execSync(`taskkill /pid ${app.pid} /T /F`, { stdio: "ignore" });
      else app.kill("SIGKILL");
    } catch {}
    app = null;
  };
  // In front, as Vercel: the pages first, then the app's own routes.
  const front = createServer((req, res) => {
    const url = new URL(req.url ?? "/", base);
    const name = url.pathname === "/" ? "index.html" : /^\/admin\/?$/.test(url.pathname) ? "admin.html" : decodeURIComponent(url.pathname).replace(/^[\\/]+/, "");
    const file = normalize(join(pages, name));
    if (!url.pathname.startsWith("/eve/") && file.startsWith(pages) && existsSync(file) && statSync(file).isFile()) {
      return void res.writeHead(200, { "content-type": TYPES[file.slice(file.lastIndexOf("."))] ?? "application/octet-stream" }).end(readFileSync(file));
    }
    const out = ask({ host: "127.0.0.1", port: appPort, method: req.method, path: req.url, headers: req.headers }, (got) => {
      // Where the app sends the browser to GitHub's own sign-in, which says yes at once. A browser follows a redirect where no
      // route in it can stop it, so it is turned here, as hosted.spec.ts turns it, and nothing ever reaches GitHub.
      const to = typeof got.headers.location === "string" ? URL.parse(got.headers.location) : null;
      if (to?.origin === "https://github.com" && to.pathname === "/login/oauth/authorize") {
        got.headers.location = `${to.searchParams.get("redirect_uri")}?code=good&state=${encodeURIComponent(to.searchParams.get("state") ?? "")}`;
      }
      res.writeHead(got.statusCode ?? 502, got.headers);
      got.pipe(res);
    });
    out.on("error", () => res.writeHead(502).end());
    req.pipe(out);
  });
  await new Promise((up) => front.listen(frontPort, "127.0.0.1", up));

  const browser = await chromium.launch({ channel: "chrome" });
  const left = [];
  /** The browser's requests a route answered here, which never left. */
  const turned = new WeakSet();
  /** A browser of its own. GitHub's pages say yes at once and send it straight back; nothing reaches GitHub. */
  const person = async () => {
    const context = await browser.newContext();
    // Whatever the browser fetched from beyond this machine, whether or not a route was asked first.
    context.on("requestfinished", (r) => {
      const host = URL.parse(r.url())?.hostname ?? "";
      if (/^https?:/.test(r.url()) && !["localhost", "127.0.0.1", "[::1]"].includes(host) && !turned.has(r)) left.push(`${r.method()} ${r.url().split("?")[0]}`);
    });
    await context.route(/^https:\/\/(github\.com|api\.slack\.com|slack\.com)\//, async (route) => {
      const r = route.request();
      const url = new URL(r.url());
      if (url.pathname === "/settings/apps/new" && r.method() === "POST") {
        const manifest = JSON.parse(new URLSearchParams(r.postData() ?? "").get("manifest") ?? "{}");
        turned.add(r);
        return route.fulfill({ status: 302, headers: { location: `${manifest.redirect_url}?code=good&state=${url.searchParams.get("state")}` } });
      }
      if (url.pathname === "/login/oauth/authorize") return turned.add(r), route.fulfill({ status: 302, headers: { location: `${url.searchParams.get("redirect_uri")}?code=good&state=${url.searchParams.get("state")}` } });
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on("pageerror", (e) => said.push(`page error: ${String(e).slice(0, 300)}`));
    page.on("console", (m) => void (m.type() === "error" ? said.push(`console: ${m.text().slice(0, 300)}`) : 0));
    page.on("response", async (r) => {
      if (r.status() < 400 || !r.url().startsWith(base)) return;
      const body = await r.text().catch(() => "");
      said.push(`${r.status()} ${r.request().method()} ${r.url().replace(base, "")} ${body.slice(0, 200)}`);
    });
    return page;
  };
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const codeFor = (email) => /\b(\d{6})\b/.exec([...lines(join(dir, "mail.jsonl"))].reverse().find((m) => m.to.some((t) => String(t).includes(email)))?.text ?? "")?.[1] ?? "";
  const row = (page, id) => page.locator(`[data-rule-row="${id}"]`);
  /** Runs a step: what it checks is what it returns, and a step that throws fails with its words. */
  const said = [];
  let looking = null;
  const step = async (name, run) => {
    said.length = 0;
    try {
      const [ok, detail = ""] = await run();
      check(say(name), ok, detail);
      return ok;
    } catch (e) {
      const words = String(e instanceof Error ? e.message : e).split("\n");
      check(say(name), false, `${words[0].slice(0, 200)} ${words.find((w) => /waiting for/.test(w))?.trim().slice(0, 200) ?? ""}`);
      // What the page showed, and what went wrong on it, so a failed step says why.
      const shown = looking ? await looking.locator("body").innerText().catch(() => "") : "";
      const log = existsSync(join(dir, "app-log.txt")) ? readFileSync(join(dir, "app-log.txt"), "utf8").split("\n").filter((l) => /error|refus/i.test(l) && !/startTyping|setStatus/.test(l)).slice(-4).map((l) => `app: ${l.slice(0, 300)}`) : [];
      for (const line of [...said.slice(-6), ...log, `It showed: ${shown.replace(/\s+/g, " ").slice(0, 400)}`]) console.log(`      ${line}`);
      return false;
    }
  };

  let owner = "";
  try {
    await start(first);
    const page = await person();
    looking = page;
    // 1. The setup code.
    await step("The setup page asks for its code, and opens to it", async () => {
      await page.goto(`${base}/setup.html`);
      await page.getByLabel("Setup code").fill(CODE);
      await button(page, "Go on").click();
      await page.locator('[data-step="1"][data-done]').waitFor();
      return [true];
    });
    // 2. The App.
    await step("The App is made on GitHub's page, and its keys come back sealed", async () => {
      await button(page, "Make it on GitHub").click();
      await page.locator('[data-step="2"][data-done]').waitFor();
      const kept = (await postgres.db.query(`select "sealed" from "lines_app"`)).rows;
      return [kept.length === 1 && !JSON.stringify(kept).includes("PRIVATE KEY"), `${kept.length} kept`];
    });
    // 3. The owner.
    await step(byEmail ? "They sign in by an email code, and are this Lines' owner" : "They sign in with GitHub, and are this Lines' owner", async () => {
      const three = page.locator('[data-step="3"]');
      if (byEmail) {
        await three.getByLabel("Your name").fill("C12 Owner");
        await three.getByLabel("Email").fill("owner@example.com");
        await button(page, "Email me a code").click();
        // The send's answer empties the box for the new code, and turns the button to Sign in: fill it after that.
        await button(page, "Sign in").waitFor();
        await three.getByLabel("The code").fill(codeFor("owner@example.com"));
        await button(page, "Sign in").click();
      } else {
        await three.getByRole("button", { name: "Sign in with GitHub", exact: true }).click();
      }
      await button(page, "Be this Lines' owner").click();
      await page.locator('[data-step="3"][data-done]').waitFor();
      const [kept] = (await postgres.db.query(`select "name" from "lines_settings" where "name" = 'LINES_OWNER_ACCOUNT'`)).rows;
      return [kept !== undefined];
    });
    // 4. The repos, and owner.json in the repo.
    await step("The repo step writes config/owner.json naming them, in one commit by the App", async () => {
      await button(page, "List the App's repos").click();
      await page.getByLabel("Where your rules are kept").selectOption(RULES_REPO);
      await page.getByLabel("Whose issues the Brief reads").selectOption(ISSUES_REPO);
      await page.locator('[data-step="4"]').getByRole("button", { name: "Keep these" }).click();
      await page.locator('[data-step="4"][data-done]').waitFor();
      const written = JSON.parse(repo()["config/owner.json"]);
      owner = written.github ?? written.lines ?? "";
      const right = byEmail ? written.github === null && /^lines:[A-Za-z0-9]+ C12 Owner$/.test(written.lines ?? "") : written.github === GITHUB_OWNER.login;
      return [right && commits().length === 1, JSON.stringify(written)];
    });
    // The redeploy that carries it: Vercel builds the copy again from its repo, which is the rules repo.
    stop();
    if (!existsSync(join(dir, "repo.json"))) throw new Error("the repo step wrote nothing, so there is nothing to redeploy");
    // Elsewhere, owner.json went to the rules repo, not the copy's own, so the copy's next build is the first one again.
    const second = kind === "elsewhere" ? first : buildWith(`then-${kind}`, JSON.parse(repo()["config/owner.json"]));
    await start(second);
    await step("After the redeploy that carries owner.json, the page is still open to them, at Slack", async () => {
      await page.reload();
      await page.locator('[data-step="5"]').waitFor();
      const locked = await page.getByText("This Lines already has its owner.").count();
      return [locked === 0 && (await page.getByLabel("Bot token, from OAuth & Permissions").count()) === 1, `${locked} locked`];
    });
    // 5. Slack, and the claim in the channel.
    await step("Slack: the token and secret are kept, the claim typed in the channel keeps it and the owner, and its answer is sent", async () => {
      await page.getByLabel("Bot token, from OAuth & Permissions").fill(BOT);
      await page.getByLabel("Signing secret, from Basic Information").fill(SIGNING);
      await page.locator('[data-step="5"]').getByRole("button", { name: "Keep these" }).click();
      await page.locator("[data-slack-steps]").waitFor();
      await button(page, "Tell the Brief it is you").click();
      const claim = page.getByRole("status");
      await claim.filter({ hasText: "type @Lines and then this code" }).waitFor();
      const code = (await claim.textContent())?.match(/\b\d{6}\b/)?.[0] ?? "";
      const body = mention(code);
      const got = await fetch(`${base}/eve/v1/slack`, { method: "POST", headers: signed(body), body });
      const kept = async () => (await postgres.db.query(`select "name" from "lines_settings" where "name" in ('LINES_BRIEF_CHANNEL', 'LINES_OWNER')`)).rows.length === 2;
      for (const end = Date.now() + 30_000; Date.now() < end && !(await kept()); await wait(250));
      const answered = () => lines(join(dir, "slack.jsonl")).some((c) => c.method === "chat.postEphemeral" && c.channel === CHANNEL);
      for (const end = Date.now() + 15_000; Date.now() < end && !answered(); await wait(250));
      await page.reload();
      await page.locator('[data-step="5"][data-done]').waitFor();
      const shown = await page.locator('[data-step="5"]').textContent();
      return [got.status < 300 && (await kept()) && answered() && (shown ?? "").includes(`The Brief posts in ${CHANNEL}`), `HTTP ${got.status}, kept ${await kept()}, answered ${answered()}`];
    });
    // 6. Convert, C12 break 7.
    await page.goto(`${base}/admin.html?layout=canvas`);
    await page.locator("[data-rules-bar]").waitFor();
    await step(`Convert accepts ${RULE}, and the commit names them as owner.json does`, async () => {
      await row(page, RULE).getByRole("button", { name: "Convert", exact: true }).click();
      await row(page, RULE).filter({ hasText: "Accepted" }).waitFor();
      const accepted = JSON.parse(repo()[`rules/${RULE}/rule.json`]).acceptedBy;
      const last = commits().at(-1);
      return [accepted === owner && (last?.message ?? "").includes(`, by ${owner} at `) && (await page.getByText("Nobody can accept yet").count()) === 0, `${accepted}; ${last?.message.split("\n")[0]}`];
    });
    // 7. A second person, let in from People.
    const theirs = await person();
    await step("A second person makes an account by email, and the owner lets them in from People", async () => {
      await theirs.goto(`${base}/admin.html?create`);
      await theirs.getByLabel("Your name").fill("Made-up Member");
      await theirs.getByLabel("Email").fill("member@example.com");
      await button(theirs, "Email me a code").click();
      await theirs.locator('[data-by-code="code"]:not([data-busy])').waitFor();
      await theirs.getByLabel("The code").fill(codeFor("member@example.com"));
      await button(theirs, "Create my account").click();
      await theirs.getByRole("heading", { name: "Your account is made" }).waitFor();
      await page.reload();
      await page.getByRole("button", { name: "People 1 waiting" }).click();
      const people = page.locator("[data-people]");
      await people.getByRole("button", { name: "Member: Made-up Member" }).click();
      await people.getByRole("status").filter({ hasText: "is a member" }).waitFor();
      const [them] = (await postgres.db.query(`select "role" from "lines_user" where "name" = 'Made-up Member'`)).rows;
      return [them?.role === "member", them?.role];
    });
    // 8. Their draft, sent, and accepted by the owner.
    await step("Their draft is sent to the owner, who accepts it by Convert, and the commit names the owner", async () => {
      await button(theirs, "Look again").click();
      await theirs.locator("[data-rules-bar]").waitFor();
      await button(theirs, "New rule").click();
      const labels = theirs.locator("[data-rule-labels]");
      await labels.getByLabel("Project").selectOption("eve");
      await labels.getByLabel("Workflow").selectOption("new-issues");
      await labels.getByLabel("Rule type").selectOption("flag");
      await theirs.locator("[data-rule-id]").fill("stale");
      await theirs.locator("[data-rule-question]").fill("Pick whether this GitHub issue is stale.");
      for (const [k, [o, s]] of [["stale", "Nothing new in a year."], ["not-stale", "Something new."]].entries()) {
        await theirs.locator(`[data-rule-option="${k}"]`).getByLabel("Id", { exact: true }).fill(o);
        await theirs.locator(`[data-rule-option="${k}"]`).getByLabel("Sentence").fill(s);
      }
      await button(theirs, "Send to owner").click();
      await row(theirs, "stale").filter({ hasText: "Sent to the owner" }).waitFor();
      await page.reload();
      await row(page, "stale").filter({ hasText: "Sent by" }).waitFor();
      await row(page, "stale").getByRole("button", { name: "Keep writing" }).click();
      await button(page, "Convert").click();
      await row(page, "stale").filter({ hasText: "Accepted" }).waitFor();
      const accepted = JSON.parse(repo()["rules/stale/rule.json"] ?? "{}").acceptedBy;
      return [accepted === owner && (await postgres.db.query(`select * from "lines_drafts"`)).rows.length === 0, accepted];
    });
    // 9. A race, and its lines signed by the hosted yes.
    await step(`They race ${RULE} on the closed issues, with a made-up model on a stand-in Gateway, nothing spent, and sign its lines`, async () => {
      await page.reload();
      await row(page, RULE).getByRole("button", { name: "Race", exact: true }).click();
      const panel = row(page, RULE).locator("[data-race-panel]");
      await panel.getByRole("checkbox", { name: new RegExp(MODEL.replace("/", "\\/")) }).check();
      await panel.getByRole("button", { name: "See the cost" }).click();
      await panel.locator("[data-race-cost]").waitFor();
      await panel.getByRole("button", { name: "Race", exact: true }).click();
      const one = panel.locator(`[data-raced="${MODEL}"]`);
      await one.getByRole("button", { name: "Sign these lines" }).waitFor({ timeout: 60_000 });
      await one.getByRole("button", { name: "Sign these lines" }).click();
      await one.getByRole("textbox").fill(RULE);
      await one.getByRole("button", { name: "Sign", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "lines are signed" }).waitFor({ timeout: 30_000 });
      const signedBy = JSON.parse(repo()[`rules/${RULE}/lines.json`] ?? "{}").lines?.[0]?.signedBy;
      const last = commits().at(-1);
      return [signedBy === owner && (last?.message ?? "").includes(`, by ${owner} at `), `${signedBy}; ${last?.message.split("\n")[0]}`];
    });
    // 10. The rules repo, held to Lines' own rules for a yes.
    await step("The rules repo holds: every yes is the owner's, given here, each its own commit of rule files alone, with no agent's name and no email", async () => {
      const { readRuleset, isRulesetFile } = await import(pathToFileURL(join(root, "packages", "rules", "src", "index.ts")).href);
      const files = repo();
      const set = await readRuleset(files);
      const yeses = JSON.parse(files["rules/yeses.json"] ?? '{"yeses":[]}').yeses;
      const wrong = [];
      for (const y of yeses) if (y.by !== owner || y.via !== "hosted") wrong.push(`${y.kind} ${y.rule} by ${y.by}`);
      // A yes given here is a commit of its own: that yes alone, rule files alone, and nothing of an agent's.
      for (const c of commits().slice(1)) {
        const [head] = c.message.split("\n");
        if (!/^rules\/[a-z0-9-]+: /.test(head) || !head.endsWith(` at ${head.split(" at ").at(-1)}`) || !head.includes(`, by ${owner} at `)) wrong.push(`commit "${head}"`);
        if (/co-authored-by:|generated with/i.test(c.message)) wrong.push(`an agent's name on "${head}"`);
        for (const p of c.paths) if (!isRulesetFile(p)) wrong.push(`"${head}" changes ${p}`);
      }
      for (const [p, text] of Object.entries(files)) if ((p.startsWith("rules/") || p === "config/owner.json") && /[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}/i.test(text)) wrong.push(`an email address in ${p}`);
      const states = Object.fromEntries(set.rules.map((r) => [r.id, r.state]));
      if (states[RULE] !== "signed" || states["stale"] !== "accepted") wrong.push(`states ${JSON.stringify(states)}`);
      return [wrong.length === 0 && yeses.length === 3, wrong.join("; ") || `${yeses.length} yeses`];
    });
    check(say("Nothing left this machine: not from the app, and not from the browser"), reached(watch).length === 0 && left.length === 0, [...reached(watch), ...new Set(left)].join(", "));
  } catch (e) {
    check(say("The walk goes on to its end"), false, String(e instanceof Error ? e.message : e).split("\n")[0].slice(0, 300));
  } finally {
    stop();
    peakApp = Math.max(peakApp, Number(existsSync(join(dir, "app-rss.txt")) ? readFileSync(join(dir, "app-rss.txt"), "utf8") : 0));
    await browser.close().catch(() => {});
    front.close();
    await postgres.close();
  }
}

const mb = (kb) => `${Math.round(kb / 1024)} MB`;
console.log(`\nIt took ${Math.round((Date.now() - began) / 1000)} s. Peak memory: this proof ${mb(process.resourceUsage().maxRSS)}, the app ${mb(peakApp)}, Chrome not counted.`);
finish();
