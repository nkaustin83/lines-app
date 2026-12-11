// Connects Lines to your own Slack, in as few clicks as Slack allows: node scripts/slack-setup.mjs <your app's address>
// It prints one link that makes the Slack app, asks for what only you can see, and saves it in your Vercel project.
// A token or a secret is never shown, and never goes anywhere but Slack's own check and Vercel.
//
// `lines setup` calls `setupSlack`. Everything it reaches is passed in, so a test reaches nothing.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

const MANIFEST = new URL("../slack-manifest.json", import.meta.url);
export const agentDir = fileURLToPath(new URL("../", import.meta.url));

/** The address Slack calls, as https and a host alone. Null when it is not one Slack could reach. */
export function addressOf(text) {
  const typed = String(text ?? "").trim();
  const url = URL.parse(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (url === null || url.protocol !== "https:" || url.username !== "" || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname)) return null;
  return url.origin;
}

/** The Slack app, filled in with your address: what it may read, what it may do, and where Slack sends a tap. */
export function slackManifest(address) {
  const origin = addressOf(address);
  if (origin === null) throw new Error("Lines' address must be one Slack can reach, such as https://lines.example.com.");
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const door = `${origin}/eve/v1/slack`;
  manifest.settings.event_subscriptions.request_url = door;
  manifest.settings.interactivity.request_url = door;
  return manifest;
}

/** Slack's own link to make an app, with the manifest in it. */
export function createLink(address) {
  return `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(slackManifest(address)))}`;
}

