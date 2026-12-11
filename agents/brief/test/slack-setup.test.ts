// Connecting Slack: the app's manifest, the link that makes it, and what a person types. It reaches no Slack and no
// Vercel: each is a stand-in, and the one real program run is a made-up `vercel`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// @ts-expect-error A script, with no types of its own.
import * as setup from "../scripts/slack-setup.mjs";

const { addressOf, channelId, createLink, memberId, saveVariable, setupSlack, slackManifest, terminal, whoHas } = setup as Record<string, any>;

const ADDRESS = "https://lines.example.com";
/** Made up, and put together here, so no line reads as a real one. */
const TOKEN = ["xoxb", "1111", "2222", "madeupmadeup"].join("-");
const SECRET = "0123456789abcdef0123456789abcdef";
const CHANNEL = "C0MADEUP1";
const PERSON = "U0MADEUP1";

const slack = (body: unknown = {}, headers: Record<string, string> = { "x-oauth-scopes": "app_mentions:read,chat:write" }) => {
  const asked: { url: string; init: any }[] = [];
  const send = async (url: string, init: any) => (asked.push({ url, init }), Response.json({ ok: true, team_id: "T0MADEUP", team: "Made Up", user_id: "U0LINESBOT", ...(body as object) }, { headers }));
  return { asked, send };
};
const cli = (code = 0, out = "") => {
  const ran: { args: string[]; input: string }[] = [];
  return { ran, run: async (args: string[], input: string) => (ran.push({ args, input }), { code, out }) };
};

test("the app asks Slack for the two rights Lines uses, hears a mention and a tap, and nothing more", () => {
  const manifest = slackManifest(ADDRESS);
  assert.deepEqual(manifest.oauth_config.scopes, { bot: ["app_mentions:read", "chat:write"] });
  assert.deepEqual(manifest.settings.event_subscriptions.bot_events, ["app_mention"]);
  assert.equal(manifest.settings.interactivity.is_enabled, true);
  for (const part of ["event_subscriptions", "interactivity"]) assert.equal(manifest.settings[part].request_url, `${ADDRESS}/eve/v1/slack`);
  assert.equal(manifest.features.bot_user.display_name, "Lines");
  // Slack's own limits.
  assert.ok(manifest.display_information.name.length <= 35 && manifest.display_information.description.length <= 140);
});

test("the name Slack shows is the one Lines answers to", () => {
  const channel = readFileSync(new URL("../agent/channels/slack.ts", import.meta.url), "utf8");
  assert.equal(/botName: "([^"]+)"/.exec(channel)?.[1], slackManifest(ADDRESS).features.bot_user.display_name);
});

