// What the proofs share: the real eve dev, with made-up secrets, a stand-in Slack and GitHub on
// this machine, and a watcher that writes down every call beyond this machine and stops it. No env file is read.
import { execSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { tempFolder } from "../test/temp.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const agentDir = join(here, "..");
export const watcher = `--import ${pathToFileURL(join(here, "watch-network.mjs")).href}`;
/**
 * Where a proof keeps what it writes, gone when the proof ends. Run by anything else, what is in it stays: the workbench's stage.mjs
 * leaves its pictures there, and says where, for a person to look at once it has stopped.
 */
export const work = tempFolder("lines-proof-", { keep: !basename(process.argv[1] ?? "").startsWith("prove-") });
export const OUTSIDE = /(^|\.)(slack\.com|github\.com|githubusercontent\.com)$/;
/** Made-up names, all of them: no proof names a real workspace, person, or repo. */
export const BRIEF_CHANNEL = "C0MADEUP01";
export const REPO = "made-up/sandbox";
export const TEAM = "T0MADEUP";
export const OWNER = "U0OWNER";
const SECRET = "made-up-signing-secret";

const results = [];
export function check(name, ok, detail = "") {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
export function finish() {
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed} of ${results.length} checks passed.`);
  // A stand-in left open by a proof that broke off must not keep this running.
  process.exit(passed === results.length ? 0 : 1);
}

export const tried = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
export const reached = (file) => [...new Set(tried(file))];
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(test, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(250)) if (test()) return true;
  return false;
}

const madeUp = {
  SLACK_BOT_TOKEN: "made-up-bot-token",
  SLACK_SIGNING_SECRET: SECRET,
  GITHUB_SANDBOX_TOKEN: "made-up-github-token",
  GITHUB_TOKEN: "made-up-github-token",
  LINES_BRIEF_CHANNEL: BRIEF_CHANNEL,
  LINES_REPO: REPO,
  LINES_OWNER: `slack:${TEAM}:${OWNER}`,
  AI_GATEWAY_API_KEY: "made-up-gateway-key",
  LINES_SPIKE: "1",
  LINES_DECISION_MODEL: "mock",
};

/** A port no one is using, so two lanes' proofs never meet. */
export async function freePort() {
  const server = createServer();
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  const { port } = server.address();
  await new Promise((ok) => server.close(ok));
  return port;
}

/**
 * eve fetches its list of models from the Gateway on its first run, and the watcher stops that call. So a fresh clone
 * is given a list with the one model the Brief names. It is dated long ago, so eve replaces it the first time it runs
 * for real.
 */
export function seedCatalog(cwd) {
  const path = join(cwd, ".eve", "cache", "model-catalog.json");
  if (existsSync(path)) return;
  const [, slug] = /model: "([^"]+)"/.exec(readFileSync(join(agentDir, "agent", "agent.ts"), "utf8"));
  const [provider, name] = slug.split("/");
  mkdirSync(dirname(path), { recursive: true });
  const models = [{ slug, providers: [{ provider, providerModelId: name, contextWindowTokens: 100_000, maxOutputTokens: 10_000, tags: ["tool-use"] }] }];
  writeFileSync(path, JSON.stringify({ fetchedAt: "1970-01-01T00:00:00.000Z", kind: "eve-model-catalog-cache", models, providerAliases: {}, version: 2 }));
}

/** Runs eve dev with the made-up values and `extra`, in the Brief or another app, hands it to `run`, and stops it. */
export async function withEve(name, extra, run, cwd = agentDir) {
  const port = await freePort();
  seedCatalog(cwd);
  const watch = join(work, `${name}.txt`);
  const storeDir = join(work, name);
  const env = { ...process.env, ...madeUp, SLACK_API_BASE_URL: "", GITHUB_API_BASE_URL: "", LINES_STORE_DIR: storeDir, NODE_OPTIONS: watcher, WATCH_FILE: watch, ...extra };
  for (const key of ["SLACK_API_BASE_URL", "GITHUB_API_BASE_URL"]) if (env[key] === "") delete env[key];
  const dev = spawn("pnpm", ["exec", "eve", "dev", "--no-ui", "--port", String(port)], { cwd, env, shell: true });
  let log = "";
  try {
    const base = await new Promise((ok, fail) => {
      const hear = (chunk) => {
        log += chunk;
        const m = /\[DEV\] ready at (\S+)/.exec(log);
        if (m) ok(m[1].replace(/\/$/, ""));
      };
      dev.stdout.on("data", hear);
      dev.stderr.on("data", hear);
      dev.on("exit", (code) => fail(new Error(`eve dev exited ${code}\n${log}`)));
      setTimeout(() => fail(new Error(`eve dev was not ready\n${log}`)), 180_000).unref(); // it never keeps a finished proof waiting
    });
    await run({ base, storeDir, log: () => log, out: () => reached(watch), tries: () => tried(watch).length });
  } finally {
    try {
      if (process.platform === "win32") execSync(`taskkill /pid ${dev.pid} /T /F`, { stdio: "ignore" });
      else dev.kill("SIGTERM");
    } catch {}
  }
}

/** What the Slack app's two rights cover, app_mentions:read and chat:write, by Slack's own pages on each method. */
export const COVERED_BY_TWO = ["assistant.threads.setStatus", "auth.test", "chat.postEphemeral", "chat.postMessage", "chat.update"];

/** A stand-in for Slack's Web API. It keeps each posted message as Slack would show it, and refuses what Lines' app has no right to. */
export async function standInSlack() {
  const calls = [];
  const messages = new Map();
  let n = 100;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const json = (req.headers["content-type"] ?? "").includes("json");
    const body = json ? JSON.parse(raw || "{}") : Object.fromEntries(new URLSearchParams(raw));
    if (typeof body.blocks === "string") body.blocks = JSON.parse(body.blocks);
    const method = req.url.replace(/^\/api\//, "").split("?")[0];
    calls.push({ method, body });
    res.setHeader("content-type", "application/json");
    if (!COVERED_BY_TWO.includes(method)) return res.end(JSON.stringify({ ok: false, error: "missing_scope" }));
    if (method === "auth.test") return res.end(JSON.stringify({ ok: true, team_id: TEAM, user_id: "U0BOT", bot_id: "B0BOT" }));
    const ts = method === "chat.update" ? body.ts : `1765000000.${String(n++).padStart(6, "0")}`;
    if (method === "chat.postMessage" || method === "chat.update") messages.set(ts, body.blocks ?? []);
    res.end(JSON.stringify({ ok: true, channel: body.channel, ts, message: { ts } }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { calls, messages, url: `http://127.0.0.1:${server.address().port}/api/`, close: () => server.close() };
}

/** A stand-in for the sandbox on GitHub, holding made-up issues. */
export async function standInGitHub(issues) {
  const calls = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: raw });
    res.setHeader("content-type", "application/json");
    const url = new URL(req.url, "http://x");
    const at = /\/issues\/(\d+)(\/labels(?:\/(.+))?)?$/.exec(url.pathname);
    if (!at) return res.end(JSON.stringify(Number(url.searchParams.get("page")) > 1 ? [] : issues));
    const issue = issues.find((i) => i.number === Number(at[1]));
    if (!issue) return res.writeHead(404).end("{}");
    if (req.method === "POST") issue.labels.push(...JSON.parse(raw).labels.map((name) => ({ name })));
    if (req.method === "DELETE") issue.labels = issue.labels.filter((l) => l.name !== at[3]);
    res.end(JSON.stringify(at[2] ? issue.labels : issue));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { calls, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Sends eve a Slack request, signed the way Slack signs it. */
export async function sendSigned(base, body, type) {
  const stamp = String(Math.floor(Date.now() / 1000));
  const signature = `v0=${createHmac("sha256", SECRET).update(`v0:${stamp}:${body}`).digest("hex")}`;
  return fetch(`${base}/eve/v1/slack`, { method: "POST", headers: { "content-type": type, "x-slack-request-timestamp": stamp, "x-slack-signature": signature }, body });
}

/** A tap on a button, or a pick from a list, on the message at `ts`. */
export function sendTap(base, element, ts, user = OWNER) {
  const action = element.value === undefined || element.picked
    ? { type: "static_select", action_id: element.action_id, block_id: element.block_id ?? "b", selected_option: { value: element.picked, text: { type: "plain_text", text: "x" } }, action_ts: "1.1" }
    : { type: "button", action_id: element.action_id, block_id: element.block_id ?? "b", value: element.value, text: element.text, action_ts: "1.1" };
  const payload = {
    type: "block_actions", team: { id: TEAM, domain: "lines" }, user: { id: user, username: "x", team_id: TEAM }, api_app_id: "A0MADEUP", trigger_id: "1.2.3",
    container: { type: "message", message_ts: ts, channel_id: BRIEF_CHANNEL, is_ephemeral: false }, channel: { id: BRIEF_CHANNEL, name: "made-up" },
    message: { type: "message", ts, user: "U0BOT", bot_id: "B0BOT", text: "Brief" }, actions: [action],
  };
  return sendSigned(base, `payload=${encodeURIComponent(JSON.stringify(payload))}`, "application/x-www-form-urlencoded");
}

let event = 0;
/** A mention of Lines, as Slack sends it. */
export function sendMention(base, words, user = OWNER, channel = BRIEF_CHANNEL) {
  event += 1;
  const ts = `1765100${String(event).padStart(3, "0")}.000100`;
  return sendSigned(base, JSON.stringify({
    type: "event_callback", team_id: TEAM, api_app_id: "A0MADEUP", event_id: `EvMention${event}`, event_time: 1765100000 + event,
    authorizations: [{ team_id: TEAM, user_id: "U0BOT", is_bot: true }],
    event: { type: "app_mention", user, channel, channel_type: "channel", team: TEAM, ts, event_ts: ts, text: `<@U0BOT> ${words}` },
  }), "application/json");
}
