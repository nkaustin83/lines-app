// The one door out, held with made-up values that look real. No test here reaches the network.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import { answerTo, briefChannel, briefRepo, callGitHub, gitHubIsOpen, issueAt, OutsideRefusedError, rulesFetch, slackFetch, whyNotReal, type Env } from "../agent/lib/outside.ts";
import { ZDR_REFUSED } from "../agent/lib/refused.ts";
import { answerClaim, codeHash, keepClaim, SAY_OWNER_HERE, SAY_WRONG } from "../agent/lib/slack-in.ts";

const BRIEF_CHANNEL = "C0MADEUP01";
const BRIEF_REPO = "made-up/sandbox";

const PRODUCTION: Env = { VERCEL_ENV: "production", SLACK_BOT_TOKEN: "made-up-token", LINES_BRIEF_CHANNEL: BRIEF_CHANNEL, LINES_REPO: BRIEF_REPO };

/** Runs one Slack call through the door, and says what got out: the address, or null when it was refused. */
async function tryCall(env: Env, method: string, fields: Record<string, string>, as: "form" | "json" = "form", url = `https://slack.com/api/${method}`) {
  const sent: string[] = [];
  const bodies: string[] = [];
  const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    sent.push(request.url);
    bodies.push(await request.text());
    return Response.json({ ok: true });
  }) as typeof fetch;
  const body = as === "json" ? JSON.stringify(fields) : new URLSearchParams(fields).toString();
  const type = as === "json" ? "application/json" : "application/x-www-form-urlencoded";
  try {
    await slackFetch(() => env, send)(url, { method: "POST", headers: { "content-type": type, authorization: "Bearer made-up-token" }, body });
  } catch (error) {
    if (!(error instanceof OutsideRefusedError)) throw error;
    assert.equal(sent.length, 0, "a refused call still went out");
    return null;
  }
  return { url: sent[0], body: bodies[0] };
}

test("a spike holding real values reaches no Slack, wherever it runs", async () => {
  for (const extra of [{ LINES_SPIKE: "1" }, { LINES_SPIKE: "0" }, { LINES_DECISION_MODEL: "mock" }]) {
    assert.equal(await tryCall({ ...PRODUCTION, ...extra }, "chat.postMessage", { channel: BRIEF_CHANNEL, text: "x" }), null, JSON.stringify(extra));
  }
});

test("a preview, eve dev, and a test holding real values reach no Slack", async () => {
  for (const at of ["preview", "development", undefined]) {
    assert.equal(await tryCall({ ...PRODUCTION, VERCEL_ENV: at }, "chat.postMessage", { channel: BRIEF_CHANNEL, text: "x" }), null, String(at));
  }
});

test("a spike's calls go to a stand-in on this machine, and to no other address", async () => {
  const spike = { ...PRODUCTION, VERCEL_ENV: undefined, LINES_SPIKE: "1" };
  const got = await tryCall({ ...spike, SLACK_API_BASE_URL: "http://127.0.0.1:4999/api/" }, "chat.postMessage", { channel: "C0MADEUP01", text: "x" });
  assert.equal(got?.url, "http://127.0.0.1:4999/api/chat.postMessage");
  assert.match(got?.body ?? "", /channel=C0MADEUP01/);
  for (const base of ["https://slack.com/api/", "https://example.com/api/", "http://127.0.0.1.example.com/", "not a url"]) {
    assert.equal(await tryCall({ ...spike, SLACK_API_BASE_URL: base }, "chat.postMessage", { channel: BRIEF_CHANNEL }), null, base);
  }
});

test("production posts in the Brief's channel", async () => {
  assert.equal((await tryCall(PRODUCTION, "chat.postMessage", { channel: BRIEF_CHANNEL, text: "x" }))?.url, "https://slack.com/api/chat.postMessage");
  assert.ok(await tryCall(PRODUCTION, "chat.update", { channel: BRIEF_CHANNEL }, "json"));
  assert.ok(await tryCall(PRODUCTION, "auth.test", {}));
  // eve 1.16's session status, in the Brief's channel, and in no other.
  assert.ok(await tryCall(PRODUCTION, "agents.sessions.setStatus", { channel_id: BRIEF_CHANNEL, thread_ts: "1.2", status: "active" }, "json"));
  assert.equal(await tryCall(PRODUCTION, "agents.sessions.setStatus", { channel_id: "C0OTHERPLACE", thread_ts: "1.2", status: "active" }, "json"), null);
});

test("production reads and posts in no other channel, messages no one, and calls nothing the Brief does not use", async () => {
  for (const channel of ["C0OTHERPLACE", "D0SOMEONE", "U0SOMEONE", ""]) {
    for (const as of ["form", "json"] as const) assert.equal(await tryCall(PRODUCTION, "chat.postMessage", { channel }, as), null, `${as} ${channel}`);
    assert.equal(await tryCall(PRODUCTION, "conversations.replies", { channel }), null, channel);
  }
  assert.equal(await tryCall(PRODUCTION, "chat.postMessage", {}), null, "no channel named");
  for (const method of ["conversations.list", "conversations.open", "conversations.history", "users.list", "files.getUploadURLExternal", "chat.delete", "toString"]) {
    assert.equal(await tryCall(PRODUCTION, method, { channel: BRIEF_CHANNEL }), null, method);
  }
  // The address can name one channel and the body another: the body is the one Slack would take.
  assert.equal(await tryCall(PRODUCTION, "", { channel: "C0OTHERPLACE" }, "form", `https://slack.com/api/chat.postMessage?channel=${BRIEF_CHANNEL}`), null);
});

test("the token goes to Slack's Web API alone", async () => {
  for (const url of ["https://hooks.slack.com/actions/x", "https://example.com/api/chat.postMessage", "http://slack.com/api/chat.postMessage", "https://slack.com.example.com/api/chat.postMessage"]) {
    assert.equal(await tryCall(PRODUCTION, "", { channel: BRIEF_CHANNEL }, "form", url), null, url);
  }
  assert.equal(await tryCall({ ...PRODUCTION, SLACK_API_BASE_URL: "http://127.0.0.1:4999/api/" }, "chat.postMessage", { channel: BRIEF_CHANNEL }), null);
});

