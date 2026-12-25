// The hosted workbench's routes: who may read the rules, who may change one, and what goes to GitHub. GitHub and packages/rules
// are made up here.
import assert from "node:assert/strict";
import { test } from "node:test";

import { elsewhereOf, hostedRoutes, ownRepoOf, repoOf, RULES, type Rules } from "./hosted.ts";
import { type Auth, type Env, ROUTES } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const TOKEN = ["ghu", "madeUpTokenNobodyShouldEverSee"].join("_");
const NOW = Date.parse("2026-12-11T06:00:00.123Z");
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: "ana:7", VERCEL_GIT_REPO_OWNER: "ana", VERCEL_GIT_REPO_SLUG: "lines", VERCEL_GIT_COMMIT_REF: "main", VERCEL_GIT_COMMIT_SHA: "abc123" };
const WORDS = `sha256:${"a".repeat(64)}`;
const DRAFT = { do: "convert", rule: { id: "stale", question: "Is it stale?" }, labels: { project: "shop" } };

const setUp = (how: { env?: Env; signedIn?: boolean; token?: boolean; read?: () => unknown; write?: () => unknown; yes?: object; clock?: () => number } = {}) => {
  const did: unknown[][] = [];
  const given = async (what: string, args: unknown[]) => (did.push([what, ...args]), (how.yes ?? { ok: true, files: { "rules/yeses.json": "{}" }, message: "m" }) as never);
  const rules: Rules = {
    giveYes: (_files, ask, g) => given("yes", [ask, g]),
    convert: (_files, draft, g) => given("convert", [draft, g]),
    githubRepo(at) {
      did.push(["repo", at]);
      return {
        read: async () => (how.read?.() ?? { files: { "rules/stale/rule.json": "{}", "config/owner.json": "{}", "rules/README.md": "x", ".env": "no" }, at: "before" }) as never,
        write: async (result, at_) => (did.push(["write", Object.keys(result.files), at_]), (how.write?.() ?? { at: "after", url: "https://github.com/ana/lines/commit/after" }) as never),
      };
    },
  };
  // Better Auth, as much of it as a route sees: who is signed in, and their GitHub token. sign-in.test.ts has the real one.
  const auth: Auth = {
    handler: async () => new Response(null, { status: 302, headers: { location: "/" } }),
    api: {
      getSession: async () => (how.signedIn === false ? null : { session: { id: "s" }, user: { login: "Ana", githubId: "7" } }),
      listUserAccounts: async () => [{ id: "a", providerId: "github" }],
      getAccessToken: async () => (how.token === false ? Promise.reject(Object.assign(new Error("the token has ended"), { name: "APIError", status: "BAD_REQUEST", statusCode: 400 })) : { accessToken: TOKEN }),
    },
  };
  const outside = { env: { ...ENV, ...how.env }, auth: () => auth, now: () => NOW, ...(how.clock ? { clock: how.clock } : {}) };
  const routes = hostedRoutes(rules, outside);
  const ask = async (method: "GET" | "POST", path: string, body?: unknown, headers: Record<string, string> = { origin: ADDRESS }) => {
    const route = routes.find((r) => r.method === method && r.path === path) ?? assert.fail(`no ${method} ${path}`);
    const res = await route.handler(new Request(ADDRESS + path, { method, headers, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }));
    return { status: res.status, body: res.headers.get("content-type")?.includes("json") ? ((await res.json()) as Record<string, unknown>) : {}, headers: res.headers };
  };
  return { ask, did, routes };
};

test("a signed-in admin reads the rules, and only the rules, from their own repo with their own token", async () => {
  const { ask, did } = setUp();
  const got = await ask("GET", RULES);
  assert.equal(got.status, 200);
  assert.deepEqual(got.body, { files: { "rules/stale/rule.json": "{}" }, at: "before", repo: "ana/lines", branch: "main", via: "commit" });
  assert.deepEqual(did, [["repo", { token: TOKEN, owner: "ana", repo: "lines", branch: "main" }]]);
  assert.equal(got.headers.get("cache-control"), "no-store");
});

test("rules kept in a repo that is not this Lines' own: the page is told where they are and which is its own, and waits for no update", async () => {
  const away = { VERCEL_GIT_REPO_OWNER: "ana", VERCEL_GIT_REPO_SLUG: "lines", LINES_RULES_REPO: "ana/rules", LINES_RULES_BRANCH: "main" };
  const got = await setUp({ env: away }).ask("GET", RULES);
  assert.deepEqual([got.body["repo"], got.body["elsewhere"], got.body["behind"]], ["ana/rules", { kept: "ana/rules", own: "ana/lines" }, undefined]);
  // One repo, whatever its letters' size; and none is claimed to be its own where Vercel does not say.
  assert.equal(elsewhereOf({ ...ENV, LINES_RULES_REPO: "Ana/Lines" }), null);
  for (const missing of ["VERCEL_GIT_REPO_OWNER", "VERCEL_GIT_REPO_SLUG"]) assert.equal(elsewhereOf({ ...ENV, ...away, [missing]: undefined }), null, missing);
  assert.equal(ownRepoOf({ VERCEL_GIT_REPO_OWNER: "a b", VERCEL_GIT_REPO_SLUG: "x" }), null);
});

