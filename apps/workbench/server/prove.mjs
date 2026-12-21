#!/usr/bin/env node
// A stranger's walk through the hosted workbench, with no GitHub and no browser: node apps/workbench/server/prove.mjs.
// It serves this Lines' own routes on this machine and walks them as a browser would: signs in, keeps the cookies, converts a
// rule, and looks for the commit. The sign-in is Better Auth itself, over a Postgres in memory. GitHub is a stand-in at both
// ends, its sign-in and its repo, so nothing leaves this machine. It needs only the root's packages, so it runs in a fresh clone,
// with none of the base. Exit 1 when any step is not as it should be.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import { convert, giveYes } from "../../../packages/rules/src/index.ts";
import { githubRepo } from "../../../packages/rules/src/github.ts";
import { standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { hostedRoutes, RULES } from "./hosted.ts";
import { PEOPLE } from "./people.ts";
import { madeUpAuth, madeUpGitHub, TOKEN, CLIENT_SECRET } from "./made-up-auth.mjs";
import { ROUTES, signInOptions } from "./sign-in.ts";

const OWNER = "a-stranger";
const root = new URL("../../../", import.meta.url);
// The ruleset as a stranger's clone has it, theirs from the moment lines init names them.
const files = { "config/owner.json": JSON.stringify({ github: OWNER }) };
for (const e of readdirSync(new URL("rules/", root), { recursive: true, withFileTypes: true })) {
  if (!e.isFile() || !e.name.endsWith(".json")) continue;
  const path = `rules/${`${e.parentPath}/${e.name}`.replaceAll("\\", "/").split("/rules/").at(-1)}`;
  files[path] = readFileSync(new URL(path, root), "utf8");
}
const gitHub = standInGitHub(files, { token: TOKEN, owner: OWNER, repo: "lines" });

/** A package by its name, from the root's own packages, where agents/brief and packages/lane have them, or the workbench's. */
const from = async (name) => {
  for (const at of ["agents/brief", "packages/lane", "apps/workbench"]) {
    try {
      return await import(pathToFileURL(createRequire(new URL(`${at}/package.json`, root)).resolve(name)).href);
    } catch (e) {
      if (!["MODULE_NOT_FOUND", "ERR_MODULE_NOT_FOUND", "ERR_PACKAGE_PATH_NOT_EXPORTED"].includes(e?.code)) throw e;
    }
  }
  throw new Error(`${name} is not installed.`);
};
const signsIn = madeUpGitHub();
signsIn.says = { ...signsIn.says, login: OWNER };
// Better Auth takes no fetch of ours, so GitHub's half goes in its place, and the walk below keeps the real one.
const browse = globalThis.fetch;
globalThis.fetch = signsIn.fetch;
const env = {};
let made;
const routes = hostedRoutes({ giveYes, convert, githubRepo: (at) => githubRepo({ ...at, send: gitHub.send }) }, { env, auth: () => made?.auth ?? null, owner: OWNER, pool: () => made.pool });

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", env.BETTER_AUTH_URL);
  const route = routes.find((r) => r.path === url.pathname && r.method === req.method);
  if (!route) return void res.writeHead(404).end();
  const body = [];
  for await (const c of req) body.push(c);
  const got = await route.handler(new Request(url, { method: req.method, headers: req.headers, ...(body.length ? { body: Buffer.concat(body) } : {}) }));
  res.writeHead(got.status, { ...Object.fromEntries(got.headers), ...(got.headers.getSetCookie().length ? { "set-cookie": got.headers.getSetCookie() } : {}) });
  res.end(Buffer.from(await got.arrayBuffer()));
});
await new Promise((up) => server.listen(0, "127.0.0.1", up));
const ADDRESS = `http://127.0.0.1:${server.address().port}`;
Object.assign(env, { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: randomBytes(32).toString("base64url"), LINES_GITHUB_CLIENT_ID: "made-up", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: `${OWNER}:7`, LINES_RULES_REPO: `${OWNER}/lines`, LINES_RULES_BRANCH: "main" });