test("a GitHub write touches an issue in the Brief's repo, in production, and nothing else", () => {
  assert.deepEqual(issueAt(`${BRIEF_REPO}#2`, PRODUCTION), { repo: BRIEF_REPO, number: 2 });
  for (const subject of ["vercel/eve#2", "made-up/other#2", `${BRIEF_REPO}-2#2`, `${BRIEF_REPO}#0`, `${BRIEF_REPO}#2/..`, "bug"]) {
    assert.throws(() => issueAt(subject, PRODUCTION), OutsideRefusedError, subject);
  }
  for (const extra of [{ LINES_SPIKE: "1" }, { VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined }, { LINES_DECISION_MODEL: "mock" }]) {
    assert.throws(() => issueAt(`${BRIEF_REPO}#2`, { ...PRODUCTION, ...extra }), OutsideRefusedError, JSON.stringify(extra));
  }
});

/** Runs one GitHub call through the door, and says what got out, or null when it was refused. */
async function tryGitHub(env: Env, method: string, path: string) {
  const sent: { url: string; auth: string | null; redirect: string }[] = [];
  const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    sent.push({ url: request.url, auth: request.headers.get("authorization"), redirect: request.redirect });
    return Response.json([]);
  }) as typeof fetch;
  try {
    await callGitHub(method, path, undefined, env, send);
  } catch (error) {
    if (!(error instanceof OutsideRefusedError)) throw error;
    assert.equal(sent.length, 0, "a refused call still went out");
    return null;
  }
  return sent[0]!;
}

const GITHUB: Env = { VERCEL_ENV: "production", GITHUB_SANDBOX_TOKEN: "made-up-github-token", LINES_REPO: BRIEF_REPO };
const LABELS = `/repos/${BRIEF_REPO}/issues/2/labels`;

test("production reads its repo's issues, adds a label, and takes one back", async () => {
  for (const [method, path] of [["GET", `/repos/${BRIEF_REPO}/issues?state=open&per_page=100`], ["GET", `/repos/${BRIEF_REPO}/issues/2`], ["POST", LABELS], ["DELETE", `${LABELS}/bug`]] as const) {
    assert.deepEqual(await tryGitHub(GITHUB, method, path), { url: `https://api.github.com${path}`, auth: "Bearer made-up-github-token", redirect: "error" }, `${method} ${path}`);
  }
});

test("production asks GitHub for nothing else: no other repo, no comment, no close, no label made", async () => {
  const at = `/repos/${BRIEF_REPO}`;
  for (const [method, path] of [
    ["GET", "/repos/vercel/eve/issues?state=open"], ["POST", "/repos/vercel/eve/issues/2/labels"], ["POST", "/repos/vercel/eve/issues/2/comments"],
    ["POST", `${at}/issues/2/comments`], ["PATCH", `${at}/issues/2`], ["POST", `${at}/labels`], ["POST", `${at}/issues`], ["DELETE", at], ["GET", "/user/repos"],
    ["POST", `${at}/../eve/issues/2/labels`], ["POST", `/repos/${BRIEF_REPO}-2/issues/2/labels`], ["DELETE", `${LABELS}/..`], ["DELETE", LABELS],
  ] as const) {
    assert.equal(await tryGitHub(GITHUB, method, path), null, `${method} ${path}`);
  }
  assert.equal(await tryGitHub({ VERCEL_ENV: "production", LINES_REPO: BRIEF_REPO }, "POST", LABELS), null, "no token");
  // A stand-in is held to the same short list, so a proof cannot pass on a call production would refuse.
  for (const [method, path] of [["POST", `${at}/issues/2/comments`], ["PATCH", `${at}/issues/2`], ["POST", `${at}/labels`], ["POST", `${at}/issues/../labels`]] as const) {
    assert.equal(await tryGitHub({ LINES_SPIKE: "1", GITHUB_API_BASE_URL: "http://127.0.0.1:4998" }, method, path), null, `on a stand-in, ${method} ${path}`);
  }
});

test("a spike, a preview, and eve dev reach no GitHub, and a stand-in never gets the token", async () => {
  for (const extra of [{ LINES_SPIKE: "1" }, { LINES_DECISION_MODEL: "mock" }, { VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined }]) {
    assert.equal(await tryGitHub({ ...GITHUB, ...extra }, "POST", LABELS), null, JSON.stringify(extra));
    assert.equal(await tryGitHub({ ...GITHUB, ...extra, GITHUB_API_BASE_URL: "https://example.com" }, "POST", LABELS), null, "a stand-in elsewhere");
    const local = await tryGitHub({ ...GITHUB, ...extra, GITHUB_API_BASE_URL: "http://127.0.0.1:4998" }, "POST", LABELS);
    assert.deepEqual([local?.url, local?.auth], [`http://127.0.0.1:4998${LABELS}`, "Bearer stand-in"]);
  }
  assert.equal(await tryGitHub({ ...GITHUB, GITHUB_API_BASE_URL: "http://127.0.0.1:4998" }, "POST", LABELS), null, "production, with a stand-in named");
  assert.equal(gitHubIsOpen({ LINES_SPIKE: "1" }), false);
});

