// A whole Lines left standing on this machine, for the terminal app to meet: the built app and its pages at one localhost address, a
// Postgres in memory that is gone when it stops, and made-up people. No env file is read and no key is in it. Nothing the app calls
// beyond this machine is answered: the Brief's own watcher stops it. No model is asked. The rules are the ones this checkout holds.
//
//   node apps/workbench/scripts/stage.mjs [--build] [--as member] [--pictures <folder>]
//
// It prints one line of JSON: { address, control, key }. Each command is a POST to <control>/<command>, with the header x-stage: <key>
// and a JSON body, and answers JSON. The stage has a browser of its own, with no window, signed in as the made-up owner,
// or, with --as member, as a made-up member of someone else's Lines. Nobody else's opens.
//   allow       { url, press: "allow" | "dont" }   opens the Allow page the app asked for, pictures it, and presses
//   ask         { application?, rule?, outcome?, model?, costUsd?, another? }   one made-up ask lands, the owner's own or another person's
//   disconnect  {}   presses Disconnect for Lines in the terminal, in Settings, Integrations, with pictures before and after
//   deploy      { built? }   the same Lines starts again as another build, and takes over once it is up, as on Vercel
//   wait        { on: true | false }   the person is set back to waiting for the owner's yes, or let in again: --as member alone
//   stop        {}
import { execSync, spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, statSync } from "node:fs";
import { createServer, request as ask } from "node:http";
import { join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

import { agentDir, freePort, seedCatalog, wait, watcher, work } from "../../../agents/brief/scripts/harness.mjs";
import { postgresHere } from "../../../agents/brief/scripts/postgres-here.mjs";
import { CHROME } from "../test/chrome.ts";
import { dropAtEnd } from "../test/temp-folder.ts";

const bench = fileURLToPath(new URL("..", import.meta.url));
const flag = (name) => process.argv.includes(name);
const after = (name) => (flag(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const pictures = after("--pictures") ?? join(work, "pictures");
mkdirSync(pictures, { recursive: true });
// With the pictures put elsewhere, nothing in its folder is looked at once it has stopped. Else they are in it, and it stays.
if (after("--pictures")) dropAtEnd(work);
const plain = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(path|systemroot|temp|tmp|tmpdir|home|userprofile|comspec|pathext|appdata|localappdata|programdata|lang)$/i.test(name)));
const OWNER = { id: "stage-owner", login: "made-up-owner", name: "Made-up Owner", githubId: "4242" };
const OTHER = { id: "stage-member", login: "made-up-member", name: "Dana Made-up", githubId: "4243" };
/** Who sits here, and who owns this Lines. An owner never waits, so waiting is tried as a member. */
const [me, boss] = after("--as") === "member" ? [OTHER, OWNER] : [OWNER, OWNER];
const SECRET = randomBytes(32).toString("hex");
const TERMINAL = "Lines in the terminal";

if (flag("--build")) {
  seedCatalog(agentDir);
  execSync("pnpm exec eve build", { cwd: agentDir, env: { ...plain, LINES_ZONE: "" }, stdio: ["ignore", "ignore", "inherit"], timeout: 600_000 });
  execSync("pnpm run build", { cwd: bench, env: plain, stdio: ["ignore", "ignore", "inherit"], timeout: 600_000 });
}
const [server, pages] = [join(agentDir, ".output"), join(bench, "dist")];
for (const [path, how] of [[join(server, "server", "index.mjs"), "the app"], [join(pages, "admin.html"), "the pages"]]) if (!existsSync(path)) throw new Error(`${how} is not built. Run this with --build.`);
const here = join(work, "stage");
cpSync(server, here, { recursive: true });
cpSync(pages, join(here, "pages"), { recursive: true });

const postgres = await postgresHere();
const q = (sql, values) => postgres.db.query(sql, values);
for (const statement of readFileSync(join(agentDir, "tables.sql"), "utf8").replace(/^--.*$/gm, "").split(";")) if (statement.trim() !== "") await q(statement);
for (const p of [OWNER, OTHER]) await q(`insert into "lines_user" ("id", "name", "email", "emailVerified", "login", "githubId", "role") values ($1, $2, $3, true, $4, $5, 'member')`, [p.id, p.name, `${p.githubId}@users.noreply.github.com`, p.login, p.githubId]);
await q(`insert into "lines_session" ("id", "expiresAt", "token", "updatedAt", "userId") values ('stage', now() + interval '12 hours', 'stage-session', now(), $1)`, [me.id]);
// Asks from before today are counted, so none of today's reads as the first there ever was.
await q(`update "lines_asks_since" set "at" = now() - interval '7 days'`);
// One last Brief, this morning: two filed by Lines, two asked, and its tickets, as the Brief keeps them. Made up, and marked so.
const CARDS = [["type", "made-up/shop#41", "bug", true], ["type", "made-up/shop#42", "enhancement", true], ["priority", "made-up/shop#41", "p1", false], ["priority", "made-up/shop#42", "p2", false]];
const morning = new Date(Date.now() - 40 * 60_000).toISOString();
for (const [n, [rule, subject, pick, filed]] of CARDS.entries()) {
  const id = `tkt_${String(n + 1).padStart(24, "0")}`;
  const ticket = { id, decisionId: `dec_${String(n + 1).padStart(24, "0")}`, rule, subject, pick, rank: 0, probability: filed ? 0.97 : 0.7, confidence: null, band: filed ? "sure" : "likely", floor: false, undo: true, outsideEffect: false, modelId: "made-up/model-1", createdAt: morning, state: filed ? "applied" : "open", ...(filed ? { appliedBy: "lines:brief", appliedAt: morning } : {}), madeUp: true };
  await q(`insert into lines_tickets (id, body) values ($1, $2)`, [id, JSON.stringify(ticket)]);
}
await q(`insert into lines_briefs (body) values ($1)`, [JSON.stringify({ at: morning, repo: "made-up/shop", waiting: 0, cards: CARDS.map(([rule, subject], n) => ({ rule, subject, decisionId: `dec_${String(n + 1).padStart(24, "0")}` })) })]);

const [frontPort, controlPort] = [await freePort(), await freePort()];
const address = `http://localhost:${frontPort}`;
const log = openSync(join(work, "stage-app.txt"), "a");
/** The app that answers now, and its port. A deploy starts the next one beside it, and it takes over when it is up. */
let app = null;
let appPort = 0;
const kill = (one) => {
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${one.pid} /T /F`, { stdio: "ignore" });
    else one.kill("SIGKILL");
  } catch {}
};
async function start(built) {
  const port = await freePort();
  const next = spawn(process.execPath, [join(here, "server", "index.mjs")], {
    cwd: here,
    stdio: ["ignore", log, log],
    env: {
      ...plain, NODE_ENV: "production", VERCEL_ENV: "production", PORT: String(port), HOST: "127.0.0.1", NODE_OPTIONS: watcher, WATCH_FILE: join(work, "stage-out.txt"),
      DATABASE_URL: postgres.url, BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: SECRET, LINES_OWNER_ACCOUNT: boss.login, LINES_GITHUB_CLIENT_ID: "made-up", LINES_GITHUB_CLIENT_SECRET: "made-up",
      LINES_DECISION_MODEL: "off", VERCEL_GIT_COMMIT_SHA: built,
    },
  });
  for (const end = Date.now() + 60_000; (await fetch(`http://127.0.0.1:${port}/eve/v1/health`).catch(() => null)) === null; await wait(250)) {
    if (Date.now() <= end && next.exitCode === null) continue;
    kill(next);
    throw new Error(`the built app did not start: ${readFileSync(join(work, "stage-app.txt"), "utf8").slice(-600)}`);
  }
  next.on("exit", () => (next === app ? void stop(1) : undefined));
  const last = app;
  [app, appPort] = [next, port];
  // What the last one is still answering has a moment to end.
  if (last) setTimeout(() => kill(last), 2_000);
}

