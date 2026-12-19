// SECURITY.md says what the guard does. A change that makes it untrue fails here.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import "./agent-imports.ts";
import { KEY_FIRST } from "../../../apps/workbench/server/agent-plugins.ts";
import { ASKS_A_MINUTE } from "../../../apps/workbench/server/asks.ts";
const { DAY_CAP } = await import("../agent/lib/cap.ts");
const { ASK_CAP_USD } = await import("../agent/lib/chat.ts");
const { callGitHub, slackFetch, whyNotReal } = await import("../agent/lib/outside.ts");
const { TRIES_AN_HOUR } = await import("../agent/lib/tries.ts");

const root = new URL("../../../", import.meta.url);
const doc = readFileSync(new URL("SECURITY.md", root), "utf8");
const REAL = { VERCEL_ENV: "production", LINES_BRIEF_CHANNEL: "C0MADEUP01", LINES_REPO: "made-up/sandbox", GITHUB_SANDBOX_TOKEN: "made-up" };

test("every file it names is there, and it says how to report a hole in private", () => {
  for (const [, path] of doc.matchAll(/\]\((?!http)([^)#]+)\)/g)) assert.ok(existsSync(new URL(path!, root)), path);
  for (const [, path] of doc.matchAll(/`node ([\w./-]+\.mjs)/g)) assert.ok(existsSync(new URL(path!, root)), path);
  assert.match(doc, /Report a vulnerability/);
  assert.doesNotMatch(doc, /[\w.]+@[\w.]+\.\w+/, "and it gives away no one's address");
});

test("its numbers are the code's", () => {
  assert.ok(doc.includes(`past ${DAY_CAP.usd * 100} cents or ${DAY_CAP.calls} calls in a day`));
  assert.ok(doc.includes(`${TRIES_AN_HOUR} tries an hour`));
  assert.ok(doc.includes("3 undos in a rule's last 20"));
  assert.ok(doc.includes(`An ask stops at ${ASK_CAP_USD * 100} cents.`));
  // A key's, Phase J. The README says the first of them too.
  assert.ok(doc.includes(`${ASKS_A_MINUTE} times in a minute`));
  assert.ok(readFileSync(new URL("README.md", root), "utf8").includes(`${ASKS_A_MINUTE} times a minute`));
  assert.ok(doc.includes(`its first ${["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][KEY_FIRST]} characters`));
});

test("only production is real, one channel may be posted to, and an issue may be read and labeled but nothing more", async () => {
  for (const VERCEL_ENV of ["preview", "development", undefined]) assert.notEqual(whyNotReal({ ...REAL, VERCEL_ENV }), null);
  const sent: string[] = [];
  const send = (async (request: Request | string) => (sent.push(typeof request === "string" ? request : request.url), Response.json({ ok: true }))) as unknown as typeof fetch;
  const slack = slackFetch(() => REAL, send);
  const post = (method: string, channel: string) => slack(`https://slack.com/api/${method}`, { method: "POST", body: new URLSearchParams({ channel }) });
  await post("chat.postMessage", "C0MADEUP01");
  for (const [method, channel] of [["chat.postMessage", "C0OTHERPLACE"], ["chat.postMessage", "D0SOMEONE"], ["chat.postMessage", "U0SOMEONE"], ["conversations.open", "C0MADEUP01"], ["chat.delete", "C0MADEUP01"]]) await assert.rejects(Promise.resolve(post(method!, channel!)), `${method} ${channel}`);
  const issue = "/repos/made-up/sandbox/issues/1";
  const github = (method: string, path: string) => callGitHub(method, path, {}, REAL, send);
  for (const [method, path] of [["GET", issue], ["POST", `${issue}/labels`], ["DELETE", `${issue}/labels/bug`]]) await github(method!, path!);
  for (const [method, path] of [["POST", `${issue}/comments`], ["PATCH", issue], ["PUT", "/repos/made-up/sandbox/contents/x"], ["POST", "/repos/made-up/sandbox/git/refs"], ["POST", "/repos/made-up/other/issues/1/labels"]]) await assert.rejects(github(method!, path!), `${method} ${path}`);
  assert.equal(sent.length, 4);
});

test("eve's chat takes its own Vercel project, and no one without a sign-in", () => {
  const chat = readFileSync(new URL("agents/brief/agent/channels/eve.ts", root), "utf8");
  assert.deepEqual([...chat.matchAll(/^ {4}(\w+)\(\),$/gm)].map((m) => m[1]), ["vercelOidc", "localDev"]);
});
