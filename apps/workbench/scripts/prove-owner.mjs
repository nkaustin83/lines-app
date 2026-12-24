// An owner's whole path through a deployed Lines, as a stranger's one-button copy runs it, by the orchestrator's order of Dec 17,
// planning's call: C12 broke one step at a time on real copies, and this walks every step before a copy does. The app is the real
// production build, the Brief's with the workbench's pages served before it as Vercel serves them, over a real Postgres on this
// machine, pressed in a real browser. Resend, GitHub, Slack and the AI Gateway are stand-ins in the app's own process,
// test/owner-stand-ins.mjs, and every other call beyond this machine is written down and stopped. No key, no model, no money.
//
// It walks it twice: as an owner who signs in by an email code, and as one who signs in with GitHub. Each: the setup code; the
// App, made on GitHub's page; the owner; the repos, whose step writes config/owner.json, and the redeploy that carries it, after
// which the page stays open; Slack, and the claim typed in the channel, kept with its answer sent; Convert of one rule; a second
// person let in from People; their draft, sent and accepted; a Flag and a Rate, from New rule; the redeploy that carries them, which the page
// says is live; a race of each and the signing of its lines, each a commit naming the owner;
// and the rules repo held to Lines' own rules for a yes. The owner whose rules are elsewhere keeps two projects, and picks one for each new rule. Once, for the GitHub owner, a Flag goes the pull request way too, LINES_RULES_VIA=pr:
// Convert, merge, race, Sign, merge, live, with a press that would clash held.
//
//   pnpm --dir apps/workbench prove:owner            both
//   pnpm --dir apps/workbench prove:owner email      one
//
// While it builds it writes the copy's config/owner.json as the copy has it then, and puts it back after, whatever happens.
import { execSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { createServer, request as ask } from "node:http";
import { join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { chromium } from "@playwright/test";

import { agentDir, check, finish, freePort, reached, seedCatalog, wait, watcher, work } from "../../../agents/brief/scripts/harness.mjs";
import { postgresHere } from "../../../agents/brief/scripts/postgres-here.mjs";
import { CHROME } from "../test/chrome.ts";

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
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => process.exit(130));

const RULES_REPO = "made-up/rules";
const ISSUES_REPO = "made-up/issues";
const MODEL = "made-up/careful-1";
const RULE = "type";
// The walk's Flag and Rate, from New rule to a signed line: Nate's order of Dec 18, Phase H, item 16.
const FLAG = "is-question";
const RATE = "how-hard";
const LEVELS = ["easy", "middling", "hard"];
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

// G2 redone, Nate's order of Dec 18, item 5: "The owner walk adds the connect, one ask, and a Disconnect." The Brief's list, which
// the ask tool is made from when Lines starts, is the file every yes writes beside the rules.
const BRIEF_LIST = "agents/brief/agent/lib/brief-rules.generated.ts";
/** Each file of the checkout a copy's build put its own in place of, as it was, or null where there was none: put back however this ends. */
const asItWasHere = new Map();
/** Each folder a copy's build made, so it goes too, deepest first. */
const madeHere = [];
const putCopyBack = () => {
  for (const [file, text] of asItWasHere) {
    if (text === null) rmSync(file, { force: true });
    else if (!existsSync(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text);
  }
  asItWasHere.clear();
  // Only a folder left empty goes: rmdirSync refuses one that holds anything.
  for (const folder of madeHere.splice(0).reverse()) {
    try {
      rmdirSync(folder);
    } catch {}
  }
};
// Both come before anything else that runs when this ends, config/owner.json first. The harness takes its own folder away then, which can
// take a while, and a window closed in the middle of that must not leave a copy's files in the checkout. Nothing above here writes one.
process.prependListener("exit", putCopyBack);
process.prependListener("exit", putBack);
/**
 * The copy's next deploy, from its own repo: its rules, and the Brief's list the yeses wrote, in the checkout while it builds, since the
 * list imports each rule's own file. Every file is put back after.
 */
function buildCopy(label, files) {
  try {
    for (const [path, text] of Object.entries(files)) {
      if (typeof text !== "string" || !(path.startsWith("rules/") || path === BRIEF_LIST)) continue;
      const file = join(root, path);
      if (!asItWasHere.has(file)) asItWasHere.set(file, existsSync(file) ? readFileSync(file, "utf8") : null);
      const folder = join(file, "..");
      if (!existsSync(folder)) madeHere.push(folder);
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, text);
    }
    return buildWith(label, JSON.parse(files["config/owner.json"]));
  } finally {
    putCopyBack();
  }
}
/** A stand-in coding agent: a public client, with no secret, put in the copy's own database. Nothing is fetched for it. */
const AGENT = { id: "made-up-agent", back: "http://localhost:53123/callback" };
/** One MCP call, as an agent makes it: stateless Streamable HTTP, a bearer token, and the answer as JSON or as a stream's data line. */
async function mcp(base, token, method, params = {}, at = "/eve/v1/mcp") {
  const res = await fetch(`${base}${at}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const text = await res.text();
  const json = text.trimStart().startsWith("{") ? text : (text.split("\n").find((l) => l.startsWith("data:")) ?? "data:{}").slice(5);
  return { status: res.status, body: JSON.parse(json || "{}") };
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
  // The samples a copy came with. Its owner may have deleted any but the one this walks, which it cannot do without.
  if (!existsSync(join(root, "rules", RULE, "rule.json"))) throw new Error(`This walk converts, races and signs rules/${RULE}, and it is not here.`);
  for (const id of ["area", "has-proof", "priority", "type"].filter((id) => existsSync(join(root, "rules", id, "rule.json")))) for (const f of ["rule.json", "labels.json"]) seed[`rules/${id}/${f}`] = readFileSync(join(root, "rules", id, f), "utf8");
  // An owner whose rules are elsewhere keeps two projects, and no rules/brief.json says which a new rule is for, so each waits for a pick.
  const lists = JSON.parse(seed["rules/lists.json"]);
  const PROJECT = lists.projects[0];
  if (kind === "elsewhere") seed["rules/lists.json"] = `${JSON.stringify({ ...lists, projects: [...lists.projects, "second-project"] }, null, 2)}\n`;
  // On the one-button path the rules repo is the copy's own, so it holds the Brief's list too, which every yes writes from then on.
  // So does the Brief's own record of what it runs, rules/brief.json, and its order, as a copy has them.
  if (COPY_OWN(kind) === RULES_REPO) for (const path of [BRIEF_LIST, "rules/brief.json", "rules/order.json"]) seed[path] = readFileSync(join(root, path), "utf8");
  writeFileSync(join(dir, "seed.json"), JSON.stringify({ files: seed }));
  const options = JSON.parse(seed[`rules/${RULE}/rule.json`]).options.map((o) => o.id);
  const how = { dir, person: kind === "github" ? GITHUB_OWNER : null, rulesRepo: RULES_REPO, issuesRepo: ISSUES_REPO, copyOwn: COPY_OWN(kind), model: MODEL, options, levels: LEVELS };
  const repo = () => JSON.parse(readFileSync(join(dir, "repo.json"), "utf8")).files;
  const commits = () => lines(join(dir, "commits.jsonl"));
  const watch = join(dir, "out.txt");

  const postgres = await postgresHere();
  for (const statement of readFileSync(join(agentDir, "tables.sql"), "utf8").replace(/^--.*$/gm, "").split(";")) if (statement.trim() !== "") await postgres.db.query(statement);
  const frontPort = await freePort();
  const base = `http://localhost:${frontPort}`;
  let app = null;
  // How a yes goes into the repo, once the owner's settings say: a commit, unless it is pr.
  let via = null;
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
        ...(via ? { LINES_RULES_VIA: via } : {}), DATABASE_URL: postgres.url, BETTER_AUTH_URL: base, LINES_SETUP_CODE: CODE, RESEND_API_KEY: "re_madeUpKey123", LINES_EMAIL_FROM: "Lines <sign-in@lines.example>", AI_GATEWAY_API_KEY: "made-up",
        LINES_GOOGLE_CLIENT_ID: "made.apps.googleusercontent.com", LINES_GOOGLE_CLIENT_SECRET: "made-up-google-secret",
        // A copy that kept its rules elsewhere before the setup page stopped offering it, as its owner set it on Vercel: Phase K, item 21.
        ...(kind === "elsewhere" ? { LINES_RULES_REPO: RULES_REPO, LINES_RULES_BRANCH: "main" } : {}),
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
      if ((to?.origin === "https://github.com" && to.pathname === "/login/oauth/authorize") || (to?.origin === "https://accounts.google.com" && to.pathname === "/o/oauth2/v2/auth")) {
        got.headers.location = `${to.searchParams.get("redirect_uri")}?code=good&state=${encodeURIComponent(to.searchParams.get("state") ?? "")}`;
      }
      res.writeHead(got.statusCode ?? 502, got.headers);
      got.pipe(res);
    });
    out.on("error", () => res.writeHead(502).end());
    req.pipe(out);
  });
  await new Promise((up) => front.listen(frontPort, "127.0.0.1", up));

  const browser = await chromium.launch(CHROME);
  const left = [];
  /** The browser's requests a route answered here, which never left. */
  const turned = new WeakSet();
  /** What the app answered the browser in this step, oldest first: when, how long it took, and what. A look for new comments that went well is left out. */
  const answers = [];
  const askedAt = new WeakMap();
  let stepBegan = Date.now();
  const noted = (r, how) => {
    const path = r.url().replace(base, "");
    if (!r.url().startsWith(`${base}/eve/`) || (how === "200" && path.includes("/comments?landed="))) return;
    answers.push(`${Date.now() - stepBegan} ms in: ${how} ${r.method()} ${path.slice(0, 120)}, after ${Date.now() - (askedAt.get(r) ?? Date.now())} ms`);
  };
  /** A browser of its own. GitHub's pages say yes at once and send it straight back; nothing reaches GitHub. */
  const person = async () => {
    const context = await browser.newContext();
    // Whatever the browser fetched from beyond this machine, whether or not a route was asked first.
    context.on("requestfinished", (r) => {
      const host = URL.parse(r.url())?.hostname ?? "";
      if (/^https?:/.test(r.url()) && !["localhost", "127.0.0.1", "[::1]"].includes(host) && !turned.has(r)) left.push(`${r.method()} ${r.url().split("?")[0]}`);
    });
    await context.route(/^https:\/\/(github\.com|accounts\.google\.com|api\.slack\.com|slack\.com)\//, async (route) => {
      const r = route.request();
      const url = new URL(r.url());
      if (url.pathname === "/settings/apps/new" && r.method() === "POST") {
        const manifest = JSON.parse(new URLSearchParams(r.postData() ?? "").get("manifest") ?? "{}");
        turned.add(r);
        return route.fulfill({ status: 302, headers: { location: `${manifest.redirect_url}?code=good&state=${url.searchParams.get("state")}` } });
      }
      if (url.pathname === "/login/oauth/authorize" || url.pathname === "/o/oauth2/v2/auth") return turned.add(r), route.fulfill({ status: 302, headers: { location: `${url.searchParams.get("redirect_uri")}?code=good&state=${url.searchParams.get("state")}` } });
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on("pageerror", (e) => said.push(`page error: ${String(e).slice(0, 300)}`));
    page.on("console", (m) => void (m.type() === "error" ? said.push(`console: ${m.text().slice(0, 300)}`) : 0));
    page.on("request", (r) => void askedAt.set(r, Date.now()));
    page.on("requestfailed", (r) => noted(r, `no answer (${r.failure()?.errorText ?? "no reason given"})`));
    page.on("response", async (r) => {
      noted(r.request(), String(r.status()));
      if (r.status() < 400 || !r.url().startsWith(base)) return;
      const body = await r.text().catch(() => "");
      said.push(`${r.status()} ${r.request().method()} ${r.url().replace(base, "")} ${body.slice(0, 200)}`);
    });
    return page;
  };
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const codeFor = (email) => /\b(\d{6})\b/.exec([...lines(join(dir, "mail.jsonl"))].reverse().find((m) => m.to.some((t) => String(t).includes(email)))?.text ?? "")?.[1] ?? "";
  const row = (page, id) => page.locator(`[data-rule-row="${id}"]`);
  /** The rule this step turned off, and when its question and its yes came, for the words of a step that fails. */
  let turning = null;
  /**
   * Turn off, and the yes, as a person gives them. The page reads the rules again before it asks, and a yes within half a second of the
   * question is none. So the wait is from the question, and not from the press that asked for it.
   */
  const turnOff = async (page, id) => {
    const pressed = Date.now();
    turning = { page, id, says: "its question never came" };
    await row(page, id).getByRole("button", { name: "Turn off", exact: true }).click();
    await row(page, id).locator("[data-change-panel]").getByRole("button", { name: "Turn it off", exact: true }).waitFor();
    const asked = Date.now();
    turning.says = `its question came ${asked - pressed} ms after the press, and no yes was given`;
    await page.waitForTimeout(600);
    await button(page, "Turn it off").click();
    turning.says = `its question came ${asked - pressed} ms after the press, and the yes ${Date.now() - asked} ms after the question`;
  };
  /** Settings, Integrations or People, as a person goes: the name at the rail's foot, the gear, the row. */
  const inSettings = async (page, which) => {
    const at = page.locator(`[data-settings-row="${which}"]`);
    if (!(await at.isVisible())) {
      await page.locator("[data-rail-who]").click();
      await page.locator("[data-rail-menu]").getByRole("button", { name: "Settings", exact: true }).click();
    }
    await at.click();
    await page.locator(`[data-settings-page="${which}"]`).waitFor();
  };
  /** New rule, as a person starts one: its type, then where it runs, then the form. */
  const newRule = async (page, type, where) => {
    await button(page, "New rule").click();
    await page.locator(`[data-type-card="${type}"]`).click();
    await page.locator(`[data-where="${where}"]`).click();
  };
  /** Converts the rule in the form. Where Lines cannot know its project, the form must say so over a Convert that waits, and the pick frees it. */
  const convertFrom = async (page) => {
    const convert = button(page, "Convert");
    const project = page.locator("[data-rule-labels]").getByRole("combobox", { name: "Project", exact: true });
    if (kind === "elsewhere" && (await project.inputValue()) === "") {
      await page.getByText("Before it can be converted, pick its project, at the top of this form.").waitFor();
      if (await convert.isEnabled()) throw new Error("Convert did not wait for a project");
      await project.selectOption(PROJECT);
      picked++;
    }
    await convert.click();
  };
  let picked = 0;
  /** A race of a rule on the closed issues, with the made-up model, and the signing of its lines. Gives the lines signed, and the last commit. */
  const raceAndSign = async (page, id, most) => {
    await row(page, id).getByRole("button", { name: "Race", exact: true }).click();
    const panel = row(page, id).locator("[data-race-panel]");
    if (most) await panel.getByRole("combobox", { name: "At most", exact: true }).selectOption(String(most));
    await panel.getByRole("checkbox", { name: new RegExp(MODEL.replace("/", "\\/")) }).check();
    await panel.getByRole("button", { name: "See the cost" }).click();
    await panel.locator("[data-race-cost]").waitFor();
    // How much was read is said beside the cost, in the words the Brief's channel hands in: no type holds that it does.
    await panel.locator("[data-race-read]").getByText(/^Read (all|the newest) [\d,]+/).waitFor();
    // A race waits for any rule's change, and here no deploy comes between one signing and the next race: it opens by itself when its three
    // minutes are up, and that clock is moved on.
    if (await panel.locator("[data-race-waits]").count()) {
      waited += 1;
      await page.clock.fastForward("03:05");
    }
    await panel.getByRole("button", { name: "Race", exact: true }).click();
    const one = panel.locator(`[data-raced="${MODEL}"]`);
    await one.getByRole("button", { name: "Sign these lines" }).waitFor({ timeout: 60_000 });
    await one.getByRole("button", { name: "Sign these lines" }).click();
    await one.getByRole("textbox").fill(id);
    await one.getByRole("button", { name: "Sign", exact: true }).click();
    await page.getByRole("status").filter({ hasText: `${id}'s lines are signed` }).waitFor({ timeout: 30_000 });
    return { lines: JSON.parse(repo()[`rules/${id}/lines.json`] ?? "{}").lines ?? [], last: commits().at(-1) };
  };
  let waited = 0;
  /** Runs a step: what it checks is what it returns, and a step that throws fails with its words. */
  const said = [];
  let looking = null;
  const step = async (name, run) => {
    said.length = 0;
    answers.length = 0;
    stepBegan = Date.now();
    turning = null;
    try {
      const [ok, detail = ""] = await run();
      check(say(name), ok, turning ? `${detail}; ${turning.id}: ${turning.says}` : detail);
      return ok;
    } catch (e) {
      const words = String(e instanceof Error ? e.message : e).split("\n");
      check(say(name), false, `${words[0].slice(0, 200)} ${words.find((w) => /waiting for/.test(w))?.trim().slice(0, 200) ?? ""}`);
      // What the page showed, and what went wrong on it, so a failed step says why.
      const shown = looking ? await looking.locator("body").innerText().catch(() => "") : "";
      const log = existsSync(join(dir, "app-log.txt")) ? readFileSync(join(dir, "app-log.txt"), "utf8").split("\n").filter((l) => /error|refus/i.test(l) && !/startTyping|setStatus/.test(l)).slice(-4).map((l) => `app: ${l.slice(0, 300)}`) : [];
      // A rule that was being turned off: how long each press took, its row's words, the question that stands open on it, and what the app answered.
      const off = [];
      if (turning) {
        const words = (at) => at.evaluateAll((all) => all.map((one) => one.innerText.replace(/\s+/g, " ").trim()).join(" | ")).catch(() => "");
        const its = row(turning.page, turning.id);
        off.push(`${turning.id}: ${turning.says}.`, `Its row says: ${(await words(its)).slice(0, 600) || "nothing, it is not on the page"}`, `The question open on it: ${(await words(its.locator("[data-change-panel]"))) || "none"}`);
        off.push(...answers.slice(-12).map((a) => `The app, ${a}`));
      }
      for (const line of [...said.slice(-6), ...off, ...log, `It showed: ${shown.replace(/\s+/g, " ").slice(0, 400)}`]) console.log(`      ${line}`);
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
      const four = page.locator('[data-step="4"]');
      // No other repo is offered for the rules: this Lines' own, or, on a copy that keeps them elsewhere already, where they are.
      await button(page, kind === "elsewhere" ? "Pick again" : "List the App's repos").click();
      if (kind === "elsewhere") await four.getByText(`Rules kept in ${RULES_REPO} can be written, raced and signed, but this Lines runs only the rules in its own repo`).waitFor();
      else await four.locator("[data-rules-at]").getByText("It is this Lines' own repo, and the branch that goes live.").waitFor();
      if (await page.getByLabel("Where your rules are kept").count()) throw new Error("another repo was offered for the rules");
      await page.getByLabel("Whose issues the Brief reads").selectOption(ISSUES_REPO);
      await page.locator('[data-step="4"]').getByRole("button", { name: "Keep these" }).click();
      await page.locator('[data-step="4"][data-done]').waitFor();
      await button(page, "Pick again").waitFor();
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
      await page.getByRole("button", { name: /1 person waits for your yes/ }).waitFor();
      await inSettings(page, "people");
      const people = page.locator("[data-people]");
      await people.getByRole("button", { name: "Member: Made-up Member" }).click();
      await people.getByRole("status").filter({ hasText: "is a member" }).waitFor();
      // Back to the list: a page of Settings stays open, through a reload too, until the person leaves it.
      await button(page, "Back to Rules").click();
      const [them] = (await postgres.db.query(`select "role" from "lines_user" where "name" = 'Made-up Member'`)).rows;
      return [them?.role === "member", them?.role];
    });
    // 8. Their draft, sent, and accepted by the owner.
    await step("Their draft is sent to the owner, who accepts it by Convert, and the commit names the owner", async () => {
      await button(theirs, "Look again").click();
      await theirs.locator("[data-rules-bar]").waitFor();
      await newRule(theirs, "sort", "brief");
      await theirs.locator("[data-rule-labels]").getByRole("combobox", { name: "Does", exact: true }).selectOption("mark");
      await theirs.locator("[data-rule-id]").fill("stale");
      await theirs.locator("[data-rule-question]").fill("Pick whether this GitHub issue is stale.");
      for (const [k, [o, s]] of [["stale", "Nothing new in a year."], ["not-stale", "Something new."]].entries()) {
        await theirs.locator(`[data-rule-option="${k}"]`).getByLabel("Name", { exact: true }).fill(o);
        await theirs.locator(`[data-rule-option="${k}"]`).getByLabel("Sentence").fill(s);
      }
      await button(theirs, "Send to owner").click();
      await row(theirs, "stale").filter({ hasText: "Sent to the owner" }).waitFor();
      await page.reload();
      await row(page, "stale").filter({ hasText: "Sent by" }).waitFor();
      await row(page, "stale").getByRole("button", { name: "Keep writing" }).click();
      // It opens once the server has let the draft go. Until then the list shows, where other rows have a Convert of their own.
      await page.locator("[data-write]").waitFor();
      await button(page, "Convert").click();
      await row(page, "stale").filter({ hasText: "Accepted" }).waitFor();
      const accepted = JSON.parse(repo()["rules/stale/rule.json"] ?? "{}").acceptedBy;
      return [accepted === owner && (await postgres.db.query(`select * from "lines_drafts"`)).rows.length === 0, accepted];
    });
    // 8b. A Flag and a Rate, each from New rule, both only when asked.
    await step("The owner writes a Flag and a Rate from New rule, each only when asked, and Convert accepts them", async () => {
      await newRule(page, "flag", "asked");
      await page.locator("[data-rule-id]").fill(FLAG);
      await page.locator("[data-rule-question]").fill("Is this GitHub issue a question?");
      await page.locator("[data-rule-draft]").getByLabel("What yes means").fill("It asks how something works.");
      await page.locator("[data-rule-draft]").getByLabel("What no means").fill("It asks nothing.");
      await convertFrom(page);
      await row(page, FLAG).filter({ hasText: "Accepted" }).waitFor();
      await newRule(page, "rate", "asked");
      await page.locator("[data-rule-id]").fill(RATE);
      await page.locator("[data-rule-question]").fill("How hard is what this GitHub issue asks for?");
      for (const [k, level] of LEVELS.entries()) {
        await page.locator(`[data-rule-option="${k}"]`).getByRole("textbox").nth(0).fill(level);
        await page.locator(`[data-rule-option="${k}"]`).getByRole("textbox").nth(1).fill(`Made up: it is ${level}.`);
      }
      await convertFrom(page);
      await row(page, RATE).filter({ hasText: "Accepted" }).waitFor();
      const kept = [FLAG, RATE].map((id) => ({ ...JSON.parse(repo()[`rules/${id}/rule.json`]), runs: JSON.parse(repo()[`rules/${id}/labels.json`]).runs }));
      const sort = JSON.parse(repo()["rules/stale/rule.json"]);
      return [picked === (kind === "elsewhere" ? 2 : 0) && kept[0].form === "flag" && kept[1].form === "rate" && kept.every((r) => r.acceptedBy === owner && r.runs === "asked") && !("form" in sort), kept.map((r) => `${r.id}: ${r.form}, ${r.runs}`).join("; ")];
    });
    // 8c. The deploy that carries those accepts, as Vercel makes it. The page is not reloaded: it says Lines is updating, then that each is live.
    if (COPY_OWN(kind) === RULES_REPO) {
      await step("Each rule's lap waits at the deploy, and after the copy's next one, with no reload, says it is live", async () => {
        // Each was converted on this page, so its lap says it, and no other line does.
        const lap = (id) => row(page, id).locator("[data-convert-lap]");
        const before = await Promise.all([FLAG, RATE].map((id) => lap(id).getAttribute("data-lap-at")));
        stop();
        await start(buildCopy(`accepted-${kind}`, repo()));
        for (const id of [FLAG, RATE]) await lap(id).filter({ hasText: /^Live\. Lap \d+:\d\d/ }).waitFor({ timeout: 60_000 });
        return [before.every((b) => b === "runs"), `before: ${before.join(", ")}`];
      });
    }
    await page.clock.install();
    // 9. A race, and its lines signed by the hosted yes: a Sort's, then a Flag's two sides, then a Rate's.
    await step(`They race ${RULE} on the closed issues, with a made-up model on a stand-in Gateway, nothing spent, and sign its lines`, async () => {
      await page.reload();
      const { lines: signed, last } = await raceAndSign(page, RULE);
      return [signed[0]?.signedBy === owner && (last?.message ?? "").includes(`, by ${owner} at `), `${signed[0]?.signedBy}; ${last?.message.split("\n")[0]}`];
    });
    await step(`They race ${FLAG}, a Flag, and sign both its sides, each on its own 120 cases, with one typing of its name`, async () => {
      const { lines: signed } = await raceAndSign(page, FLAG, 300);
      return [signed.map((l) => l.answer).join() === "yes,no" && signed.every((l) => l.signedBy === owner && l.file !== null && l.evidence.cases === 120 && l.evidence.askedAs === "boolean"), signed.map((l) => `${l.answer}: ${l.call}, ${l.file}, ${l.evidence.cases} cases`).join("; ")];
    });
    await step(`They race ${RATE}, a Rate, and sign its lines`, async () => {
      const { lines: signed } = await raceAndSign(page, RATE, 300);
      return [signed.length === 1 && signed[0].signedBy === owner && signed[0].evidence.askedAs === "score", signed.map((l) => `${l.call}, ${l.file}, ${l.evidence.cases} cases, asked as a ${l.evidence.askedAs}`).join("; ")];
    });
    // On the copy's own path its accepts are live, so the first race waits for nothing, and each after it for the signing before.
    check(say(COPY_OWN(kind) === RULES_REPO ? "Each race with another rule's change on its way waited, then opened by itself once its three minutes were up" : "No race waited for an update, since a commit in another repo starts no deploy of this Lines"), waited === (COPY_OWN(kind) === RULES_REPO ? 2 : 0), `${waited} waited`);
    // G2 redone: the connect, one ask, and a Disconnect, with the sign-then-Off check read through the ask tool's list. Only where the
    // rules repo is the copy's own: elsewhere, the copy's deploy never reads it.
    let offed = false;
    // Rules kept in another repo: accepted and signed there, and read by nothing here, since this Lines runs the rules it was built with, its
    // own repo's. The orchestrator asked to see it on the built app, Dec 19.
    if (COPY_OWN(kind) !== RULES_REPO) {
      let key = "";
      await step(`${FLAG} is accepted and signed in a repo that is not the copy's own, so an ask by key hears that it is not on, and no model is called`, async () => {
        // The model calls alone: the list of models is read from the same stand-in.
        const calls = () => lines(join(dir, "gateway.jsonl")).filter((l) => String(l).includes("decision-model")).length;
        const before = calls();
        const says = await page.locator("[data-rules-elsewhere]").textContent();
        ({ key = "" } = await page.evaluate(async () => (await fetch("/eve/v1/lines/agents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ do: "make-key", name: "The walk" }) })).json()));
        const { status, body } = await mcp(base, key, "tools/call", { name: "ask", arguments: { rule: FLAG, title: "Made-up issue", body: "[[yes]]" } }, "/eve/v1/mcp-key");
        const told = JSON.parse(body.result?.content?.[0]?.text ?? "{}");
        const state = JSON.parse(repo()[`rules/${FLAG}/lines.json`] ?? repo()["rules/lines.json"] ?? "null");
        return [key !== "" && status === 200 && told.status === "not on" && calls() === before && (says ?? "").startsWith("Nothing runs these rules."), `${status}: ${JSON.stringify(told).slice(0, 200)}; signed there: ${state ? "yes" : "no file found"}; the page says: ${(says ?? "nothing").slice(0, 60)}`];
      });
      // Rules says it as a fact: "Where <own> has a rule of the same name, that one answers." So the copy's own repo is given this very rule, as
      // its owner signed it, and the copy is deployed from it. Then they turn it off in the other repo, on the page, and the ask is still answered:
      // by the one that is on, the copy's own. Nothing here is taken from what the copy came with, so it holds in any copy.
      await step(`${FLAG} is in both repos, signed in the copy's own and turned off in the other, and an ask is answered by the copy's own`, async () => {
        const { briefRulesSource, readRuleset } = await import(pathToFileURL(join(root, "packages", "rules", "src", "index.ts")).href);
        const own = repo();
        stop();
        await start(buildCopy(`own-${kind}`, { ...own, [BRIEF_LIST]: await briefRulesSource(own) }));
        await page.goto(`${base}/admin.html?layout=canvas`);
        await turnOff(page, FLAG);
        await row(page, FLAG).getByText(/\bOff\b/).first().waitFor({ timeout: 30_000 });
        offed = true;
        const there = (await readRuleset(repo())).rules.find((r) => r.id === FLAG);
        const { status, body } = await mcp(base, key, "tools/call", { name: "ask", arguments: { rule: FLAG, title: "Made-up issue", body: "[[yes]]" } }, "/eve/v1/mcp-key");
        const told = JSON.parse(body.result?.content?.[0]?.text ?? "{}");
        return [status === 200 && told.status === "answered" && told.answer === "yes" && there?.off === true, `${status}: ${JSON.stringify(told).slice(0, 220)}; in the other repo it is ${there?.off === true ? "off" : `not off: ${there?.state}`}`];
      });
    }
    if (COPY_OWN(kind) === RULES_REPO) {
      // The copy's next deploy, from its repo as the signature left it.
      stop();
      await start(buildCopy(`signed-${kind}`, repo()));
      let token = "";
      let refresh = "";
      await step("A coding agent connects: the owner is asked, presses Allow, and the agent's code becomes a token for this copy", async () => {
        await postgres.db.query(`insert into "lines_oauth_client" ("id", "clientId", "name", "redirectUris", "tokenEndpointAuthMethod", "grantTypes", "responseTypes", "requirePKCE", "disabled", "skipConsent", "createdAt", "updatedAt") values ('agent-row', $1, 'Made-up Agent', $2, 'none', $3, '["code"]', true, false, false, now(), now()) on conflict do nothing`, [AGENT.id, JSON.stringify([AGENT.back]), JSON.stringify(["authorization_code", "refresh_token"])]);
        // A client made by hand is linked to the resource it may ask for, as the plugin links one it found by its metadata address.
        await postgres.db.query(`insert into "lines_oauth_resource" ("id", "identifier", "name") values ('mcp-row', $1, 'Lines') on conflict do nothing`, [`${base}/eve/v1/mcp`]);
        await postgres.db.query(`insert into "lines_oauth_client_resource" ("id", "clientId", "resourceId") values ('agent-link', $1, $2) on conflict do nothing`, [AGENT.id, `${base}/eve/v1/mcp`]);
        const verifier = randomBytes(32).toString("base64url");
        const challenge = createHash("sha256").update(verifier).digest("base64url");
        let landed = "";
        await page.route((url) => url.port === "53123", async (r) => {
          landed = r.request().url();
          await r.fulfill({ body: "The made-up agent got its code." });
        });
        const query = new URLSearchParams({ response_type: "code", client_id: AGENT.id, redirect_uri: AGENT.back, code_challenge: challenge, code_challenge_method: "S256", scope: "lines.ask offline_access", state: "walk", resource: `${base}/eve/v1/mcp`, prompt: "consent" });
        // As Claude Code asks, with prompt=consent; and with the two headers that made authorize answer JSON in production on Dec 18,
        // sec-fetch-mode cors and accept application/json, added on the way to every authorize request. The Allow page must still come.
        const oddly = /\/eve\/v1\/lines\/auth\/oauth2\/authorize/;
        await page.route(oddly, (r) => r.continue({ headers: { ...r.request().headers(), "sec-fetch-mode": "cors", accept: "application/json" } }));
        await page.goto(`${base}/eve/v1/lines/auth/oauth2/authorize?${query}`);
        await page.locator("[data-allow]").getByRole("button", { name: "Allow", exact: true }).click({ timeout: 30_000 });
        await page.unroute(oddly);
        for (const end = Date.now() + 15_000; !landed && Date.now() < end; ) await wait(100);
        const code = new URL(landed || "http://x/").searchParams.get("code") ?? "";
        const got = await (await fetch(`${base}/eve/v1/lines/auth/oauth2/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: AGENT.back, client_id: AGENT.id, code_verifier: verifier, resource: `${base}/eve/v1/mcp` }) })).json();
        token = got.access_token ?? "";
        refresh = got.refresh_token ?? "";
        return [token.length > 20 && refresh.length > 20, landed ? `token ${token ? "given" : `refused: ${JSON.stringify(got).slice(0, 160)}`}` : "no code came back"];
      });
      await step(`tools/list over MCP is apply, ask and decide_issue, and the ask tool lists ${RULE}, signed on the web`, async () => {
        const { status, body } = await mcp(base, token, "tools/list");
        const tools = body.result?.tools ?? [];
        const names = tools.map((t) => t.name).sort();
        const ask = tools.find((t) => t.name === "ask")?.description ?? "";
        return [status === 200 && JSON.stringify(names) === JSON.stringify(["apply", "ask", "decide_issue"]) && ask.includes(RULE), `${status}: ${names.join(", ")}; ask ${ask.includes(RULE) ? "lists" : "does not list"} ${RULE}`];
      });
      await step(`One ask of ${RULE}, on the stand-in Gateway: answered, with its cost, and nothing spent`, async () => {
        const before = lines(join(dir, "gateway.jsonl")).length;
        const { status, body } = await mcp(base, token, "tools/call", { name: "ask", arguments: { rule: RULE, title: `Made-up issue, a [${options[0]}]`, body: "" } });
        const said = JSON.stringify(body.result ?? body.error ?? {});
        const asked = lines(join(dir, "gateway.jsonl")).slice(before).some((l) => String(l).includes("decision-model"));
        return [status === 200 && !body.result?.isError && asked && /cost/i.test(said), `${status}: ${said.slice(0, 200)}`];
      });
      await step(`One ask of ${FLAG} says yes, and one of ${RATE} says its level, each with its cost`, async () => {
        const ask = async (rule, body) => JSON.parse((await mcp(base, token, "tools/call", { name: "ask", arguments: { rule, title: "Made-up issue", body } })).body.result?.content?.[0]?.text ?? "{}");
        const [flag, rate] = [await ask(FLAG, "Asked yes or no: [[yes]]."), await ask(RATE, "Its level: [[hard]].")];
        return [flag.status === "answered" && flag.answer === "yes" && rate.status === "answered" && rate.level === "hard" && rate.place === 3 && [flag, rate].every((t) => t.costUsd === 0), `${JSON.stringify(flag)} | ${JSON.stringify(rate)}`];
      });
      // Nate's Pick 2 of Dec 20, pressed on the built app: the runs lane's walk writes its Allow as a row, and here a person presses it.
      await step("An application that only reads: the owner presses Allow, it reads the rules, the Brief and the asks, eve's own channel refuses it the ask tool, and Disconnect ends it", async () => {
        // Lines' own app in the terminal: nothing is put in for it, and each Lines knows it.
        const READER = { id: "lines-terminal", back: AGENT.back };
        const at = `${base}/eve/v1/lines/read`;
        const verifier = randomBytes(32).toString("base64url");
        let landed = "";
        await page.route((url) => url.port === "53123", async (r) => {
          landed = r.request().url();
          await r.fulfill({ body: "The made-up reader got its code." });
        });
        const query = new URLSearchParams({ response_type: "code", client_id: READER.id, redirect_uri: READER.back, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", scope: "lines.read offline_access", state: "walk", resource: at });
        await page.goto(`${base}/eve/v1/lines/auth/oauth2/authorize?${query}`);
        await page.getByRole("heading", { name: "Allow an application to read" }).waitFor({ timeout: 30_000 });
        await page.locator("[data-allow]").getByRole("button", { name: "Allow", exact: true }).click();
        for (const end = Date.now() + 15_000; !landed && Date.now() < end; ) await wait(100);
        const trade = async (form) => (await fetch(`${base}/eve/v1/lines/auth/oauth2/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: READER.id, ...form }) })).json();
        const got = await trade({ grant_type: "authorization_code", code: new URL(landed || "http://x/").searchParams.get("code") ?? "", redirect_uri: READER.back, code_verifier: verifier, resource: at });
        const read = async (path) => {
          const r = await fetch(`${at}${path}`, { headers: { authorization: `Bearer ${got.access_token}` } });
          return { status: r.status, body: await r.json().catch(() => ({})) };
        };
        const shapes = await import(pathToFileURL(join(root, "packages", "shapes", "src", "index.ts")).href);
        const fits = (schema, body) => schema.safeParse(body).success;
        await wait(2_500); // The newest asks are held back 2 seconds.
        const [rules, brief, asks] = [await read("/rules"), await read("/brief"), await read("/asks?from=2026-01-01T00:00:00Z")];
        const reads = rules.status === 200 && fits(shapes.ReadRulesSchema, rules.body) && rules.body.rules.some((r) => r.rule.id === RULE && r.lines.length) && brief.status === 200 && fits(shapes.ReadBriefSchema, brief.body) && asks.status === 200 && fits(shapes.ReadAsksSchema, asks.body) && asks.body.asks.some((a) => a.rule === RULE);
        const tool = (await mcp(base, got.access_token, "tools/list")).status;
        const keyed = (await mcp(base, got.access_token, "tools/list", {}, "/eve/v1/mcp-key")).status;
        const other = (await fetch(`${at}/rules`, { headers: { authorization: `Bearer ${token}` } })).status;
        await page.goto(`${base}/admin.html?layout=canvas`);
        await inSettings(page, "integrations");
        await page.locator('[data-application="lines-terminal"]').getByText("only reads", { exact: true }).waitFor({ timeout: 15_000 });
        await page.locator("[data-applications]").getByRole("button", { name: "Disconnect Lines in the terminal" }).click();
        await page.locator("[data-applications]").getByRole("button", { name: "Disconnect it: Lines in the terminal" }).click();
        await page.locator('[data-application="lines-terminal"]').waitFor({ state: "detached", timeout: 15_000 });
        const after = await read("/rules");
        const again = await trade({ grant_type: "refresh_token", refresh_token: got.refresh_token ?? "", resource: at });
        return [reads && tool === 401 && keyed === 401 && other === 401 && after.status === 401 && after.body.refused === "ended" && !again.access_token, `rules ${rules.status}, brief ${brief.status}, asks ${asks.status}${reads ? "" : `, ${JSON.stringify([got.error, rules.body, brief.body, asks.body]).slice(0, 260)}`}; the ask tool ${tool} and ${keyed}; the agent's token here ${other}; after Disconnect ${after.status} ${after.body.refused ?? ""}, its refresh ${again.error ?? "a new token"}`];
      });
      await step(`Off on the web is a commit with the Brief's list, and after the copy's next deploy the ask tool lists ${RULE} no more`, async () => {
        await page.goto(`${base}/admin.html?layout=canvas`);
        await turnOff(page, RULE);
        await row(page, RULE).getByText(/\bOff\b/).first().waitFor({ timeout: 30_000 });
        offed = true;
        const off = commits().at(-1);
        stop();
        await start(buildCopy(`off-${kind}`, repo()));
        const { status, body } = await mcp(base, token, "tools/list");
        const ask = (body.result?.tools ?? []).find((t) => t.name === "ask")?.description ?? "";
        return [(off?.paths ?? []).includes(BRIEF_LIST) && status === 200 && !ask.includes(RULE), `${status}; the Off changed ${(off?.paths ?? []).join(", ")}; ask ${ask.includes(RULE) ? "still lists" : "no longer lists"} ${RULE}`];
      });
      await step("Disconnect, in Integrations, ends the agent: its next call is refused, and so is its refresh", async () => {
        await page.goto(`${base}/admin.html?layout=canvas`);
        await inSettings(page, "integrations");
        const panel = page.locator("[data-applications]");
        await panel.getByRole("button", { name: /^Disconnect / }).click();
        await panel.getByRole("button", { name: "Disconnect it" }).click();
        await panel.getByText("Nothing is connected.").waitFor({ timeout: 15_000 });
        const { status } = await mcp(base, token, "tools/list");
        const again = await (await fetch(`${base}/eve/v1/lines/auth/oauth2/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: AGENT.id, resource: `${base}/eve/v1/mcp` }) })).json();
        return [status === 401 && !again.access_token, `the next call: ${status}; the refresh: ${again.access_token ? "a new token" : String(again.error ?? "refused")}`];
      });
    }
    // 9b. The pull request way, once: the owner sets LINES_RULES_VIA to pr, and the copy is deployed with it.
    let pulled = false;
    if (kind === "github") {
      const PULLED = "is-a-question";
      const open = (id) => row(page, id).locator("[data-pull-open]");
      const at = (id) => row(page, id).locator("[data-rule-live]");
      /** Merged on GitHub's page, in another tab, and this one looked at again. */
      const merge = async () => {
        writeFileSync(join(dir, "merge.txt"), "1");
        await page.evaluate(() => dispatchEvent(new Event("focus")));
      };
      const deploy = async (label) => {
        stop();
        await start(buildCopy(`${label}-${kind}`, repo()));
      };
      await step("By pull request: Convert opens one, its row says so with the link, after a reload too, and main holds no yes of it yet", async () => {
        via = "pr";
        await deploy("pull-requests");
        await page.goto(`${base}/admin.html?layout=canvas`);
        await page.locator("[data-rules-bar]").getByText("by pull request").waitFor();
        await newRule(page, "flag", "asked");
        await page.locator("[data-rule-id]").fill(PULLED);
        await page.locator("[data-rule-question]").fill("Is this GitHub issue a question, asked again?");
        await page.locator("[data-rule-draft]").getByLabel("What yes means").fill("It asks how something works.");
        await page.locator("[data-rule-draft]").getByLabel("What no means").fill("It asks nothing.");
        await button(page, "Convert").click();
        await row(page, PULLED).locator('[data-lap-at="held"]').waitFor();
        await page.reload();
        await open(PULLED).waitFor();
        const link = await open(PULLED).getByRole("link").getAttribute("href");
        return [link === `https://github.com/${RULES_REPO}/pull/1` && !repo()[`rules/${PULLED}/rule.json`], `${link}`];
      });
      await step("A second press, for another rule, is held, and names the pull request to merge first", async () => {
        await turnOff(page, RATE);
        // Read whole, from the panel that asked: each sentence of it is an element of its own. Close comes with the answer.
        const panel = row(page, RATE).locator("[data-change-panel]");
        await button(panel, "Close").waitFor();
        const why = await panel.locator("p").textContent();
        const links = await panel.getByRole("link").evaluateAll((all) => all.map((a) => a.getAttribute("href")));
        const named = links.length === 1 && links[0] === `https://github.com/${RULES_REPO}/pull/1`;
        return [why.startsWith(`${PULLED}'s pull request is still open`) && why.includes("/pull/1") && named, `${why} Its links: ${links.join(", ") || "none"}`];
      });
      await step("Merged, it is accepted, once, and a race waits for the deploy the merge began; then it is live", async () => {
        await merge();
        await row(page, PULLED).filter({ hasText: "Accepted" }).waitFor();
        const [rows, waits] = [await row(page, PULLED).count(), await open(PULLED).count()];
        await at(PULLED).filter({ hasText: "Lines is updating" }).waitFor();
        await deploy("pulled-accept");
        await row(page, PULLED).locator('[data-rule-live="live"]').waitFor({ timeout: 60_000 });
        return [rows === 1 && waits === 0, `${rows} row, ${waits} open`];
      });
      await step("It is raced and signed, and its signature waits in a pull request; merged and deployed, an agent can ask it", async () => {
        await row(page, PULLED).getByRole("button", { name: "Race", exact: true }).click();
        const panel = row(page, PULLED).locator("[data-race-panel]");
        await panel.getByRole("combobox", { name: "At most", exact: true }).selectOption("300");
        await panel.getByRole("checkbox", { name: new RegExp(MODEL.replace("/", "\\/")) }).check();
        await panel.getByRole("button", { name: "See the cost" }).click();
        await panel.getByRole("button", { name: "Race", exact: true }).click();
        const one = panel.locator(`[data-raced="${MODEL}"]`);
        await one.getByRole("button", { name: "Sign these lines" }).click({ timeout: 60_000 });
        await one.getByRole("textbox").fill(PULLED);
        await one.getByRole("button", { name: "Sign", exact: true }).click();
        const words = await open(PULLED).textContent();
        const before = Boolean(repo()[`rules/${PULLED}/lines.json`]);
        await merge();
        // The tag itself: "Its signed lines wait" says signed too.
        await row(page, PULLED).getByText("Signed", { exact: true }).waitFor();
        await deploy("pulled-signature");
        await at(PULLED).filter({ hasText: `${PULLED} is live. Your coding agent can ask it now.` }).waitFor({ timeout: 60_000 });
        const signed = JSON.parse(repo()[`rules/${PULLED}/lines.json`]).lines;
        pulled = true;
        return [words.startsWith("Its signed lines wait in a pull request") && !before && signed.map((l) => l.answer).join() === "yes,no" && signed.every((l) => l.signedBy === owner), words];
      });
    }
    // 9c. One account, more ways in: Nate's order of Dec 19, Phase K, item 18. Each pair on the built app: add it, sign out, sign in the new
    // way, and it is the same account, role, signer and pins. Then remove it, and the next sign-in that way finds no account.
    /** Who a browser is, as the app says it and as the database holds it. */
    const whole = async (p) => {
      const me = await p.evaluate(async () => (await fetch("/eve/v1/lines/who")).json());
      const kept = await p.evaluate(async () => (await (await fetch("/eve/v1/lines/kept")).json()).kept?.pins ?? null);
      return JSON.stringify({ signer: me.handle, role: me.role, name: me.name, pins: kept });
    };
    const MINE = "mine@home.example";
    const NAMES = { github: "GitHub", google: "Google", email: "Email" };
    const inside = (p) => p.locator("[data-ruleset]").waitFor({ timeout: 30_000 });
    /** A new browser that signs in by a way, with no Create. */
    const signsIn = async (way) => {
      const p = await person();
      await p.goto(`${base}/admin.html`);
      if (way !== "email") await button(p, `Sign in with ${NAMES[way]}`).click();
      else {
        await p.getByLabel("Email").fill(MINE);
        await button(p, "Email me a code").click();
        await p.getByLabel("The code").waitFor();
        await mailed(MINE);
        await p.getByLabel("The code").fill(codeFor(MINE));
        await button(p, "Sign in").click();
      }
      return p;
    };
    let mails = 0;
    /** The next email to this address: it is written after the app has answered. */
    const mailed = async (to) => {
      const count = () => lines(join(dir, "mail.jsonl")).filter((m) => m.to.includes(to)).length;
      for (const end = Date.now() + 15_000; count() <= mails; await wait(100)) if (Date.now() > end) throw new Error(`no email to ${to}`);
      mails = count();
    };
    const pair = async (p, first, way) => {
      await step(`Came by ${first}, and adds ${NAMES[way]}: signed out and in again by it, it is the same account, role, signer and pins`, async () => {
        await p.goto(`${base}/admin.html?layout=canvas`);
        await inside(p);
        const before = await whole(p);
        await inSettings(p, "integrations");
        const at = p.locator(`[data-way="${way}"]`);
        await at.getByRole("button", { name: way === "email" ? "Add an email address" : `Add ${NAMES[way]}`, exact: true }).click();
        if (way === "email") {
          await at.getByLabel("Your email address").fill(MINE);
          await at.getByRole("button", { name: "Email me a code", exact: true }).click();
          await at.getByLabel("The code").waitFor();
          await mailed(MINE);
          await at.getByLabel("The code").fill(codeFor(MINE));
          await at.getByRole("button", { name: "Add it", exact: true }).click();
        }
        await p.getByRole("status").filter({ hasText: "is added. From now on it opens this account." }).waitFor();
        const after = await whole(p);
        const q = await signsIn(way);
        await inside(q);
        const there = await whole(q);
        const users = (await postgres.db.query(`select count(*)::int as n from "lines_user"`)).rows[0].n;
        await q.context().close();
        return [before === after && before === there && JSON.parse(before).pins !== null && users === people, `${there}; ${users} accounts${before === there ? "" : `; before: ${before}`}`];
      });
      await step(`And removed, ${NAMES[way]} finds no account, and what was signed in by it is signed out`, async () => {
        // One address has 3 codes in 10 minutes, whichever page asked, and this walk asks for more.
        await waits();
        const q = await signsIn(way);
        await inside(q);
        const at = p.locator(`[data-way="${way}"]`);
        await at.getByRole("button", { name: `Remove ${NAMES[way]}`, exact: true }).click();
        await at.getByText("Your keys and applications stay.").waitFor();
        await at.getByRole("button", { name: "Remove it", exact: true }).click();
        await p.getByRole("status").filter({ hasText: "is removed. Everywhere else you were signed in is signed out." }).waitFor();
        const out = await q.evaluate(async () => (await (await fetch("/eve/v1/lines/who")).json()).handle);
        const r = await signsIn(way);
        if (way === "email") await r.getByRole("alert").filter({ hasText: "You have no account here yet." }).waitFor();
        else await r.getByRole("heading", { name: "Ask the owner" }).waitFor();
        const stays = JSON.parse(await whole(p)).role;
        for (const x of [q, r]) await x.context().close();
        return [out === null && stays !== null, `the other browser: ${out ?? "signed out"}; this one: ${stays}`];
      });
    };
    let people = (await postgres.db.query(`select count(*)::int as n from "lines_user"`)).rows[0].n;
    const pin = (id) => postgres.db.query(`insert into "lines_kept" ("userId", "what", "value") values ($1, 'pins', $2) on conflict ("userId", "what") do update set "value" = excluded."value"`, [id, JSON.stringify([{ app: "lines", type: "rule", id: RULE, label: RULE }])]);
    /** A sign-in's counts, as if their minutes had passed: this walk signs in more often than a person does. */
    const waits = async () => {
      await postgres.db.query(`update "lines_codes" set "at" = "at" - interval '11 minutes'`);
      await postgres.db.query(`delete from "lines_rate_limit"`);
    };
    if (kind !== "elsewhere") {
      writeFileSync(join(dir, "at-google.json"), JSON.stringify({ sub: "g-owner", email: "owner@at-google.example", name: "Another Name At Google" }));
      if (byEmail) writeFileSync(join(dir, "at-github.json"), JSON.stringify({ login: "owner-gh", id: 5150 }));
      await pin((await postgres.db.query(`select "id" from "lines_user" order by "createdAt" limit 1`)).rows[0].id);
      for (const way of byEmail ? ["google", "github"] : ["google", "email"]) {
        await waits();
        await pair(page, byEmail ? "a code" : "GitHub", way);
      }
    }
    if (kind === "github") {
      await waits();
      writeFileSync(join(dir, "at-google.json"), JSON.stringify({ sub: "g-gale", email: "gale@at-google.example", name: "Gale G" }));
      writeFileSync(join(dir, "at-github.json"), JSON.stringify({ login: "gale-gh", id: 6160 }));
      const gale = await person();
      await step("Another person creates an account with Google, and the owner lets them in", async () => {
        await gale.goto(`${base}/admin.html?create`);
        await button(gale, "Create with Google").click();
        await gale.getByRole("heading", { name: "Your account is made" }).waitFor();
        const [g] = (await postgres.db.query(`select "id" from "lines_user" where "email" = 'gale@at-google.example'`)).rows;
        await page.goto(`${base}/admin.html?layout=canvas`);
        await inside(page);
        await inSettings(page, "people");
        await button(page, "Member: Gale G").click();
        await page.locator(`[data-person="${g.id}"] [data-their-ways]`).waitFor();
        const said = await page.locator(`[data-person="${g.id}"] [data-their-ways]`).textContent();
        await pin(g.id);
        people += 1;
        return [/^Google, \w+ \d+\.$/.test(said ?? ""), said ?? ""];
      });
      await pair(gale, "Google", "github");
      await gale.context().close();
    }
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
      if ([RULE, FLAG, RATE].some((id) => states[id] !== "signed") || states["stale"] !== "accepted") wrong.push(`states ${JSON.stringify(states)}`);
      return [wrong.length === 0 && yeses.length === (offed ? 9 : 8) + (pulled ? 3 : 0), wrong.join("; ") || `${yeses.length} yeses`];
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