// In front, as Vercel: the pages first, then the app's own routes.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain" };
const front = createServer((req, res) => {
  const url = new URL(req.url ?? "/", address);
  const name = url.pathname === "/" ? "index.html" : /^\/admin\/?$/.test(url.pathname) ? "admin.html" : decodeURIComponent(url.pathname).replace(/^[\\/]+/, "");
  const file = normalize(join(here, "pages", name));
  if (!url.pathname.startsWith("/eve/") && file.startsWith(join(here, "pages")) && existsSync(file) && statSync(file).isFile()) return void res.writeHead(200, { "content-type": TYPES[file.slice(file.lastIndexOf("."))] ?? "application/octet-stream" }).end(readFileSync(file));
  const out = ask({ host: "127.0.0.1", port: appPort, method: req.method, path: req.url, headers: req.headers }, (got) => {
    res.writeHead(got.statusCode ?? 502, got.headers);
    got.pipe(res);
  });
  out.on("error", () => res.writeHead(502).end());
  req.pipe(out);
});
await new Promise((up) => front.listen(frontPort, "127.0.0.1", up));

let browser = null;
let closing = false;
const stop = async (code = 0) => {
  if (closing) return;
  closing = true;
  await browser?.close().catch(() => {});
  if (app) kill(app);
  await postgres.close().catch(() => {});
  process.exit(code);
};
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => void stop());
await start("made-up-build-1");

browser = await chromium.launch(CHROME);
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
const signed = `stage-session.${createHmac("sha256", SECRET).update("stage-session").digest("base64")}`;
await context.addCookies([{ name: "lines.session_token", value: encodeURIComponent(signed), url: address }]);
let shots = 0;
const picture = async (page, name) => {
  const path = join(pictures, `${String(++shots).padStart(2, "0")}-${name}.png`);
  await page.screenshot({ path });
  return path;
};