test("a visitor reads nothing, changes nothing, and nothing at all is done", async () => {
  const { ask, did, routes } = setUp({ signedIn: false });
  assert.equal((await ask("GET", RULES)).status, 401);
  assert.equal((await ask("POST", RULES, DRAFT)).status, 401);
  assert.deepEqual(did, []);
  // Every route there is: the eight of the sign-in, which are for anyone, and the two that are not. A new one stops here.
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path}`).sort(), [`GET ${ROUTES.back}`, `GET ${ROUTES.backGoogle}`, `POST ${ROUTES.code}`, `POST ${ROUTES.enter}`, `GET ${ROUTES.in}`, `GET ${ROUTES.refused}`, `GET ${ROUTES.who}`, `GET ${RULES}`, `POST ${ROUTES.out}`, `POST ${RULES}`].sort());
});

test("a press from any other site does nothing", async () => {
  const { ask, did } = setUp();
  for (const headers of [{}, { origin: "https://evil.example" }, { origin: "null" }] as Record<string, string>[]) assert.equal((await ask("POST", RULES, DRAFT, headers)).status, 403);
  assert.deepEqual(did, []);
});

test("a press says how long its three parts took, and a read or a refusal says nothing of it", async () => {
  // Each look at the clock is one 40 ms later than the last.
  let ms = 0;
  const { ask } = setUp({ clock: () => (ms += 40) });
  assert.equal((await ask("POST", RULES, DRAFT)).headers.get("server-timing"), "read;dur=40.0, accept;dur=40.0, commit;dur=40.0");
  assert.equal((await ask("GET", RULES)).headers.get("server-timing"), null);
  assert.equal((await setUp({ yes: { ok: false, why: "No." } }).ask("POST", RULES, DRAFT)).headers.get("server-timing"), null);
});

test("Convert goes through packages/rules, and who and when are the server's to say", async () => {
  const { ask, did } = setUp();
  const got = await ask("POST", RULES, { ...DRAFT, by: "nate", at: "2020-01-01T00:00:00Z", given: { by: "nate" } });
  assert.deepEqual([got.status, got.body], [200, { at: "after", url: "https://github.com/ana/lines/commit/after", via: "commit" }]);
  assert.deepEqual(did.slice(1), [["convert", { rule: DRAFT.rule, labels: DRAFT.labels }, { by: "Ana", at: "2026-12-11T06:00:00.123Z", via: "hosted", proved: true }], ["write", ["rules/yeses.json"], "before"]]);
});

test("Convert writes no drafter's name that may be an address, and any other as it came", async () => {
  for (const [came, goes] of [["bo@at-google.example, by hand", "Lines account, by hand"], ["Bo, by hand", "Bo, by hand"]]) {
    const { ask, did } = setUp();
    assert.equal((await ask("POST", RULES, { ...DRAFT, rule: { ...DRAFT.rule, draftedBy: came } })).status, 200);
    const [, draft] = did[1] as [string, { rule: { draftedBy?: string } }];
    assert.equal(draft.rule.draftedBy, goes);
  }
});

test("each press is the yes it says, with the words it names", async () => {
  for (const what of ["off", "on", "reopen"]) {
    const { ask, did } = setUp();
    assert.equal((await ask("POST", RULES, { do: what, rule: "stale", words: WORDS })).status, 200);
    assert.deepEqual(did[1], ["yes", { kind: what, rule: "stale" }, { by: "Ana", at: "2026-12-11T06:00:00.123Z", via: "hosted", proved: true }]);
  }
  for (const what of ["undo", "delete"]) {
    const { ask, did } = setUp();
    assert.equal((await ask("POST", RULES, { do: what, rule: "stale", words: WORDS })).status, 200);
    assert.deepEqual(did[1], ["yes", { kind: what, rule: "stale", words: WORDS }, { by: "Ana", at: "2026-12-11T06:00:00.123Z", via: "hosted", proved: true }]);
  }
});

test("a press Lines does not know reaches neither packages/rules nor GitHub: a line is never signed here", async () => {
  const { ask, did } = setUp();
  for (const body of ["", "{half", "null", "[]", "5", {}, { do: "sign", rule: "stale", line: {} }, { do: "accept", rule: "stale", words: WORDS }, { do: "off" }, { do: "off", rule: "../x" }, { do: "off", rule: "Stale" }, { do: "off", rule: ["stale"] }, { do: "undo", rule: "stale" }, { do: "undo", rule: "stale", words: "x" }, { do: "convert", rule: "stale", labels: {} }, { do: "convert", rule: { id: "../x" }, labels: {} }, { do: "convert", rule: { id: "stale" } }, { do: "constructor", rule: "stale" }, "x".repeat(100_001)]) {
    const got = await ask("POST", RULES, body);
    assert.equal(got.status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.deepEqual(did, []);
});

test("what packages/rules refuses is said in its own words, and nothing is written", async () => {
  const { ask, did } = setUp({ yes: { ok: false, why: "Only the owner's yes counts." } });
  const got = await ask("POST", RULES, DRAFT);
  assert.deepEqual([got.status, got.body], [409, { why: "Only the owner's yes counts." }]);
  assert.ok(!did.some(([what]) => what === "write"));
});

test("rules that moved are said as that, from either end", async () => {
  for (const how of [{ yes: { ok: false, why: "x", stale: true } }, { write: () => { throw Object.assign(new Error(`moved, with ${TOKEN}`), { stale: true }); } }]) {
    const got = await setUp(how).ask("POST", RULES, DRAFT);
    assert.deepEqual([got.status, got.body["stale"]], [409, true]);
    assert.match(String(got.body["why"]), /changed since this page read them/);
  }
});

test("GitHub failing is said in words that hold nothing it knows, and send no one to look at their GitHub App", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const breaks = () => { throw new Error(`401 for ${TOKEN}`); };
  for (const [method, how] of [["GET", { read: breaks }], ["POST", { read: breaks }], ["POST", { write: breaks }]] as const) {
    const got = await setUp(how).ask(method, RULES, method === "POST" ? DRAFT : undefined);
    assert.equal(got.status, 502);
    assert.match(String(got.body["why"]), /^Lines asked GitHub, and could not use what came back\. (Read|Look) again/);
    assert.ok(!JSON.stringify([got.body, logged.mock.calls.map((c) => c.arguments)]).includes(TOKEN));
  }
  assert.equal(logged.mock.callCount(), 3);
});

test("packages/rules' own words for what went wrong are shown, unless they hold a token", async (t) => {
  t.mock.method(console, "error", () => {});
  const say = async (message: string, name: string) => String((await setUp({ read: () => { throw Object.assign(new Error(message), { name }); } }).ask("GET", RULES)).body["why"]);
  assert.match(await say("GitHub has no such place: the branch main.", "RepoError"), /^GitHub has no such place: the branch main\.$/);
  for (const [m, n] of [["what it knows", "Error"], [`no such place ${TOKEN}`, "RepoError"]] as const) assert.equal(await say(m, n), "Lines asked GitHub, and could not use what came back. Read again in a minute.");
});

test("when the GitHub token has ended, it says to sign in again, and never uses any other", async () => {
  const { ask, did } = setUp({ token: false, env: { GITHUB_SANDBOX_TOKEN: "another", GITHUB_TOKEN: "another" } });
  for (const [m, b] of [["GET", undefined], ["POST", DRAFT]] as const) assert.deepEqual([(await ask(m, RULES, b)).status, (await ask(m, RULES, b)).body["again"]], [401, true]);
  assert.deepEqual(did, []);
});

test("with pr, a yes opens a pull request; with a word that is neither, nothing is done at all", async () => {
  const pr = setUp({ env: { LINES_RULES_VIA: "pr" } });
  assert.equal((await pr.ask("POST", RULES, DRAFT)).body["via"], "pr");
  assert.equal((pr.did[0]?.[1] as { pullRequest?: boolean }).pullRequest, true);
  const typo = setUp({ env: { LINES_RULES_VIA: "PR " } });
  assert.equal((await typo.ask("POST", RULES, DRAFT)).status, 500);
  assert.deepEqual(typo.did, []);
});

test("which repo: LINES_RULES_REPO, or the one Vercel deploys, and none that is not plain", () => {
  assert.deepEqual(repoOf({ LINES_RULES_REPO: "acme/rules", LINES_RULES_BRANCH: "lane/x" }), { owner: "acme", repo: "rules", branch: "lane/x", via: "commit" });
  assert.deepEqual(repoOf(ENV), { owner: "ana", repo: "lines", branch: "main", via: "commit" });
  for (const bad of [{}, { LINES_RULES_REPO: "acme" }, { LINES_RULES_REPO: "a/b/c" }, { LINES_RULES_REPO: "a/.." }, { LINES_RULES_REPO: "a b/c" }, { LINES_RULES_REPO: "/b" }, { LINES_RULES_BRANCH: "../main" }, { LINES_RULES_BRANCH: "a..b" }, { LINES_RULES_BRANCH: "-x" }, { LINES_RULES_BRANCH: "" }]) assert.equal(repoOf({ ...(Object.keys(bad).length ? ENV : {}), ...bad }), null, JSON.stringify(bad));
});