test("the link carries the whole manifest, encoded, and Slack reads back the same one", () => {
  const link = createLink(ADDRESS);
  const url = new URL(link);
  assert.equal(url.origin + url.pathname, "https://api.slack.com/apps");
  assert.deepEqual([...url.searchParams.keys()], ["new_app", "manifest_json"]);
  assert.equal(url.searchParams.get("new_app"), "1");
  assert.deepEqual(JSON.parse(url.searchParams.get("manifest_json")!), slackManifest(ADDRESS));
  assert.match(link, /^[A-Za-z0-9:/?=&%._~!*'()-]+$/, "every character is safe in a link");
  assert.equal(link.split("&").length, 2, "no & of the manifest's own");
  assert.ok(link.length < 4000, String(link.length));
  assert.doesNotMatch(decodeURIComponent(link), /YOUR-ADDRESS/);
});

test("an address Slack could not reach is refused", () => {
  assert.equal(addressOf("lines.example.com"), ADDRESS);
  assert.equal(addressOf(" https://lines.example.com/workbench?x=1 "), ADDRESS);
  for (const bad of [undefined, "", "http://lines.example.com", "localhost:3000", "https://localhost", "https://user:pass@lines.example.com", "javascript://lines.example.com", "not an address"]) {
    assert.equal(addressOf(bad), null, String(bad));
    assert.throws(() => createLink(bad), /address/);
  }
});

test("a channel and a person are read from a link or an id, and nothing else is taken for one", () => {
  for (const text of [CHANNEL, ` ${CHANNEL} `, `https://made-up.slack.com/archives/${CHANNEL}`, `https://made-up.slack.com/archives/${CHANNEL}/p1700000000000000`, `https://app.slack.com/client/T0MADEUP/${CHANNEL}`]) assert.equal(channelId(text), CHANNEL, text);
  for (const text of ["", "#lines-brief", "lines-brief", "D0MADEUP1", PERSON, "C0", `http://made-up.slack.com/archives/${CHANNEL}`, `${CHANNEL} and more`]) assert.equal(channelId(text), null, text);
  for (const text of [PERSON, "W0MADEUP1", `https://made-up.slack.com/team/${PERSON}`]) assert.ok(memberId(text), text);
  for (const text of ["", "nate", "@nate", CHANNEL, "B0MADEUP1", `${PERSON} x`]) assert.equal(memberId(text), null, text);
});

test("the token goes to Slack's auth.test alone, and what comes back never holds it", async () => {
  const { asked, send } = slack();
  const got = await whoHas(TOKEN, send);
  assert.deepEqual(got, { ok: true, team: "T0MADEUP", teamName: "Made Up", botUser: "U0LINESBOT" });
  assert.deepEqual(asked.map((a) => a.url), ["https://slack.com/api/auth.test"]);
  assert.equal(asked[0]!.init.headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(asked[0]!.init.redirect, "error", "and it follows no redirect with it");
  // A person's own token, or a word that is no token, is sent nowhere.
  for (const bad of [["xoxp", "1111", "2222", "madeup"].join("-"), "", SECRET]) assert.equal((await whoHas(bad, send)).ok, false);
  assert.equal(asked.length, 1);
  for (const [body, headers, why] of [
    [{ ok: false, error: "invalid_auth" }, undefined, /invalid_auth/],
    [{ ok: false, error: `bad ${TOKEN}` }, undefined, /^Slack refused that token\.$/],
    [{ team_id: "nope" }, undefined, /which workspace/],
    [{}, { "x-oauth-scopes": "chat:write" }, /app_mentions:read/],
  ] as const) {
    const refused = await whoHas(TOKEN, slack(body, headers).send);
    assert.equal(refused.ok, false);
    assert.match(refused.why, why);
    assert.ok(!JSON.stringify(refused).includes(TOKEN));
  }
  const down = await whoHas(TOKEN, async () => { throw new Error(TOKEN); });
  assert.equal(down.ok, false);
  assert.ok(!JSON.stringify(down).includes(TOKEN));
});

/** A person at the keyboard: an answer for each question, in order. */
function person(answers: string[]) {
  const questions: { question: string; hidden: boolean }[] = [];
  const said: string[] = [];
  const ask = async (question: string, options: { hidden?: boolean } = {}) => (questions.push({ question, hidden: options.hidden === true }), answers.shift() ?? "");
  return { ask, say: (line: string) => said.push(line), questions, said };
}

test("the whole of it: one link, four answers, four variables saved, and no secret shown", async () => {
  const { ask, say, questions, said } = person([TOKEN, SECRET, `https://made-up.slack.com/archives/${CHANNEL}`, PERSON]);
  const { ran, run } = cli();
  const result = await setupSlack({ address: "lines.example.com", ask, say, run, send: slack().send });
  assert.deepEqual(result, { ok: true, saved: ["SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET", "LINES_BRIEF_CHANNEL", "LINES_OWNER"] });
  assert.deepEqual(ran.map((r) => [r.args[2], r.input]), [["SLACK_BOT_TOKEN", TOKEN], ["SLACK_SIGNING_SECRET", SECRET], ["LINES_BRIEF_CHANNEL", CHANNEL], ["LINES_OWNER", `slack:T0MADEUP:${PERSON}`]]);
  assert.deepEqual(questions.map((q) => q.hidden), [true, true, false, false]);
  assert.ok(said.includes(createLink(ADDRESS)));
  for (const text of [...said, ...questions.map((q) => q.question), JSON.stringify(result), ...ran.map((r) => r.args.join(" "))]) assert.ok(!text.includes(TOKEN) && !text.includes(SECRET), text);
  for (const { args } of ran) assert.deepEqual([args[0], args[1], ...args.slice(3)], ["env", "add", "--environment", "production", args[2]!.startsWith("SLACK_") ? "--sensitive" : "--no-sensitive", "--force", "--yes"]);
  // What it saves is what the Brief's one door, and its owner check, will take.
  const { briefChannel } = await import("../agent/lib/outside.ts");
  const { mayApply } = await import("../agent/lib/owner.ts");
  assert.equal(briefChannel({ LINES_BRIEF_CHANNEL: ran[2]!.input }), CHANNEL);
  assert.equal(mayApply(`slack:T0MADEUP:${PERSON}`, ran[3]!.input).ok, true);
});

test("a person who stops halfway has changed nothing, and a wrong answer is asked for again", async () => {
  const full = [TOKEN, SECRET, CHANNEL, PERSON];
  for (let n = 0; n < full.length; n += 1) {
    const { ask, say } = person(full.slice(0, n));
    const { ran, run } = cli();
    const result = await setupSlack({ address: ADDRESS, ask, say, run, send: slack().send });
    assert.equal(result.ok, false);
    assert.deepEqual([result.saved, ran], [[], []]);
  }
  const { ask, say } = person(["wrong", TOKEN, "wrong", SECRET, "#a-name", CHANNEL, "U0LINESBOT", PERSON]);
  const { ran, run } = cli();
  assert.equal((await setupSlack({ address: ADDRESS, ask, say, run, send: slack().send })).ok, true);
  assert.deepEqual(ran.map((r) => r.input), [TOKEN, SECRET, CHANNEL, `slack:T0MADEUP:${PERSON}`], "and Lines' own ID is never the owner's");
  const { asked, send } = slack();
  assert.equal((await setupSlack({ address: "localhost", ask, say, run, send })).ok, false);
  assert.equal(asked.length, 0);
});

test("when Vercel refuses, it says which were saved, and shows no value", async () => {
  const { ask, say } = person([TOKEN, SECRET, CHANNEL, PERSON]);
  let n = 0;
  const run = async (_args: string[], input: string) => ((n += 1), n < 2 ? { code: 0, out: "" } : { code: 1, out: `noise\nError: could not save ${input}\n` });
  const result = await setupSlack({ address: ADDRESS, ask, say, run, send: slack().send });
  assert.deepEqual([result.ok, result.saved], [false, ["SLACK_BOT_TOKEN"]]);
  assert.match(result.why, /SLACK_SIGNING_SECRET.*could not save \(hidden\)/);
  await assert.rejects(saveVariable("LINES; rm", "x", { run }), /name/);
  await assert.rejects(saveVariable("LINES_X", "two\nlines", { run }), /more than a line/);
  await assert.rejects(saveVariable("LINES_X", "", { run }), /no value/);
});

test("the real CLI is handed a value by stdin alone", async (t) => {
  const bin = mkdtempSync(join(tmpdir(), "lines-vercel-"));
  const got = join(bin, "got.json");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "fake.mjs"), `import { readFileSync, writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(got)}, JSON.stringify({ args: process.argv.slice(2), input: readFileSync(0, "utf8"), env: Object.values(process.env) }));\n`);
  writeFileSync(join(bin, "vercel.cmd"), `@"${process.execPath}" "%~dp0fake.mjs" %*\r\n`);
  writeFileSync(join(bin, "vercel"), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake.mjs" "$@"\n`);
  chmodSync(join(bin, "vercel"), 0o755);
  const key = Object.keys(process.env).find((name) => name.toUpperCase() === "PATH")!;
  const before = process.env[key];
  process.env[key] = `${bin}${delimiter}${before}`;
  t.after(() => void (process.env[key] = before));
  assert.deepEqual(await saveVariable("SLACK_BOT_TOKEN", TOKEN), { ok: true });
  const { args, input, env } = JSON.parse(readFileSync(got, "utf8"));
  assert.deepEqual(args, ["env", "add", "SLACK_BOT_TOKEN", "--environment", "production", "--sensitive", "--force", "--yes"]);
  assert.equal(input, TOKEN);
  assert.ok(!env.some((value: string) => value.includes(TOKEN)));
});

test("in a terminal, a hidden answer is never shown, and one that is not hidden is", async () => {
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => {} });
  let shown = "";
  const output = { write: (chunk: unknown) => ((shown += String(chunk)), true) };
  const { ask, close } = terminal(input, output);
  const hidden = ask("Token: ", { hidden: true });
  input.write(`${TOKEN}\r`);
  assert.equal(await hidden, TOKEN);
  const plain = ask("Channel: ");
  input.write(`${CHANNEL}\r`);
  assert.equal(await plain, CHANNEL);
  close();
  assert.ok(!shown.includes(TOKEN) && !shown.includes("madeup"), shown);
  assert.match(shown, /Token: [\s\S]*Channel: [\s\S]*C0MADEUP1/);
});

test("run as a command with no address, it asks nothing, saves nothing, and fails", () => {
  const ran = spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/slack-setup.mjs", import.meta.url))], { input: "", encoding: "utf8", timeout: 20_000 });
  assert.equal(ran.status, 1);
  assert.match(ran.stderr, /address must be one Slack can reach/);
  assert.equal(ran.stdout, "");
});