const AUTHORIZE = "/eve/v1/lines/auth/oauth2/authorize";
const COMMANDS = {
  async allow({ url, press = "allow" }) {
    const to = new URL(url);
    if (to.origin !== address || to.pathname !== AUTHORIZE) return { ok: false, why: "That is not this Lines' own address to allow at." };
    const back = new URL(to.searchParams.get("redirect_uri") ?? "http://x/");
    const page = await context.newPage();
    try {
      await page.goto(to.href);
      const allow = page.locator("[data-allow]");
      const shown = await Promise.race([allow.getByRole("button", { name: "Allow", exact: true }).waitFor({ timeout: 20_000 }).then(() => "asks"), page.waitForURL((u) => u.origin === back.origin, { timeout: 20_000 }).then(() => "allowed before")]).catch(() => "neither");
      // Every new connect shows the page, though an Allow stands. One that is sent straight back is a fault.
      if (shown === "allowed before") return { ok: false, why: "It was sent straight back, with no Allow page shown.", landed: page.url().split("?")[0] };
      if (shown === "neither") return { ok: false, why: (await page.locator("body").innerText()).slice(0, 400), picture: await picture(page, "not-the-allow-page") };
      const words = await allow.innerText();
      const shot = await picture(page, "allow-page");
      await allow.getByRole("button", { name: press === "dont" ? "Don't allow" : "Allow", exact: true }).click();
      await page.waitForURL((u) => u.origin === back.origin, { timeout: 20_000 });
      await page.waitForLoadState("load").catch(() => {});
      return { ok: true, asked: true, words, picture: shot, landed: page.url().split("?")[0], after: await picture(page, press === "dont" ? "not-allowed" : "allowed") };
    } finally {
      await page.close().catch(() => {});
    }
  },
  async ask({ application = "A made-up script", rule = "type", outcome = "sure", model = "made-up/model-1", costUsd = 0.00004, another = false }) {
    const id = crypto.randomUUID();
    const key = another ? "stage-key-2" : "stage-key-1";
    await q(`insert into "lines_asks" ("id", "way", "connection", "userId", "name", "rule", "model", "outcome", "costUsd") values ($1, 'key', $2, $3, $4, $5, $6, $7, $8)`, [id, key, another ? (me === OWNER ? OTHER : OWNER).id : me.id, application, outcome === "not on" ? null : rule, outcome === "not on" ? null : model, outcome, costUsd]);
    return { ok: true, id, note: "It can be read 2 seconds from now." };
  },
  async deploy({ built = `made-up-build-${randomBytes(3).toString("hex")}` }) {
    await start(String(built).slice(0, 64));
    return { ok: true, built };
  },
  async wait({ on = true }) {
    if (me === boss) return { ok: false, why: "An owner never waits. Start the stage with --as member for this." };
    await q(`update "lines_user" set "role" = $1 where "id" = $2`, [on ? null : "member", me.id]);
    return { ok: true, waits: on };
  },
  async disconnect() {
    const page = await context.newPage();
    try {
      await page.goto(`${address}/admin.html?layout=canvas&settings=integrations`);
      const row = page.locator('[data-application="lines-terminal"]');
      await row.waitFor({ timeout: 30_000 });
      await row.scrollIntoViewIfNeeded();
      const before = await picture(page, "settings-before");
      await page.getByRole("button", { name: `Disconnect ${TERMINAL}`, exact: true }).click();
      const sure = await picture(page, "settings-asks-once-more");
      await page.getByRole("button", { name: `Disconnect it: ${TERMINAL}`, exact: true }).click();
      await row.waitFor({ state: "detached", timeout: 15_000 });
      return { ok: true, before, sure, after: await picture(page, "settings-after") };
    } finally {
      await page.close().catch(() => {});
    }
  },
};
const key = randomBytes(16).toString("hex");
const control = createServer((req, res) => {
  const say = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (req.method !== "POST" || req.headers["x-stage"] !== key) return void say(403, { ok: false, why: "POST, with this stage's own key in x-stage." });
  const chunks = [];
  req.on("data", (c) => chunks.push(c)).on("end", async () => {
    const name = (req.url ?? "").replace(/^\/+/, "");
    if (name === "stop") {
      say(200, { ok: true });
      return void setTimeout(() => void stop(), 100);
    }
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      if (!Object.hasOwn(COMMANDS, name)) return void say(404, { ok: false, why: `allow, ask, deploy, wait, disconnect or stop. Not ${name.slice(0, 40)}.` });
      const got = await COMMANDS[name](body);
      say(got.ok ? 200 : 409, got);
    } catch (e) {
      say(500, { ok: false, why: String(e instanceof Error ? e.message : e).slice(0, 400) });
    }
  });
});
await new Promise((up) => control.listen(controlPort, "127.0.0.1", up));
console.log(JSON.stringify({ address, control: `http://127.0.0.1:${controlPort}`, key, pictures }));