test("with its channel or its repo unset, or not an id, production reaches nothing there, and says which", async () => {
  const why = async (run: () => unknown) => {
    try {
      await run();
    } catch (error) {
      assert.ok(error instanceof OutsideRefusedError);
      return error.message;
    }
    return "let through";
  };
  const never = (async () => assert.fail("a call went out")) as unknown as typeof fetch;
  const post = (env: Env) => why(() => slackFetch(() => env, never)("https://slack.com/api/chat.postMessage", { method: "POST", body: new URLSearchParams({ channel: env.LINES_BRIEF_CHANNEL ?? "" }) }));
  for (const LINES_BRIEF_CHANNEL of [undefined, "", "lines-brief", "#lines-brief", "D0SOMEONE", "U0SOMEONE"]) {
    assert.equal(briefChannel({ LINES_BRIEF_CHANNEL }), null, String(LINES_BRIEF_CHANNEL));
    assert.match(await post({ ...PRODUCTION, LINES_BRIEF_CHANNEL }), /LINES_BRIEF_CHANNEL is not set to a channel's id/);
  }
  for (const LINES_REPO of [undefined, "", "sandbox", "made-up/sandbox/..", "../made-up", "https://github.com/made-up/sandbox"]) {
    assert.equal(briefRepo({ LINES_REPO }), null, String(LINES_REPO));
    assert.match(await why(() => callGitHub("POST", LABELS, {}, { ...GITHUB, LINES_REPO }, never)), /LINES_REPO is not set to a repo/);
    assert.match(await why(() => issueAt(`${BRIEF_REPO}#2`, { ...GITHUB, LINES_REPO })), /LINES_REPO is not set to a repo/);
  }
});

test("no one's own workspace, person, or repo is named in the code a stranger runs", () => {
  const brief = new URL("../", import.meta.url);
  const top = readdirSync(brief, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
  const under = ["agent", "mount", "scripts", "test"].flatMap((dir) => readdirSync(new URL(`${dir}/`, brief), { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f.replace(/\\/g, "/")}`));
  const files = [...top, ...under].filter((f) => /\.(ts|mjs|json|sql|md|example)$/.test(f))
    // FIRST-BRIEF.md is one admin's own steps. lines.json says who signed. The mount's README links to this repo.
    .filter((f) => !["FIRST-BRIEF.md", "test/first-brief.test.ts", "lines.json", "agent/lib/brief-rules.generated.ts", "mount/README.md", "test/outside.test.ts"].includes(f));
  assert.ok(files.length > 40);
  // The mount's package names the public copy, lines-app, as its repository and its issues, A5, and export.test holds them: those
  // two links alone, word for word, in those two files.
  const LINES_APP = ["git+https://github.com/nkaustin83/lines-app.git", "https://github.com/nkaustin83/lines-app/issues"];
  // The words for a refused model call send a stranger to the public copy's Money section, dec17-refused-words, and
  // refused.test holds them: that one sentence alone, whole, in those two files.
  const PUBLIC_LINKS: Record<string, readonly string[]> = { "mount/package.json": LINES_APP, "test/export.test.ts": LINES_APP, "agent/lib/refused.ts": [ZDR_REFUSED], "test/refused.test.ts": [ZDR_REFUSED] };
  for (const file of files) {
    const text = (PUBLIC_LINKS[file] ?? []).reduce((left, link) => left.split(`"${link}"`).join('""'), readFileSync(new URL(file, brief), "utf8"));
    assert.doesNotMatch(text, /\b[CUT]0[A-Z0-9]{9}\b|lines-sandbox|nkaustin83|builtbyape|timeZone: "/, file);
  }
});

test("only production is real", () => {
  assert.equal(whyNotReal(PRODUCTION), null);
  assert.notEqual(whyNotReal({}), null);
});

// The door holds only if nothing goes around it.
const AGENT = new URL("../agent/", import.meta.url);
test("the workbench reaches the one repo its rules are in, and reads the Brief's closed issues, and nothing else", async () => {
  const PLACE = { owner: "made-up", repo: "rules", branch: "main" };
  const sha = "a".repeat(40);
  const ask = async (method: string, url: string, { env = { VERCEL_ENV: "production" } as Env, place = PLACE as typeof PLACE | null, issues = "made-up/sandbox" as string | null } = {}) => {
    const sent: string[] = [];
    const door = rulesFetch(() => place, () => issues, () => env, (async (input: string) => (sent.push(String(input)), new Response("{}"))) as unknown as typeof fetch);
    try {
      await door(url, { method, ...(["GET", "HEAD"].includes(method) ? {} : { body: "{}" }) });
    } catch (error) {
      assert.ok(error instanceof OutsideRefusedError, String(error));
      assert.deepEqual(sent, []);
      return false;
    }
    assert.deepEqual(sent, [url], "as it was asked");
    return true;
  };
  const api = "https://api.github.com";
  const repo = `${api}/repos/made-up/rules`;
  const read = [["GET", `${api}/repos/made-up/sandbox`], ["GET", `${api}/repos/made-up/sandbox/issues?state=closed&per_page=100&page=2`]] as const;
  const rules = [["GET", `${repo}/git/ref/heads/main`], ["GET", `${repo}/git/commits/${sha}`], ["GET", `${repo}/git/trees/${sha}?recursive=1`], ["GET", `${repo}/git/blobs/${sha}`], ["POST", `${repo}/git/trees`], ["POST", `${repo}/git/commits`], ["PATCH", `${repo}/git/refs/heads/main`], ["POST", `${repo}/git/refs`], ["POST", `${repo}/pulls`], ["GET", `${repo}/pulls?state=open&per_page=100`], ["GET", `${repo}/installation`], ["POST", `${api}/app/installations/123456/access_tokens`]] as const;
  for (const [method, url] of [...read, ...rules]) {
    assert.equal(await ask(method, url), true, `${method} ${url}`);
    for (const VERCEL_ENV of ["preview", undefined]) assert.equal(await ask(method, url, { env: { VERCEL_ENV } }), false, `${VERCEL_ENV} ${url}`);
    assert.equal(await ask(method, url, { env: { VERCEL_ENV: "production", LINES_SPIKE: "1" } }), false);
  }
  for (const [method, url] of rules.filter(([, url]) => !url.endsWith("/access_tokens"))) assert.equal(await ask(method, url, { place: null }), false, "no repo set");
  // The App's own calls, which the setup page makes before any repo is set, Phase D. In production alone.
  const slack = "https://slack.com/api";
  const setup = [
    ["POST", `${api}/app/installations/123456/access_tokens`], ["POST", `${api}/app-manifests/a1b2c3d4e5/conversions`], ["GET", `${api}/app/installations`], ["GET", `${api}/app/installations?per_page=100`],
    ["GET", `${api}/installation/repositories`], ["GET", `${api}/installation/repositories?per_page=100&page=2`], ["POST", `${slack}/auth.test`],
  ] as const;
  for (const [method, url] of setup) {
    for (const where of [{}, { place: null }, { issues: null }]) assert.equal(await ask(method, url, where), true, `${method} ${url}`);
    for (const VERCEL_ENV of ["preview", undefined]) assert.equal(await ask(method, url, { env: { VERCEL_ENV } }), false, `${VERCEL_ENV} ${url}`);
  }
  // And their neighbours: another method, another path, a query, another host, and Slack's other methods.
  for (const [method, url] of [
    ["GET", `${api}/app-manifests/a1b2c3d4e5/conversions`], ["POST", `${api}/app-manifests/a1b2/c3/conversions`], ["POST", `${api}/app-manifests/a1b2c3d4e5/conversions?x=1`], ["DELETE", `${api}/app/installations`], ["GET", `${api}/app/installations?per_page=100&x=1`],
    ["GET", `${api}/app/installations/123456`], ["POST", `${api}/installation/repositories`], ["GET", `${api}/installation/repositories?visibility=all`], ["GET", `${api}/user/installations`],
    ["GET", `${slack}/auth.test`], ["POST", `${slack}/conversations.list?types=public_channel%2Cprivate_channel&exclude_archived=true&limit=200`], ["GET", `${slack}/conversations.list`],
    // The channel list the setup page once read, C12: the owner's claim picks the Brief's channel now, so it is shut.
    ["GET", `${slack}/conversations.list?types=public_channel%2Cprivate_channel&exclude_archived=true&limit=200`], ["GET", `${slack}/conversations.list?types=public_channel%2Cprivate_channel&exclude_archived=true&limit=200&cursor=dGVhbTpDMDYxRkE1UEI%3D`],
    ["GET", `${slack}/conversations.history?channel=C0OTHERPLACE`], ["POST", `${slack}/chat.postMessage`], ["GET", `${slack}/users.list`], ["POST", "https://slack.com.evil.example/api/auth.test"], ["POST", "http://slack.com/api/auth.test"],
  ] as const) assert.equal(await ask(method, url), false, `${method} ${url}`);
  for (const [method, url] of read) assert.equal(await ask(method, url, { issues: null }), false, "no issues to read");
  assert.equal(await ask("GET", `${api}/repos/null`, { issues: null }), false, "nor a repo by the name of none");
  for (const method of ["POST", "PATCH", "DELETE"]) for (const [, url] of read) assert.equal(await ask(method, url), false, `${method} ${url}`);
  // The open pull requests are read by that one question: no other query, no one pull request, no merge, and no other repo's.
  for (const [method, url] of [
    ...["", "?state=closed&per_page=100", "?state=all&per_page=100", "?state=open", "?per_page=100", "?per_page=100&state=open", "?state=open&per_page=100&page=2", "?state=open&per_page=100&head=made-up:x", "?state=open&per_page=1000", "/1", "/1/files", "/comments"].map((more) => ["GET", `${repo}/pulls${more}`] as const),
    ["POST", `${repo}/pulls?state=open&per_page=100`], ["PATCH", `${repo}/pulls/1`], ["PUT", `${repo}/pulls/1/merge`], ["DELETE", `${repo}/pulls?state=open&per_page=100`],
    ...["made-up/sandbox", "made-up/other", "made-up/rules-2"].map((name) => ["GET", `${api}/repos/${name}/pulls?state=open&per_page=100`] as const),
  ] as const) assert.equal(await ask(method, url), false, `${method} ${url}`);
  for (const [method, url] of [["GET", `${api}/repos/made-up/other/git/ref/heads/main`], ["GET", `${api}/repos/made-up/rules-2/git/ref/heads/main`], ["PATCH", `${repo}/git/refs/heads/other`], ["DELETE", `${repo}/git/refs/heads/main`], ["DELETE", repo], ["PUT", `${repo}/contents/x`], ["GET", `${repo}/../other/git/ref/heads/main`], ["GET", `${api}/user`], ["POST", "https://github.com/login/oauth/access_token"], ["POST", `${api}/repos/made-up/sandbox/issues`], ["GET", `${api}/repos/made-up/sandbox-2`], ["GET", `${api}/repos/made-up/sandbox/issues?state=open&per_page=100&page=2`], ["GET", `${api}/repos/null`], ["POST", `${repo}/actions/workflows/1/dispatches`], ["GET", "https://api.github.com.evil.example/user"], ["GET", "http://api.github.com/user"],
    // The App's two calls, and their neighbours: another repo's installation, the token by GET, a number that is not one, the
    // installation itself, every installation, another host, a query, and the App's other doors.
    ["GET", `${api}/repos/made-up/other/installation`], ["GET", `${api}/repos/made-up/sandbox/installation`], ["POST", `${repo}/installation`], ["DELETE", `${repo}/installation`],
    ["GET", `${api}/app/installations/123456/access_tokens`], ["PUT", `${api}/app/installations/123456/access_tokens`], ["POST", `${api}/app/installations/abc/access_tokens`], ["POST", `${api}/app/installations/123456`], ["DELETE", `${api}/app/installations/123456`],
    ["POST", `${api}/app/installations/123456/access_tokens/extra`], ["POST", `${api}/app/installations/123456/access_tokens?repositories=other`], ["POST", "https://api.github.com.evil.example/app/installations/123456/access_tokens"], ["POST", "http://api.github.com/app/installations/123456/access_tokens"],
    ["GET", `${api}/app`], ["POST", `${api}/installation/token`]] as const) assert.equal(await ask(method, url), false, `${method} ${url}`);
});

test("one with no GitHub reads the cases repo's closed issues by GitHub's search and its cursor, with no sign-in, and by nothing near them", async () => {
  const CASES = "made-up/cases.repo-1";
  const api = "https://api.github.com";
  type Sent = { url: string; method: string; auth: string | null; redirect: string };
  const through = async (url: string, { method = "GET", headers = {}, issues = CASES, env = { VERCEL_ENV: "production" } }: { method?: string; headers?: Record<string, string>; issues?: string | null; env?: Env } = {}): Promise<Sent | null> => {
    const sent: Sent[] = [];
    const door = rulesFetch(() => ({ owner: "made-up", repo: "rules", branch: "main" }), () => issues, () => env, (async (to: string, how?: RequestInit) => {
      const request = new Request(to, how);
      sent.push({ url: to, method: request.method, auth: request.headers.get("authorization"), redirect: request.redirect });
      return new Response("{}");
    }) as unknown as typeof fetch);
    try {
      await door(url, { method, headers: { accept: "application/vnd.github+json", ...headers }, ...(["GET", "HEAD"].includes(method) ? {} : { body: "{}" }) });
    } catch (error) {
      assert.ok(error instanceof OutsideRefusedError, String(error));
      assert.deepEqual(sent, []);
      return null;
    }
    return sent[0]!;
  };
  const search = (q: string, tail = "&sort=created&order=desc&per_page=100&page=1") => `${api}/search/issues?q=${encodeURIComponent(q)}${tail}`;
  const words = `repo:${CASES} is:issue is:closed`;
  const page = (n: string | number) => search(words, `&sort=created&order=desc&per_page=100&page=${n}`);
  const list = `${api}/repos/${CASES}/issues?state=closed&per_page=100`;
  const cursor = "Y3Vyc29yOnYyOpLPAAABk1_-QqjOvN%2F3%2Bg%3D%3D";
  // The address the race asks, letter for letter.
  assert.equal(page(1), "https://api.github.com/search/issues?q=repo%3Amade-up%2Fcases.repo-1%20is%3Aissue%20is%3Aclosed&sort=created&order=desc&per_page=100&page=1");
  const open = [...Array.from({ length: 10 }, (_, i) => page(i + 1)), `${list}&after=${cursor}`];
  for (const url of open) {
    assert.deepEqual(await through(url), { url, method: "GET", auth: null, redirect: "error" }, url);
    // Never with a sign-in, whosever it is; by no other method; of no other repo, and of none; and off production not at all.
    for (const authorization of ["Bearer made-up", "token made-up", "Basic bWFkZS11cA==", ""]) assert.equal(await through(url, { headers: { authorization } }), null, `${url} signed`);
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) assert.equal(await through(url, { method }), null, `${method} ${url}`);
    for (const issues of [null, "made-up/other", "made-up/cases.repo-10", "", "null"]) assert.equal(await through(url, { issues }), null, `${url} for ${issues}`);
    for (const env of [{ VERCEL_ENV: "preview" }, {}, { VERCEL_ENV: "production", LINES_SPIKE: "1" }]) assert.equal(await through(url, { env }), null);
  }
  for (const shut of [
    // Past what search answers, and what is no page.
    ...[0, 11, 100, "01", "1&page=2", "1&x=1", "", "1#x", "-1", "1.5", "%31"].map(page),
    // Another repo, a second word, one fewer, another order, and the same words written another way.
    ...["repo:made-up/other is:issue is:closed", `repo:${CASES} repo:made-up/other is:issue is:closed`, `${words} label:bug`, `${words} a word`, ` ${words}`, `${words} `, `repo:${CASES} is:issue`, `repo:${CASES} is:closed is:issue`, `repo:${CASES} is:pr is:closed`, `repo:${CASES} is:issue is:open`, `repo:${CASES}`, "is:issue is:closed", "", "user:made-up is:issue is:closed", `${words} OR repo:made-up/other`].map((q) => search(q)),
    page(1).replaceAll("%20", "+"), page(1).replaceAll("%3A", ":"), page(1).replace("%2F", "/"), page(1).replace("is%3Aissue", "IS%3Aissue"),
    search(words, ""), search(words, "&sort=updated&order=desc&per_page=100&page=1"), search(words, "&sort=created&order=asc&per_page=100&page=1"), search(words, "&sort=created&order=desc&per_page=50&page=1"), search(words, "&page=1&sort=created&order=desc&per_page=100"), search(words, "&sort=created&order=desc&per_page=100&page=1&q=repo%3Amade-up%2Fother"),
    ...["code", "commits", "repositories", "users", "issues/"].map((what) => page(1).replace("/search/issues", `/search/${what}`)), page(1).replace("api.github.com", "api.github.com.evil.example"), page(1).replace("https:", "http:"),
    // The cursor: none, too long, what a cursor is not, one more of anything, and another repo's.
    ...["", "a".repeat(201), "abc=", "abc%26page%3D2", "abc%20d", "abc%00", "abc&page=2", "abc&state=open", "abc&after=def", "abc#x", "../x"].map((after) => `${list}&after=${after}`), `${list}&page=2&after=${cursor}`, `${list}&before=${cursor}`, `${api}/repos/${CASES}/issues?state=open&per_page=100&after=${cursor}`, `${api}/repos/${CASES}/issues?per_page=100&after=${cursor}`, `${api}/repos/${CASES}/pulls?state=closed&per_page=100&after=${cursor}`, `${api}/repos/made-up/other/issues?state=closed&per_page=100&after=${cursor}`,
  ]) assert.equal(await through(shut), null, shut);
  // A cases repo whose name is not one gives no search, whatever it holds.
  for (const issues of ["made-up/cases is:open", "made-up", "a/b/c", "made-up/cases repo:made-up/other"]) assert.equal(await through(`${api}/search/issues?q=${encodeURIComponent(`repo:${issues} is:issue is:closed`)}&sort=created&order=desc&per_page=100&page=1`, { issues }), null, issues);
  // And the list by its pages is as it was, with a sign-in and without.
  for (const headers of [{}, { authorization: "Bearer made-up" }] as Record<string, string>[]) assert.equal((await through(`${list}&page=2`, { headers }))?.url, `${list}&page=2`);
});

test("a call the door sends on can still be stopped by whoever asked, after memory is cleared while it waits", async () => {
  setFlagsFromString("--expose_gc");
  const clear = runInNewContext("gc") as () => void;
  const WORDS = JSON.stringify({ query: "query($owner: String!, $name: String!) { repository(owner: $owner, name: $name, followRenames: false) { isPrivate i12: issue(number: 12) { number title body } } }", variables: { owner: "made-up", name: "cases" } });
  const calls: Record<string, readonly [string, RequestInit]> = {
    "a question of issues by number": ["https://api.github.com/graphql", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer theirs" }, body: WORDS }],
    "a search with no sign-in": [`https://api.github.com/search/issues?q=${encodeURIComponent("repo:made-up/cases is:issue is:closed")}&sort=created&order=desc&per_page=100&page=1`, {}],
    "a page of the list": ["https://api.github.com/repos/made-up/cases/issues?state=closed&per_page=100&page=1", {}],
  };
  for (const [name, [url, how]] of Object.entries(calls)) {
    let sent = false;
    let stopped = false;
    const door = rulesFetch(() => null, () => "made-up/cases", () => PRODUCTION, ((_: unknown, init?: RequestInit) => {
      sent = true;
      return new Promise((_yes, no) => init?.signal?.addEventListener("abort", () => ((stopped = true), no(new Error("stopped")))));
    }) as unknown as typeof fetch);
    const stop = new AbortController();
    const call = door(url, { ...how, signal: stop.signal }).catch(() => null);
    for (let i = 0; i < 5; i++) {
      await new Promise((go) => setTimeout(go, 5));
      clear();
    }
    assert.equal(sent, true, `${name}: it went out`);
    assert.equal(stopped, false, `${name}: nothing stopped it yet`);
    stop.abort();
    assert.equal(stopped, true, `${name}: it stops when its asker says so`);
    await call;
  }
});

test("the door lets one question of GitHub's GraphQL through: the words of the cases repo's issues, by number, with the person's sign-in", async () => {
  const PLACE = { owner: "made-up", repo: "rules", branch: "main" };
  const CASES = "made-up/cases";
  type Sent = { url: string; method: string; auth: string | null; body: string };
  const through = async (input: string | Request, init?: RequestInit, more: { issues?: string | null; env?: Env; place?: typeof PLACE | null } = {}): Promise<Sent | null> => {
    const sent: Sent[] = [];
    const send = (async (url: RequestInfo | URL, how?: RequestInit) => {
      const request = new Request(url, how);
      sent.push({ url: request.url, method: request.method, auth: request.headers.get("authorization"), body: await request.text() });
      return Response.json({ data: { repository: { isPrivate: false, i12: { number: 12, title: "Made-up title", body: "Made-up body" } } } });
    }) as typeof fetch;
    const door = rulesFetch(() => (more.place === undefined ? PLACE : more.place), () => (more.issues === undefined ? CASES : more.issues), () => more.env ?? PRODUCTION, send);
    try {
      await door(input, init);
    } catch (error) {
      assert.ok(error instanceof OutsideRefusedError, String(error));
      assert.deepEqual(sent, [], "a refused call still went out");
      return null;
    }
    return sent[0]!;
  };

  // The real reader, through the door: what it asks is what the door knows, for one issue, and for 250, a hundred at a time.
  const { issuesByNumber } = await import("@eve-lines/race");
  const bodies: string[] = [];
  const real = rulesFetch(() => PLACE, () => CASES, () => PRODUCTION, (async (_: unknown, how?: RequestInit) => {
    bodies.push(String(how!.body));
    const asked = [...String(how!.body).matchAll(/number: (\d+)/g)].map((m) => Number(m[1]));
    return Response.json({ data: { repository: { isPrivate: false, ...Object.fromEntries(asked.map((n) => [`i${n}`, { number: n, title: "Made-up title", body: null }])) } } });
  }) as typeof fetch);
  const { from, words } = await issuesByNumber([`${CASES}#12`], { token: "theirs", send: real });
  assert.deepEqual([from, [...words]], ["public", [[`${CASES}#12`, { title: "Made-up title", body: "" }]]]);
  await issuesByNumber(Array.from({ length: 250 }, (_, i) => `${CASES}#${i + 1}`), { token: "theirs", send: real });
  assert.equal(bodies.length, 4);
  // Where GitHub refuses that question, the reader reads the closed list instead, by the GETs the door already knew.
  const gets: string[] = [];
  const refusing = rulesFetch(() => PLACE, () => CASES, () => PRODUCTION, (async (to: string, how?: RequestInit) => {
    if (how?.method === "POST") return new Response("", { status: 403 });
    gets.push(String(to));
    return Response.json(String(to).endsWith(CASES) ? { private: false } : String(to).endsWith("page=1") ? [{ number: 12, title: "Made-up title", body: null, labels: [] }] : []);
  }) as unknown as typeof fetch);
  assert.deepEqual([...(await issuesByNumber([`${CASES}#12`], { token: "theirs", send: refusing })).words], [[`${CASES}#12`, { title: "Made-up title", body: "" }]]);
  assert.equal(gets[0], `https://api.github.com/repos/${CASES}`);
  assert.ok(gets.length > 1 && gets.slice(1).every((to, i) => to === `https://api.github.com/repos/${CASES}/issues?state=closed&per_page=100&page=${i + 1}`), gets.join());
  // One GitHub never answers is stopped when the reader gives up on it, and the list is read all the same.
  let stopped = false;
  const hanging = rulesFetch(() => PLACE, () => CASES, () => PRODUCTION, ((to: string, how?: RequestInit) =>
    how?.method === "POST"
      ? new Promise((_, no) => how.signal?.addEventListener("abort", () => ((stopped = true), no(new Error("stopped")))))
      : Promise.resolve(Response.json(String(to).endsWith(CASES) ? { private: false } : String(to).endsWith("page=1") ? [{ number: 12, title: "Made-up title", body: null, labels: [] }] : []))) as unknown as typeof fetch);
  assert.equal((await issuesByNumber([`${CASES}#12`], { token: "theirs", send: hanging }, { question: 20 })).words.size, 1);
  assert.equal(stopped, true, "the door passes the stop on");
  const good = JSON.parse(bodies[0]!) as { query: string; variables: { owner: string; name: string } };

  const url = "https://api.github.com/graphql";
  const ask = (body: unknown, more: { method?: string; url?: string; auth?: string | null } = {}) =>
    [more.url ?? url, { method: more.method ?? "POST", headers: { "content-type": "application/json", ...(more.auth === null ? {} : { authorization: more.auth ?? "Bearer theirs" }) }, body: typeof body === "string" ? body : JSON.stringify(body) }] as const;
  const got = await through(...ask(good));
  assert.deepEqual([got?.url, got?.method, got?.auth, JSON.parse(got!.body)], [url, "POST", "Bearer theirs", good], "as it was asked, with their own sign-in");
  assert.ok(await through(new Request(...ask(good))), "and as a Request of its own");

  const { query, variables } = good;
  const refused: Record<string, readonly [string, RequestInit]> = {
    "a mutation": ask({ query: 'mutation { addComment(input: {subjectId: "x", body: "y"}) { clientMutationId } }', variables }),
    "a mutation after the question": ask({ query: `${query} mutation M { deleteIssue(input: {issueId: "x"}) { clientMutationId } }`, variables }),
    "another field of an issue": ask({ query: query.replace("title body", "title body author { login }"), variables }),
    "another field of the repo": ask({ query: query.replace("isPrivate", "isPrivate viewerPermission"), variables }),
    "another question": ask({ query: "query { viewer { login email } }", variables }),
    "the question with a comment in it": ask({ query: `${query} # more`, variables }),
    "a number under another's name": ask({ query: query.replace("i12:", "i13:"), variables }),
    "no issue at all": ask({ query: query.replace(/i12:.*?\} /, ""), variables }),
    "more than a hundred": ask({ query: query.replace(/i12: .*?body \}/, Array.from({ length: 101 }, (_, i) => `i${i + 1}: issue(number: ${i + 1}) { number title body }`).join(" ")), variables }),
    "a renamed repo followed": ask({ query: query.replace("followRenames: false", "followRenames: true"), variables }),
    "another repo": ask({ query, variables: { owner: "made-up", name: "other" } }),
    "another owner": ask({ query, variables: { owner: "someone", name: "cases" } }),
    "the rules repo": ask({ query, variables: { owner: "made-up", name: "rules" } }),
    "a variable more": ask({ query, variables: { ...variables, also: "x" } }),
    "a name for the operation": ask({ query, variables, operationName: "M" }),
    "a list of questions": ask([good, good]),
    "not JSON": ask("query"),
    "no sign-in": ask(good, { auth: null }),
    "a sign-in that is no one's": ask(good, { auth: "Bearer " }),
    "a PUT": ask(good, { method: "PUT" }),
    "a query on its address": ask(good, { url: `${url}?x=1` }),
    "another host": ask(good, { url: "https://api.github.com.evil.example/graphql" }),
    "plain http": ask(good, { url: "http://api.github.com/graphql" }),
  };
  for (const [what, [to, how]] of Object.entries(refused)) for (const place of [PLACE, null]) assert.equal(await through(to, how, { place }), null, what);
  // A body that says one thing twice: what goes out is what was checked, never the text as it came.
  const twice = bodies[0]!.replace('"variables":', '"variables":{"owner":"someone","name":"else"},"variables":');
  assert.deepEqual(JSON.parse((await through(...ask(twice)))!.body), good);
  assert.doesNotMatch((await through(...ask(twice)))!.body, /someone/);
  // No cases repo set, and anywhere but production: nothing.
  assert.equal(await through(...ask(good), { issues: null }), null);
  for (const env of [{ ...PRODUCTION, VERCEL_ENV: "preview" }, { ...PRODUCTION, VERCEL_ENV: undefined }, { ...PRODUCTION, LINES_SPIKE: "1" }]) assert.equal(await through(...ask(good), { env }), null);
  // The Brief's own way to GitHub never asks it.
  await assert.rejects(callGitHub("POST", "/graphql", good, { ...PRODUCTION, GITHUB_SANDBOX_TOKEN: "made-up" }, (async () => assert.fail("it went out")) as unknown as typeof fetch), OutsideRefusedError);
});

test("what the workbench is handed for Phase H: each by its name, GitHub by the door, and the rules this build holds as the list has them", () => {
  const text = readFileSync(new URL("channels/lines.ts", AGENT), "utf8");
  for (const name of ["casesOfRace", "raceCases", "linesToSign", "lineToSign", "missedYesesOf"]) assert.match(text, new RegExp(`const kit = \\{[\\s\\S]*\\b${name}\\b[\\s\\S]*\\n\\};`), name);
  assert.match(text, /\n  running: \(\) => \(\{ ruleFiles, briefRules, briefLines \}\),\n/);
  assert.match(text, /import \{ briefLines, briefRules, ruleFiles, rulesOwner \} from "\.\.\/lib\/brief-rules\.generated\.ts";/);
  assert.match(text, /const rules = \{ buildHolds, convert, giveYes, ownerChange, saveDraft, /);
});

test("nothing in the agent goes around the door", () => {
  const files = readdirSync(AGENT, { recursive: true, encoding: "utf8" }).map((f) => f.replace(/\\/g, "/")).filter((f) => f.endsWith(".ts") && f !== "lib/outside.ts");
  assert.ok(files.length > 8, "the agent's files were found");
  for (const file of files) {
    let text = readFileSync(new URL(file, AGENT), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    // One link a person opens, never a call: Slack's page that makes the app from its manifest, D5. That file, that link, once.
    if (file === "lib/slack-link.ts") {
      const link = "`https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(slackManifest(address)))}`";
      assert.equal(text.split(link).length, 2, "the link, once");
      text = text.replace(link, "");
    }
    assert.doesNotMatch(text, /(?<![.\w])fetch\(|api\.github\.com|slack\.com|SLACK_API_BASE_URL|GITHUB_TOKEN|GITHUB_SANDBOX_TOKEN|GITHUB_API_BASE_URL|octokit|node:https?\b|response_?url/i, file);
    for (const call of text.matchAll(/\b(?:callSlackApi|slackChannel)\(\{/g)) {
      assert.match(text.slice(call.index, call.index + 400), /api: \{ fetch: slackFetch\(\) \}/, `${file} calls Slack around the door`);
    }
    // The workbench's rules, and its races, take their way to GitHub from the door, and a race calls a model in production alone.
    if (/\bhostedRoutes\(/.test(text)) {
      // The one door is made beside the sign-in both channels share, and nothing here makes another, or takes one from elsewhere.
      assert.match(text, /import \{[^}]*\bdoor\b[^}]*\} from "\.\.\/lib\/sign-in";/, file);
      assert.doesNotMatch(text, /\b(?:const|let|var|function) door\b/, file);
      const made = readFileSync(new URL("lib/sign-in.ts", AGENT), "utf8");
      assert.match(made, /^export const door = rulesFetch\(/m);
      assert.match(made, /^export const outside = \{ env, auth, send: door \};$/m);
      for (const name of ["githubRepo", "race\\.closedIssues", "race\\.issuesByNumber"]) for (const call of text.matchAll(new RegExp(`(?<!typeof )\\b${name}\\([^)]*`, "g"))) assert.match(call[0], /send: door/, `${file} calls GitHub around the door`);
      assert.match(text, /\bask: whyNotReal\(process\.env\) === null \? race\.gatewayAsk\(\) : null,/, `${file} lets a race call a model somewhere else`);
      assert.equal([...text.matchAll(/gatewayAsk/g)].length, 1, file);
    }
  }
});

// C12 break 5, copy 2, Dec 17: with no channel kept, the owner's claim was answered through a door that let nothing out, so
// a stranger heard nothing, right code or wrong. While no channel is kept, the door lets one call through: chat.postEphemeral,
// to the channel of the mention being answered. Once one is kept, it is as before.
const HERE = "C0ANSWER01";
const NO_CHANNEL_YET: Env = { VERCEL_ENV: "production", SLACK_BOT_TOKEN: "made-up-token", LINES_REPO: BRIEF_REPO };

/** One call through a door answering a mention in `answering`: what got out, or null when it was refused. */
async function answerCall(env: Env, answering: string | undefined, method: string, fields: Record<string, string>, as: "form" | "json" = "json") {
  const sent: string[] = [];
  const send = (async (input: RequestInfo | URL, init?: RequestInit) => (sent.push(new Request(input, init).url), Response.json({ ok: true }))) as typeof fetch;
  const body = as === "json" ? JSON.stringify(fields) : new URLSearchParams(fields).toString();
  try {
    await slackFetch(() => env, send, answering)(`https://slack.com/api/${method}`, { method: "POST", headers: { "content-type": as === "json" ? "application/json" : "application/x-www-form-urlencoded" }, body });
  } catch (error) {
    if (!(error instanceof OutsideRefusedError)) throw error;
    assert.equal(sent.length, 0, "a refused call still went out");
    assert.match(error.message, /LINES_BRIEF_CHANNEL is not set to a channel's id|names a channel that is not the Brief's/);
    return null;
  }
  return sent;
}

test("with no channel kept, the door lets out one answer, shown to one person, in the channel of the mention, and nothing else", async () => {
  for (const as of ["json", "form"] as const) assert.deepEqual(await answerCall(NO_CHANNEL_YET, HERE, "chat.postEphemeral", { channel: HERE, user: "U0SOMEONE1", text: "x" }, as), ["https://slack.com/api/chat.postEphemeral"], as);
  for (const [method, fields] of [
    ["chat.postEphemeral", { channel: "C0OTHERPLACE", user: "U0SOMEONE1", text: "x" }],
    ["chat.postEphemeral", { user: "U0SOMEONE1", text: "x" }],
    ["chat.postMessage", { channel: HERE, text: "x" }],
    ["chat.update", { channel: HERE, ts: "1.2", text: "x" }],
    ["conversations.info", { channel: HERE }],
    ["assistant.threads.setStatus", { channel_id: HERE, thread_ts: "1.2", status: "x" }],
    ["agents.sessions.setStatus", { channel_id: HERE, thread_ts: "1.2", status: "active" }],
    ["users.list", {}],
  ] as const) assert.equal(await answerCall(NO_CHANNEL_YET, HERE, method, fields), null, `${method} ${JSON.stringify(fields)}`);
  // Answering nothing, or a DM or a person, lets nothing out.
  for (const answering of [undefined, "", "D0DIRECT01", "U0SOMEONE1"]) assert.equal(await answerCall(NO_CHANNEL_YET, answering, "chat.postEphemeral", { channel: answering ?? HERE, user: "U0SOMEONE1", text: "x" }), null, String(answering));
  // Off production, a stand-in or nothing, as for every other call.
  assert.equal(await answerCall({ ...NO_CHANNEL_YET, VERCEL_ENV: "preview" }, HERE, "chat.postEphemeral", { channel: HERE, user: "U0SOMEONE1", text: "x" }).catch(() => null), null);
});

test("with a channel kept, as Nate's copy keeps it on Vercel, the door is as before: the answer goes to that channel alone", async () => {
  assert.equal(await answerCall(PRODUCTION, HERE, "chat.postEphemeral", { channel: HERE, user: "U0SOMEONE1", text: "x" }), null);
  assert.deepEqual(await answerCall(PRODUCTION, HERE, "chat.postEphemeral", { channel: BRIEF_CHANNEL, user: "U0SOMEONE1", text: "x" }), ["https://slack.com/api/chat.postEphemeral"]);
  assert.deepEqual(await answerCall(PRODUCTION, undefined, "chat.postMessage", { channel: BRIEF_CHANNEL, text: "x" }), ["https://slack.com/api/chat.postMessage"]);
});

test("a stranger's claim with no channel kept is answered where it was typed: a wrong code told so, a right one kept and told", async () => {
  const CODE = "042917";
  const NOW = Date.parse("2026-12-17T14:53:46.000Z");
  const env: Record<string, string | undefined> = { ...NO_CHANNEL_YET, LINES_OWNER_CLAIM: JSON.stringify({ hash: codeHash(CODE), until: new Date(NOW + 30 * 60_000).toISOString() }) };
  const posts: { url: string; auth: string | null; body: Record<string, string> }[] = [];
  const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const r = new Request(input, init);
    posts.push({ url: r.url, auth: r.headers.get("authorization"), body: JSON.parse(await r.text()) });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const claim = (text: string) =>
    answerClaim({ text, principalId: "slack:T0MADEUP:U0STRANGER", isBot: false, channelId: HERE, briefChannel: briefChannel(env), mayPick: true, owner: env.LINES_OWNER, kept: env.LINES_OWNER_CLAIM, now: NOW });
  const keep = async (name: string, value: string) => void (env[name] = value);
  const tell = async (say: string) => answerTo(HERE, () => env, send)({ channel: HERE, user: "U0STRANGER", text: say });

  const wrong = claim("<@U0LINES> 111111");
  assert.equal(wrong.kind, "refused");
  await keepClaim(wrong, keep);
  await tell(wrong.kind === "refused" ? wrong.say : "");
  assert.deepEqual(posts.splice(0), [{ url: "https://slack.com/api/chat.postEphemeral", auth: "Bearer made-up-token", body: { channel: HERE, user: "U0STRANGER", text: SAY_WRONG } }]);
  assert.equal(env.LINES_BRIEF_CHANNEL, undefined, "a wrong code keeps no channel");

  const right = claim(`<@U0LINES> ${CODE}`);
  assert.equal(right.kind, "owner");
  await keepClaim(right, keep);
  await tell(right.kind === "owner" ? right.say : "");
  assert.deepEqual(posts.splice(0).map((p) => p.body), [{ channel: HERE, user: "U0STRANGER", text: SAY_OWNER_HERE }]);
  assert.equal(env.LINES_BRIEF_CHANNEL, HERE);
  assert.equal(env.LINES_OWNER, "slack:T0MADEUP:U0STRANGER");
  assert.equal(env.LINES_OWNER_CLAIM, "");
  // Now the channel is kept, and the door is as before: that channel alone.
  assert.equal(await answerCall(env, "C0OTHERPLACE", "chat.postEphemeral", { channel: "C0OTHERPLACE", user: "U0STRANGER", text: "x" }), null);
  assert.deepEqual(await answerCall(env, undefined, "chat.postMessage", { channel: HERE, text: "x" }), ["https://slack.com/api/chat.postMessage"]);
});

test("the claim's answer says so when Slack refuses it, or when there is no token", async () => {
  const no = (async () => Response.json({ ok: false, error: "not_in_channel" })) as unknown as typeof fetch;
  await assert.rejects(answerTo(HERE, () => NO_CHANNEL_YET, no)({ channel: HERE, user: "U0STRANGER", text: "x" }), /not_in_channel/);
  const never = (async () => assert.fail("a call went out")) as unknown as typeof fetch;
  await assert.rejects(answerTo(HERE, () => ({ ...NO_CHANNEL_YET, SLACK_BOT_TOKEN: "" }), never)({ channel: HERE, user: "U0STRANGER", text: "x" }), /SLACK_BOT_TOKEN/);
});
