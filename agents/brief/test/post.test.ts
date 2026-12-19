// The Brief the owner asks for by a mention, on a stand-in GitHub and Slack in this process.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";

import "./agent-imports.ts";

type Made = { number: number; title: string; body: string; labels: { name: string }[] };
let issues: Made[] = [];
let status = 200;
const github = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  res.setHeader("content-type", "application/json");
  if (status !== 200) return void res.writeHead(status).end('{"message":"words from GitHub"}');
  const at = /\/issues\/(\d+)(\/labels)?/.exec(new URL(req.url!, "http://x").pathname);
  if (!at) return void res.end(JSON.stringify(issues));
  const issue = issues.find((i) => i.number === Number(at[1]))!;
  if (req.method === "POST") issue.labels.push(...(JSON.parse(raw).labels as string[]).map((name) => ({ name })));
  res.end(JSON.stringify(issue));
});
await new Promise<void>((r) => github.listen(0, "127.0.0.1", r));
after(() => github.close());
Object.assign(process.env, {
  LINES_REPO: "made-up/sandbox", LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_OWNER: "slack:T0LINES:U0NATE", LINES_STORE_DIR: mkdtempSync(join(tmpdir(), "lines-post-")),
  GITHUB_API_BASE_URL: `http://127.0.0.1:${(github.address() as AddressInfo).port}`,
});
const { asksForBrief, briefOnAsk, postBrief } = await import("../agent/lib/post.ts");

let next = 0;
const issue = (title: string): Made => ({ number: (next += 1), title, body: "Words.", labels: [] });
let posts: any[] = [];
let told: string[] = [];
let answer: { ok?: boolean; error?: unknown } = { ok: true };
const ask = (send = async (message: any): Promise<typeof answer> => (posts.push(message.blocks), answer)) => briefOnAsk(send, async (text) => told.push(text));
const words = () => JSON.stringify(posts.at(-1));
beforeEach(() => {
  posts = [];
  told = [];
  status = 200;
  answer = { ok: true };
});

test("the word brief, and nothing else, asks for one", () => {
  for (const text of ["<@U0BOT> brief", "<@U0BOT> Brief.", "brief <@U0BOT>", "<@U0BOT|lines>  BRIEF!"]) assert.equal(asksForBrief(text), true, text);
  for (const text of ["<@U0BOT>", "<@U0BOT> brief me on #3", "<@U0BOT> keep it brief", "<@U0BOT> briefs", "<@U0BOT> no brief"]) assert.equal(asksForBrief(text), false, text);
});

test("it posts one Brief, and the next says there is nothing new", async () => {
  issues = [issue("A theme")];
  await ask();
  assert.equal(posts.length, 1);
  assert.match(words(), /A theme/);
  await ask();
  assert.match(words(), /No new issues/);
  assert.doesNotMatch(words(), /No rule runs in the Brief/);
  assert.deepEqual(told, []);
});

test("with no rule accepted, the Brief, by a mention or the morning, says so rather than that nothing is new", async () => {
  // The rules here are made up, so one Brief takes the issue first; then, as on a copy with no rule accepted, nothing is asked.
  issues = [issue("A stranger's first issue")];
  await ask();
  await postBrief(async (message: any) => (posts.push(message.blocks), { ok: true }), []);
  assert.match(words(), /No rule runs in the Brief now\. On the Rules page, accept one that runs in the Brief, turn one on, or move one into the Brief, and the Brief reads issues for it\./);
  assert.doesNotMatch(words(), /No new issues/);
});

test("a Brief Slack refuses loses nothing: the next one asks again, and lists what was filed, with Undo", async () => {
  issues = [issue("A crash")];
  answer = { ok: false, error: "channel_not_found" };
  await ask();
  assert.deepEqual(told, ["The Brief did not post. Slack refused the Brief: channel_not_found. Mention me with the word brief to try again."]);
  assert.deepEqual(issues[0]!.labels, [{ name: "bug" }], "the sure one was filed before Slack refused");

  answer = { ok: true };
  await ask();
  assert.match(words(), /Lines put these on by itself/);
  assert.match(words(), /"lines:undo"/);
  assert.match(words(), /Priority of #/);
  assert.match(words(), / 3 questions need you\./);
  await ask();
  assert.doesNotMatch(words(), /Lines put these on by itself/, "and it is listed once");
});

test("a GitHub that refuses is told by its number, and none of its words", async () => {
  status = 401;
  await ask();
  assert.equal(posts.length, 0);
  assert.deepEqual(told, ["The Brief did not post. GitHub answered 401 to reading the issues. Mention me with the word brief to try again."]);
});

test("an error no one planned for says nothing of itself", async () => {
  issues = [issue("A theme")];
  await ask(async () => {
    throw new Error("a secret");
  });
  assert.deepEqual(told, ["The Brief did not post. Mention me with the word brief to try again."]);
  // The next one works: a failure does not leave it stuck.
  await ask();
  assert.equal(posts.length, 1);
});

test("two mentions at once post one Brief", async () => {
  issues = [issue("A theme")];
  await Promise.all([ask(), ask()]);
  assert.equal(posts.length, 1);
  assert.deepEqual(told, ["A Brief is already on its way."]);
});