const [{ betterAuth }, { getMigrations }, { PGlite }] = await Promise.all([from("better-auth"), from("better-auth/db/migration"), from("@electric-sql/pglite")]);
made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env);

const jar = new Map();
/**
 * What /who says, with its ways taken out once they are held to their shape: exactly github, google, and email, each true or
 * false, and nothing that names a person. Here GitHub alone is set up, so only it is on.
 */
async function whoSays() {
  const { ways, ...rest } = await (await ask(ROUTES.who)).json();
  assert.deepEqual(Object.keys(ways ?? {}).sort(), ["email", "github", "google"]);
  for (const on of Object.values(ways)) assert.equal(typeof on, "boolean");
  assert.deepEqual(ways, { github: true, google: false, email: false });
  return rest;
}

/** Goes on as whoever these cookies are. */
let owners = new Map();
const be = (cookies) => {
  jar.clear();
  for (const [k, v] of cookies) jar.set(k, v);
};
const ask = async (path, { method = "GET", body, origin } = {}) => {
  const res = await browse(ADDRESS + path, { method, redirect: "manual", headers: { ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...(origin ? { origin } : {}), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const name = pair.slice(0, pair.indexOf("="));
    if (/Max-Age=0(;|$)/.test(c)) jar.delete(name);
    else jar.set(name, pair.slice(pair.indexOf("=") + 1));
  }
  return res;
};
const signIn = async (how = "") => {
  const to = new URL((await ask(ROUTES.in + how)).headers.get("location"));
  assert.equal(to.origin + to.pathname, "https://github.com/login/oauth/authorize");
  signsIn.challenge = to.searchParams.get("code_challenge");
  return ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`);
};
const rule = { kind: "lines-rule", version: 1, id: "proof-of-hosting", question: "Pick whether this issue is stale.", options: [{ id: "stale", sentence: "Nothing new in a year." }, { id: "not-stale", sentence: "Something new." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "The proof", acceptedBy: null, acceptedAt: null };
const labels = { kind: "lines-rule-labels", version: 1, project: "a-strangers", workflow: "new-issues", type: "flag", tags: [] };
const press = (body, origin = ADDRESS) => ask(RULES, { method: "POST", body, origin });
const tip = (path) => JSON.parse(gitHub.files()[path] ?? "null");

const STEPS = [
  ["no one signed in reads or changes nothing", async () => {
    assert.deepEqual([(await ask(RULES)).status, (await press({ do: "convert", rule, labels })).status, gitHub.calls.length], [401, 401, 0]);
  }],
  ["someone with no account who only signs in is turned away, and not a row is kept of them", async () => {
    signsIn.says = { ...signsIn.says, login: "someone-else", id: 8, email: "someone@example.com" };
    assert.equal((await signIn()).headers.get("location"), "/admin.html?refused");
    // What that page is told: who they came as, and nothing of who could.
    assert.deepEqual(await whoSays(), { setUp: true, handle: null, cameAs: "someone-else" });
    assert.equal((await ask(RULES)).status, 401);
    for (const table of ["lines_user", "lines_account", "lines_session"]) assert.deepEqual(await made.rows(table), [], `${table} holds someone turned away`);
    signsIn.says = { ...signsIn.says, login: OWNER, id: 7, email: "owner@example.com" };
  }],
  ["the owner signs in, and reads their rules from their repo", async () => {
    const res = await signIn();
    assert.deepEqual([res.status, res.headers.get("location")], [302, "/admin.html?layout=canvas"]);
    const got = await (await ask(RULES)).json();
    assert.deepEqual([got.repo, Object.keys(got.files).every((f) => f.startsWith("rules/"))], [`${OWNER}/lines`, true]);
  }],
  ["a press from another site changes nothing", async () => {
    assert.equal((await press({ do: "convert", rule, labels }, "https://evil.example")).status, 403);
    assert.equal(gitHub.messages().length, 1);
  }],
  ["a yes is a commit in their repo, on their branch", async () => {
    const res = await press({ do: "convert", rule, labels });
    const got = await res.json();
    assert.equal(res.status, 200, JSON.stringify(got));
    assert.match(got.url, /\/commit\/[a-f0-9]{40}$/);
    assert.equal(gitHub.messages().length, 2);
    assert.equal(tip("rules/proof-of-hosting/rule.json").acceptedBy, OWNER);
    const last = tip("rules/yeses.json").yeses.at(-1);
    assert.deepEqual([last.kind, last.rule, last.by], ["accept", "proof-of-hosting", OWNER]);
  }],
  ["turning it off is another", async () => {
    assert.equal((await press({ do: "off", rule: "proof-of-hosting" })).status, 200);
    assert.deepEqual([gitHub.messages().length, tip("rules/yeses.json").yeses.at(-1).kind], [3, "off"]);
  }],
  ["with LINES_RULES_VIA=pr, a yes is a pull request, and the branch stays as it was", async () => {
    env.LINES_RULES_VIA = "pr";
    const res = await press({ do: "on", rule: "proof-of-hosting" });
    assert.equal(res.status, 200, JSON.stringify(await res.json()));
    assert.deepEqual([gitHub.pulls.map((p) => p.base), gitHub.messages().length], [["main"], 3]);
  }],
  ["someone else creates an account, and waits: they read nothing until the owner says yes", async () => {
    owners = new Map(jar);
    jar.clear();
    signsIn.says = { ...signsIn.says, login: "someone-else", id: 8, name: "Someone Else", email: "someone@example.com" };
    await signIn("?create");
    assert.deepEqual(await whoSays(), { setUp: true, handle: "someone-else", name: "Someone Else", github: "someone-else", role: "waiting", by: { way: "github", as: "someone-else" } });
    for (const path of [RULES, PEOPLE]) assert.equal((await ask(path)).status, 403, path);
    const [, row] = await made.rows("lines_user");
    assert.deepEqual([row.login, row.name, row.role, JSON.stringify(row).includes("someone@example.com")], ["someone-else", "Someone Else", null, false]);
  }],
  ["the owner says yes to a member, who may read, and changes nothing", async () => {
    const theirs = new Map(jar);
    be(owners);
    const { people } = await (await ask(PEOPLE)).json();
    const id = people.find((p) => p.login === "someone-else").id;
    assert.equal((await ask(PEOPLE, { method: "POST", body: { do: "member", id }, origin: ADDRESS })).status, 200);
    be(theirs);
    assert.equal((await whoSays()).role, "member");
    assert.deepEqual([(await press({ do: "off", rule: "proof-of-hosting" })).status, (await ask(PEOPLE)).status, gitHub.messages().length], [403, 403, 3]);
  }],
  ["the owner removes them, and they are signed out, with nothing of them kept", async () => {
    const theirs = new Map(jar);
    be(owners);
    const { people } = await (await ask(PEOPLE)).json();
    assert.equal((await ask(PEOPLE, { method: "POST", body: { do: "remove", id: people.find((p) => p.login === "someone-else").id }, origin: ADDRESS })).status, 200);
    be(theirs);
    assert.equal((await whoSays()).handle, null);
    for (const table of ["lines_user", "lines_account", "lines_session"]) assert.equal((await made.rows(table)).length, 1, table);
    be(owners);
  }],
  ["signing out ends it", async () => {
    assert.equal((await ask(ROUTES.out, { method: "POST", origin: ADDRESS })).status, 204);
    assert.deepEqual([(await ask(RULES)).status, await made.rows("lines_session")], [401, []]);
  }],
];
let failed = 0;
for (const [what, step] of STEPS) {
  try {
    await step();
    console.log(`ok    ${what}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${what}\n      ${e instanceof Error ? e.message : e}`);
    break;
  }
}
server.close();
server.closeAllConnections();
console.log(failed ? "The hosted workbench's proof failed." : `The hosted workbench's proof passed: ${STEPS.length} steps, and nothing left this machine.`);
process.exit(failed ? 1 : 0);