/** A channel's id, from its link or the id itself. Null when it is neither. A direct message is not a channel. */
export function channelId(text) {
  const typed = String(text ?? "").trim();
  return /^(?:https:\/\/\S+?\/(?:archives|client\/[TE][A-Z0-9]+)\/)?([CG][A-Z0-9]{6,})(?:[/?#]\S*)?$/.exec(typed)?.[1] ?? null;
}

/** A person's member ID, from their profile's link or the ID itself. Null when it is neither. */
export function memberId(text) {
  const typed = String(text ?? "").trim();
  return /^(?:https:\/\/\S+?\/team\/)?([UW][A-Z0-9]{6,})$/.exec(typed)?.[1] ?? null;
}

const NEEDS = ["app_mentions:read", "chat:write"];

/**
 * Whose token this is, by Slack's auth.test: it needs no right, reads nothing, and changes nothing. The token goes to
 * slack.com alone. What comes back never holds it.
 */
export async function whoHas(token, send = fetch) {
  if (!/^xoxb-[A-Za-z0-9-]{10,}$/.test(token)) return { ok: false, why: "That is not a bot token. It starts with xoxb-." };
  let response;
  let said;
  try {
    response = await send("https://slack.com/api/auth.test", { method: "POST", headers: { authorization: `Bearer ${token}` }, redirect: "error" });
    said = await response.json();
  } catch {
    return { ok: false, why: "Slack did not answer. Try again in a minute." };
  }
  if (said?.ok !== true) return { ok: false, why: /^[a-z_]{1,40}$/.test(said?.error ?? "") ? `Slack refused that token: ${said.error}.` : "Slack refused that token." };
  if (!/^T[A-Z0-9]+$/.test(said.team_id ?? "") || !/^[UW][A-Z0-9]+$/.test(said.user_id ?? "")) return { ok: false, why: "Slack did not say which workspace that token is for." };
  const has = response.headers.get("x-oauth-scopes");
  const missing = has === null ? [] : NEEDS.filter((scope) => !has.split(",").map((s) => s.trim()).includes(scope));
  if (missing.length > 0) return { ok: false, why: `That app may not ${missing.join(" or ")}. Make it from the link, so it has what Lines needs.` };
  return { ok: true, team: said.team_id, teamName: String(said.team ?? said.team_id), botUser: said.user_id };
}

/** Runs the Vercel CLI, with `input` as what it reads. */
export function vercel(args, input, cwd = agentDir) {
  return new Promise((done) => {
    // On Windows the CLI is a .cmd file, which needs a shell. Every argument is one of ours, and none is a value.
    const options = { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true };
    const child = process.platform === "win32" ? spawn(["vercel", ...args].join(" "), { ...options, shell: true }) : spawn("vercel", args, options);
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("error", () => done({ code: 1, out: "The Vercel CLI is not installed. Run: npm i -g vercel" }));
    child.on("close", (code) => done({ code: code ?? 1, out }));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

/**
 * Saves one variable in your Vercel project, for Production, over any there was. The value goes in by stdin, so it is
 * in no argument, no shell history, and no list of what is running. Vercel never shows a secret again. It shows one
 * that is not, so you can check it.
 */
export async function saveVariable(name, value, { secret = true, run = vercel, cwd = agentDir } = {}) {
  if (!/^[A-Z][A-Z0-9_]+$/.test(name)) throw new Error("That is not a variable's name.");
  if (typeof value !== "string" || value === "" || /[\r\n]/.test(value)) throw new Error(`${name} has no value, or more than a line.`);
  const { code, out } = await run(["env", "add", name, "--environment", "production", secret ? "--sensitive" : "--no-sensitive", "--force", "--yes"], value, cwd);
  if (code === 0) return { ok: true };
  const last = String(out).split(value).join("(hidden)").trim().split("\n").at(-1)?.trim();
  return { ok: false, why: `Vercel did not take ${name}.${last ? ` It said: ${last}` : ""}` };
}

/** Asks until the answer is one, three times at most. */
async function askFor(ask, say, question, read, options) {
  for (let tries = 0; tries < 3; tries += 1) {
    const got = await read(String((await ask(question, options)) ?? "").trim());
    if (got.ok) return got;
    say(got.why);
  }
  return null;
}

/**
 * The whole of it. `ask(question, { hidden })` gives what the admin typed, and shows none of it when hidden. `say`
 * prints a line. Nothing is saved until every answer is in, so a person who stops halfway has changed nothing.
 */
export async function setupSlack({ address, ask, say = console.log, run = vercel, send = fetch, cwd = agentDir }) {
  const stop = (why) => ({ ok: false, why, saved: [] });
  if (addressOf(address) === null) return stop("Lines' address must be one Slack can reach, such as https://lines.example.com.");

  say("1. Open this link. Slack shows the app filled in. Pick your workspace, press Next, then Create.");
  say(createLink(address));
  say("2. On the app's page, press Install to Workspace, then Allow.");
  say("3. Two things to copy. What you paste here stays hidden.");
  const bot = await askFor(ask, say, "Bot User OAuth Token, under OAuth & Permissions: ", async (token) => ({ ...(await whoHas(token, send)), token }), { hidden: true });
  if (bot === null) return stop("No bot token Slack knows, so nothing was saved.");
  say(`That is Lines, in ${bot.teamName}.`);
  const signing = await askFor(ask, say, "Signing Secret, under Basic Information: ", async (secret) => (/^[a-f0-9]{32}$/i.test(secret) ? { ok: true, secret } : { ok: false, why: "That is not a signing secret. It is 32 letters and numbers." }), { hidden: true });
  if (signing === null) return stop("No signing secret, so nothing was saved.");

  say("4. In Slack, pick a channel for the Brief, and type /invite @Lines in it. Then copy the channel's link.");
  const channel = await askFor(ask, say, "The channel's link, or its id: ", async (text) => {
    const id = channelId(text);
    return id === null ? { ok: false, why: "That is not a channel's link. Right-click the channel, then Copy, then Copy link." } : { ok: true, id };
  });
  if (channel === null) return stop("No channel, so nothing was saved.");

  say("5. Only you may tap a card. Open your own profile, press the three dots, then Copy member ID.");
  const owner = await askFor(ask, say, "Your member ID: ", async (text) => {
    const id = memberId(text);
    if (id === null) return { ok: false, why: "That is not a member ID. It starts with U or W." };
    return id === bot.botUser ? { ok: false, why: "That is Lines' own ID. Copy yours." } : { ok: true, id };
  });
  if (owner === null) return stop("No member ID, so nothing was saved.");

  const saved = [];
  const values = { SLACK_BOT_TOKEN: bot.token, SLACK_SIGNING_SECRET: signing.secret, LINES_BRIEF_CHANNEL: channel.id, LINES_OWNER: `slack:${bot.team}:${owner.id}` };
  for (const [name, value] of Object.entries(values)) {
    const result = await saveVariable(name, value, { secret: name.startsWith("SLACK_"), run, cwd });
    if (!result.ok) return { ok: false, why: result.why, saved };
    saved.push(name);
  }
  say(`Saved in Vercel, for Production: ${saved.join(", ")}.`);
  say("6. Deploy once more. Then, on the app's page, open App Manifest and press the link there that verifies your address.");
  return { ok: true, saved };
}

/** Asks in a terminal. A hidden answer is never shown. */
export function terminal(input = process.stdin, output = process.stdout) {
  let muted = false;
  const lines = [];
  const waiting = [];
  const shown = new Writable({ write: (chunk, _encoding, next) => (muted || output.write(chunk), next()) });
  const rl = createInterface({ input, output: shown, terminal: Boolean(input.isTTY), historySize: 0 });
  let over = false;
  rl.on("line", (line) => (waiting.length > 0 ? waiting.shift()(line) : lines.push(line)));
  rl.on("close", () => {
    over = true;
    for (const done of waiting.splice(0)) done("");
  });
  return {
    async ask(question, { hidden = false } = {}) {
      output.write(question);
      muted = hidden || !input.isTTY;
      const line = lines.length > 0 ? lines.shift() : over ? "" : await new Promise((done) => waiting.push(done));
      muted = false;
      if (hidden || !input.isTTY) output.write("\n");
      return line;
    },
    close: () => rl.close(),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { ask, close } = terminal();
  const result = await setupSlack({ address: process.argv[2], ask });
  close();
  if (!result.ok) console.error(result.why);
  process.exitCode = result.ok ? 0 : 1;
}
