// A race on the web, and the signing of its lines: packages/race and packages/rules themselves, over a real Postgres in memory.
// GitHub, the Gateway's list, and the model are made up, so no model is called and nothing leaves this machine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { after, afterEach, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { wordsFingerprint } from "@eve-lines/shapes";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { costNothing } from "../src/refused.ts";
import { costIsSure } from "../src/ruleset/race.ts";
import { hostedRoutes } from "./hosted.ts";
import { besideMadeUp, sameAsPostgres } from "../test/beside-made-up.ts";
import { clock, inMadeUpTime } from "../test/made-up-time.ts";
import { silentPool } from "../test/silent-pool.ts";
import { poolOver, TOKEN } from "./made-up-auth.mjs";
import { atMostEvery, capOf, type Hurried, LABELS, leftOf, RACE, type RaceKit } from "./race.ts";
import { type Auth, type Env, NOT_PROVED_YES } from "./sign-in.ts";

// The engine's own code, checked by its own type check, which is not this one's.
const { casesFor, closedIssues, lineToSign, mockAsk, parseRaceRun, planRace, readWords, runRace } = (await import(new URL("../../../packages/race/src/index.ts", import.meta.url).href)) as Record<string, (...a: any[]) => any>;

const ADDRESS = "https://lines.example";
const NOW = "2026-12-11T06:00:00.000Z";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: "ana:7,bo:8", LINES_RULES_REPO: "ana/lines", LINES_RULES_BRANCH: "main", LINES_REPO: "ana/shop" };
const RULE = { kind: "lines-rule", version: 1, id: "kind-of", question: "Pick what this issue is.", options: [{ id: "bug", sentence: "Something is broken." }, { id: "idea", sentence: "Something new." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "a test", acceptedBy: "ana", acceptedAt: "2026-12-10T10:00:00-08:00" };
const MODELS = [
  { id: "made-up/sure", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" as const },
  { id: "made-up/keeps", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "none" as const },
];
const SECRET_WORDS = "words only a case holds";
/** Two hundred closed issues, each labeled by a person. */
const ISSUES = Array.from({ length: 200 }, (_, i) => ({ number: i + 1, title: i % 2 ? "an idea" : "a bug", body: SECRET_WORDS, labels: [{ name: i % 2 ? "idea" : "bug" }] }));

let db: PGlite;
/** Each question goes to the walk's made-up database too, which must answer it as Postgres does. */
const dbPool = () => besideMadeUp(poolOver(db) as Parameters<typeof besideMadeUp>[0]) as ReturnType<RaceKit["pool"]>;
before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
});
after(() => db.close());
afterEach(sameAsPostgres);
let gitHub: StandIn;
let asked = 0;
beforeEach(async () => {
  await db.query("delete from lines_races");
  await db.query("delete from lines_labels");
  asked = 0;
  gitHub = standInGitHub(
    {
      "config/owner.json": JSON.stringify({ github: "ana" }),
      "rules/lists.json": JSON.stringify({ kind: "lines-lists", version: 1, about: "", projects: ["shop"], workflows: ["issues"], types: ["label"] }),
      "rules/kind-of/rule.json": JSON.stringify(RULE),
      "rules/kind-of/labels.json": JSON.stringify({ kind: "lines-rule-labels", version: 1, project: "shop", workflow: "issues", type: "label", tags: [] }),
      "rules/half/rule.json": JSON.stringify({ ...RULE, id: "half", acceptedBy: null, acceptedAt: null }),
      "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [{ kind: "accept", rule: "kind-of", by: "ana", at: RULE.acceptedAt, words: await wordsFingerprint(RULE as never) }] }),
    },
    { token: TOKEN, owner: "ana", repo: "lines" },
  );
});

type How = { now?: string; env?: Env; login?: string | null; role?: string; kit?: Partial<RaceKit & Hurried>; ask?: unknown; issues?: unknown[]; /** Who is signed in, read at each request, and the server's clock. */ who?: () => Record<string, unknown>; clock?: () => number; /** Lines' App's token, for one with no GitHub. */ appToken?: () => Promise<string | null> };
const setUp = (how: How = {}) => {
  const auth: Auth = { handler: async () => new Response(null), api: { getSession: async () => (how.login === null ? null : { session: { id: "s" }, user: how.who?.() ?? { login: how.login ?? "ana", githubId: how.login === "bo" ? "8" : "7", role: how.role } }), listUserAccounts: async () => [{ id: "a", providerId: "github" }], getAccessToken: async () => ({ accessToken: TOKEN }) } };
  const issues = (async (url: string) => {
    if (url.endsWith("/repos/ana/shop")) return Response.json({ private: true });
    if (url.includes("/repos/ana/shop/issues?")) return Response.json((how.issues ?? ISSUES).slice((Number(/&page=(\d+)/.exec(url)?.[1]) - 1) * 100, Number(/&page=(\d+)/.exec(url)?.[1]) * 100));
    return Response.json({}, { status: 404 });
  }) as typeof fetch;
  const kit: RaceKit = {
    listModels: async () => MODELS,
    closedIssues: (repo, { token }) => closedIssues!(repo, { token, send: issues }),
    readWords: readWords!,
    casesFor: casesFor as unknown as RaceKit["casesFor"],
    planRace: planRace as unknown as RaceKit["planRace"],
    runRace: runRace as unknown as RaceKit["runRace"],
    lineToSign: lineToSign as unknown as RaceKit["lineToSign"],
    parseRaceRun: parseRaceRun!,
    readRuleset: readRuleset as RaceKit["readRuleset"],
    ask: how.ask === undefined ? ((...a: any[]) => (asked++, mockAsk!(...a).then((r: object) => ({ ...r, costUsd: 0.00002 })))) : how.ask,
    pool: () => dbPool(),
    ...how.kit,
  };
  const routes = hostedRoutes({ convert: convert as never, giveYes: giveYes as never, githubRepo: (at) => githubRepo({ ...at, send: gitHub.send }) }, { env: { ...ENV, ...how.env }, auth: () => auth, now: () => (how.clock ? how.clock() : how.now ? Date.parse(how.now) : Date.now()), race: kit, ...(how.appToken ? { appToken: how.appToken } : {}) });
  const ask = async (method: "GET" | "POST", body?: unknown, headers: Record<string, string> = { origin: ADDRESS }) => {
    const route = routes.find((r) => r.method === method && r.path === RACE) ?? assert.fail("no route");
    const res = await route.handler(new Request(ADDRESS + RACE, { method, headers, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }));
    return { status: res.status, body: (await res.json()) as any, headers: res.headers };
  };
  return { ask, routes };
};
const WANT = { rule: "kind-of", models: ["made-up/sure"], from: "issues", most: 200 };
/** States the cost, and then races. */
const race = async (ask: ReturnType<typeof setUp>["ask"], more: object = {}) => {
  const plan = await ask("POST", { do: "plan", ...WANT });
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  return ask("POST", { do: "run", ...WANT, estimateUsd: plan.body.estimateUsd, capUsd: 0.05, ...more });
};

test("it states the cost first, and calls no model", async () => {
  const { ask } = setUp();
  const { status, body } = await ask("POST", { do: "plan", ...WANT });
  assert.equal(status, 200);
  assert.deepEqual([body.cases, body.calls, body.byOption, body.capUsd, body.models.map((m: any) => m.id)], [200, 200, { bug: 100, idea: 100 }, 0.05, ["made-up/sure"]]);
  assert.ok(body.estimateUsd > 0);
  assert.equal(asked, 0);
  assert.deepEqual((await db.query("select * from lines_races")).rows, []);
});

test("a race runs, is kept in the database, and proposes lines; and no answer holds a word of a case", async () => {
  const { ask } = setUp();
  const { status, body } = await race(ask);
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(asked, 200);
  const [m] = body.run.models;
  assert.deepEqual([m.id, m.asked, m.right, m.line?.rule], ["made-up/sure", 200, 200, "kind-of"]);
  assert.ok(m.line.call > 0 && m.line.file > 0);
  const { body: seen } = await ask("GET");
  assert.deepEqual([seen.races.length, seen.races[0].id, seen.races[0].rule, seen.races[0].by, seen.can, seen.repo], [1, body.id, "kind-of", "ana", true, "ana/shop"]);
  // Who began it, where they are a Lines account, goes out by the id alone: one kept before may have an address in its name.
  await db.query("update lines_races set by = 'lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu bo at-google.example'");
  assert.equal((await ask("GET")).body.races[0].by, "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Lines account");
  const kept = JSON.stringify((await db.query("select * from lines_races")).rows);
  for (const text of [JSON.stringify(body), JSON.stringify(seen), kept]) assert.ok(!text.includes(SECRET_WORDS));
  assert.ok(kept.includes("ana/shop#1"), "each case's name is kept");
  for (const shown of [body, seen]) assert.ok(!JSON.stringify(shown).includes("ana/shop#"), "and not shown");
});

test("a visitor, and another site's page, start nothing and see nothing", async () => {
  const { ask } = setUp({ login: null });
  assert.equal((await ask("GET")).status, 401);
  for (const what of ["plan", "run", "sign"]) assert.equal((await ask("POST", { do: what, ...WANT, capUsd: 0.05, estimateUsd: 1 })).status, 401);
  const admin = setUp();
  for (const headers of [{}, { origin: "https://evil.example" }] as Record<string, string>[]) assert.equal((await admin.ask("POST", { do: "run", ...WANT, capUsd: 0.05, estimateUsd: 1 }, headers)).status, 403);
  assert.deepEqual([asked, (await db.query("select * from lines_races")).rows, gitHub.calls], [0, [], []]);
});

test("over this Lines' own cap it needs a typed yes, and past the most there is none", async () => {
  const { ask } = setUp();
  const no = await race(ask, { capUsd: 0.06 });
  assert.deepEqual([no.status, no.body.needsYes], [409, true]);
  assert.match(no.body.why, /own cap of 5 cents\. Type yes to let it\. Nothing was called\./);
  for (const typed of ["YES!", "y", "", true, "Yes"]) assert.equal((await race(ask, { capUsd: 0.06, typed })).status, 409, String(typed));
  assert.equal(asked, 0);
  assert.equal((await race(ask, { capUsd: 0.06, typed: "yes" })).status, 200);
  assert.equal((await race(ask, { capUsd: 26, typed: "yes" })).status, 409);
});

test("an admin's own cap is LINES_RACE_CAP, and one that cannot be read is none", () => {
  assert.deepEqual([undefined, "0.20", "1", " 2 ", "0"].map((v) => capOf(v === undefined ? {} : { LINES_RACE_CAP: v })), [0.05, 0.2, 1, 2, 0]);
  for (const bad of ["", "lots", "-1", "1e9", "5000", "$1", "NaN", "Infinity"]) assert.equal(capOf({ LINES_RACE_CAP: bad }), 0, bad);
});

test("a race never spends more than its cap", async () => {
  // Each call is billed twenty times what was thought.
  let bills = 0;
  const { ask } = setUp({ ask: async (...a: any[]) => ({ ...(await mockAsk!(...a)), costUsd: ((bills += 0.001), 0.001) }) });
  const { body } = await race(ask, { capUsd: 0.05 });
  assert.ok(bills <= 0.05 + 1e-9, String(bills));
  assert.ok(body.run.stopped);
  assert.equal(body.run.models[0].line, null, "part of a race proposes nothing");
});

test("a cost that rose since it was stated is asked again, and nothing is called", async () => {
  const { ask } = setUp();
  const got = await race(ask, { estimateUsd: 0.0000001 });
  assert.deepEqual([got.status, got.body.stale, asked], [409, true, 0]);
  assert.deepEqual((await db.query("select * from lines_races")).rows, []);
});

test("a model the plan left out, as it cannot promise not to train, is named with why, in the plan and beside the race (dec17-laya-training)", async () => {
  // The engine's eedb6f8 puts plan.dropped on a plan, each model's id and why. Made up here over today's plan, so this holds either way.
  const WHY = "made-up/trains has no provider that agrees not to train on what it is sent. Pick another model.";
  const left = (...a: any[]) => {
    const got = (planRace as (...b: any[]) => any)(...a);
    return "why" in got ? got : { ...got, plan: { ...got.plan, dropped: [{ id: "made-up/trains", why: WHY }, { id: "made-up/odd", why: "  " }, "not a model"] } };
  };
  const { ask } = setUp({ kit: { planRace: left as unknown as RaceKit["planRace"] } });
  const { status, body } = await ask("POST", { do: "plan", ...WANT });
  assert.equal(status, 200);
  // Only a model's id and words a person reads, and none with no words.
  assert.deepEqual(body.dropped, [{ id: "made-up/trains", why: WHY }]);
  const ran = await ask("POST", { do: "run", ...WANT, estimateUsd: body.estimateUsd, capUsd: 0.05 });
  assert.equal(ran.status, 200, JSON.stringify(ran.body));
  const [kept] = (await db.query<{ progress: { left?: unknown } }>("select progress from lines_races")).rows;
  assert.deepEqual(kept?.progress.left, [{ id: "made-up/trains", why: WHY }]);
  // A plan that left nothing out says so with an empty list, and its race keeps no left.
  assert.deepEqual(leftOf({}), []);
  assert.deepEqual(leftOf({ dropped: [] }), []);
});

test("one race at a time: two presses at once spend once, and one cut off long ago does not block for ever", async () => {
  const { ask } = setUp({ ask: async (...a: any[]) => (asked++, await new Promise((r) => setTimeout(r, 2)), { ...(await mockAsk!(...a)), costUsd: 0.00002 }) });
  const { body: p } = await ask("POST", { do: "plan", ...WANT });
  const both = await Promise.all([0, 1].map(() => ask("POST", { do: "run", ...WANT, estimateUsd: p.estimateUsd, capUsd: 0.05 })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal(asked, 200);
  await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, progress) values ('old', 'kind-of', 'ana', 1, now() - interval '11 minutes', '{}')");
  assert.equal((await race(ask)).status, 200);
  assert.match(String((await db.query("select why from lines_races where id = 'old'")).rows.map((r: any) => r.why)), /cut off/);
});

test("where no model may be called, it states the cost and races nothing", async () => {
  const { ask } = setUp({ ask: null });
  assert.equal((await ask("POST", { do: "plan", ...WANT })).status, 200);
  const got = await race(ask);
  assert.equal(got.status, 409);
  assert.match(got.body.why, /may not call a model here/);
});

test("a draft, a rule that is not there, and a model that keeps what it is sent are not raced", async () => {
  const { ask } = setUp();
  for (const [more, words] of [[{ rule: "half" }, /is a draft/], [{ rule: "nothing" }, /There is no rule/], [{ models: ["made-up/keeps"] }, /keeps what it is sent/], [{ models: ["made-up/none"] }, /does not list/]] as const) {
    const got = await ask("POST", { do: "plan", ...WANT, ...more });
    assert.ok([404, 409].includes(got.status));
    assert.match(got.body.why, words);
  }
  assert.equal(asked, 0);
});

test("a rule someone else accepted is a draft here, so it is not raced", async () => {
  gitHub.someoneElse("rules/kind-of/rule.json", JSON.stringify({ ...RULE, acceptedBy: "mallory" }));
  assert.match((await setUp().ask("POST", { do: "plan", ...WANT })).body.why, /is a draft/);
});

test("the owner signs a race's lines by typing the rule's name, and it is a commit, kept as a yes", async () => {
  const { ask } = setUp();
  const { body } = await race(ask);
  const { status, body: got } = await ask("POST", { do: "sign", race: body.id, model: "made-up/sure", typed: "kind-of" });
  assert.equal(status, 200, JSON.stringify(got));
  assert.match(got.url, /\/commit\/[a-f0-9]{40}$/);
  const [line] = JSON.parse(gitHub.files()["rules/kind-of/lines.json"] ?? "").lines;
  assert.deepEqual([line.rule, line.model, line.signedBy, line.call, line.file], ["kind-of", "made-up/sure", "ana", body.run.models[0].line.call, body.run.models[0].line.file]);
  assert.deepEqual(JSON.parse(gitHub.files()["rules/yeses.json"] ?? "").yeses.map((y: any) => [y.kind, y.by]), [["accept", "ana"], ["sign", "ana"]]);
});

test("a line signed in the same second as its race is signed", async () => {
  // The race ends at .400 of a second, and the owner signs at .900 of it.
  const { ask } = setUp({ now: "2026-12-12T06:00:00.900Z", kit: { runRace: ((plan: unknown, how: object) => runRace!(plan, { ...how, now: () => new Date("2026-12-12T06:00:00.400Z") })) as unknown as RaceKit["runRace"] } });
  const { body } = await race(ask);
  const got = await ask("POST", { do: "sign", race: body.id, model: "made-up/sure", typed: "kind-of" });
  assert.equal(got.status, 200, JSON.stringify(got.body));
});

test("nothing is signed without the rule's name, by another admin, for a model with no line, or for a race that is not there", async () => {
  const { ask } = setUp();
  const { body } = await race(ask);
  const before = gitHub.messages().length;
  const sign = { do: "sign", race: body.id, model: "made-up/sure", typed: "kind-of" };
  for (const more of [{ typed: "" }, { typed: "yes" }, { typed: "kind" }, { typed: undefined }, { model: "made-up/keeps" }, { race: "00000000-0000-0000-0000-000000000000" }, { race: "x' or '1'='1" }, { race: undefined }]) assert.ok((await ask("POST", { ...sign, ...more })).status >= 400, JSON.stringify(more));
  const bo = await setUp({ login: "bo" }).ask("POST", sign);
  assert.match(bo.body.why, /Only ana gives a yes here/);
  assert.equal(gitHub.messages().length, before);
});

test("one who took the owner's handle and was made an admin here signs nothing in it, though the rules repo knows the owner by the handle alone", async () => {
  const { ask } = setUp();
  const { body } = await race(ask);
  const before = gitHub.messages().length;
  const sign = { do: "sign", race: body.id, model: "made-up/sure", typed: "kind-of" };
  const taker = await setUp({ who: () => ({ login: "ana", githubId: "99", role: "admin" }) }).ask("POST", sign);
  assert.deepEqual([taker.status, taker.body.why], [403, NOT_PROVED_YES]);
  assert.equal(gitHub.messages().length, before);
  // The owner, by GitHub's number, signs the very same line.
  assert.equal((await ask("POST", sign)).status, 200);
  assert.ok(gitHub.messages().length > before);
});

test("a line changed in the database after the race is refused", async () => {
  const { ask } = setUp();
  const { body } = await race(ask);
  await db.query("update lines_races set run = jsonb_set(run, '{models,0,line,call}', '0.01') where id = $1", [body.id]);
  const got = await ask("POST", { do: "sign", race: body.id, model: "made-up/sure", typed: "kind-of" });
  assert.deepEqual([got.status, /changed since the race/.test(got.body.why)], [409, true]);
});

test("a rule whose words changed since the race is not signed", async () => {
  const { ask } = setUp();
  const { body } = await race(ask);
  const next = { ...RULE, question: "Pick something else." };
  gitHub.someoneElse("rules/kind-of/rule.json", JSON.stringify(next));
  gitHub.someoneElse("rules/yeses.json", JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [{ kind: "accept", rule: "kind-of", by: "ana", at: RULE.acceptedAt, words: await wordsFingerprint(next as never) }] }));
  const got = await ask("POST", { do: "sign", race: body.id, model: "made-up/sure", typed: "kind-of" });
  assert.deepEqual([got.status, got.body.stale], [409, true]);
});

test("no database, and a race that breaks, are said plainly, and say nothing else", async (t) => {
  t.mock.method(console, "error", () => {});
  const down = setUp({ kit: { pool: () => { throw Object.assign(new Error(`no database, with ${TOKEN}`), { code: "ECONNREFUSED" }); } } });
  const got = await race(down.ask);
  assert.deepEqual([got.status, asked], [503, 0]);
  assert.equal((await down.ask("GET")).status, 503);
  const broke = await race(setUp({ kit: { runRace: async () => { throw new Error(`broke with ${TOKEN}`); } } }).ask);
  assert.deepEqual([broke.status, broke.body.run], [200, null]);
  for (const r of [got, broke]) assert.ok(!JSON.stringify(r.body).includes(TOKEN));
  // And it does not hold up the next.
  assert.equal((await race(setUp().ask)).status, 200);
});

test("a press that is not one is refused before anything is read", async () => {
  const { ask } = setUp();
  for (const b of ["", "{", "[]", {}, { do: "run" }, { do: "nothing", ...WANT }, { do: "plan", ...WANT, rule: "../x" }, { do: "plan", ...WANT, models: [] }, { do: "plan", ...WANT, models: ["x"] }, { do: "plan", ...WANT, models: Array(11).fill("a/b") }, { do: "plan", ...WANT, from: "https://evil.example" }, { do: "plan", ...WANT, most: 501 }, { do: "plan", ...WANT, most: 0.5 }, { do: "run", ...WANT, capUsd: "1", estimateUsd: 1 }, { do: "run", ...WANT, capUsd: -1, estimateUsd: 1 }, { do: "run", ...WANT, capUsd: Number.NaN, estimateUsd: 1 }]) assert.equal((await ask("POST", b)).status, 400, JSON.stringify(b));
  assert.deepEqual([asked, gitHub.calls], [0, []]);
});

test("every route there is needs an admin", async () => {
  const { routes } = setUp({ login: null });
  const open = [];
  for (const r of routes) {
    const res = await r.handler(new Request(ADDRESS + r.path, { method: r.method, headers: { origin: ADDRESS } }));
    if (res.status !== 401) open.push(`${r.method} ${r.path}`);
  }
  // The sign-in's own eight, which are for anyone, and the setup page's four. This copy's owner.json names its owner, so the setup
  // page is closed for good, way (b): each of its routes answers only the locked line, a 403, never a 401. A new one stops here.
  // And the sign-in server for agents' seven, G2 redone: an agent calls the token route with no session, and authorize sends a stranger
  // to sign in. Each has its own guard: agent-sign-in.test.ts.
  assert.deepEqual(open.sort(), ["GET /.well-known/oauth-authorization-server/eve/v1/lines/auth", "GET /eve/v1/lines/auth/callback/github", "GET /eve/v1/lines/auth/callback/google", "GET /eve/v1/lines/auth/jwks", "GET /eve/v1/lines/auth/oauth2/authorize", "GET /eve/v1/lines/refused", "GET /eve/v1/lines/setup", "GET /eve/v1/lines/setup/made", "GET /eve/v1/lines/setup/repos", "GET /eve/v1/lines/sign-in", "GET /eve/v1/lines/who", "POST /eve/v1/lines/auth/oauth2/authorize", "POST /eve/v1/lines/auth/oauth2/consent", "POST /eve/v1/lines/auth/oauth2/revoke", "POST /eve/v1/lines/auth/oauth2/token", "POST /eve/v1/lines/setup", "POST /eve/v1/lines/sign-in/code", "POST /eve/v1/lines/sign-in/enter", "POST /eve/v1/lines/sign-out"]);
});

// The orchestrator's call, Dec 11, 3:45 p.m.: a race's cases may come from a repo of their own, which is only ever read.
test("LINES_CASES_REPO names where a race's cases come from, LINES_REPO when it is unset, and nothing is ever written there", async () => {
  const reads: string[] = [];
  const named = (repo: string) => ({ closedIssues: (r: string, { token }: { token: string }) => (reads.push(r), closedIssues!(r, { token, send: (async (url: string, init?: RequestInit) => {
    assert.equal(init?.method ?? "GET", "GET", "a race only reads its cases repo");
    return url.includes(`/repos/${repo}/issues?`) ? Response.json(ISSUES.slice((Number(/&page=(\d+)/.exec(url)?.[1]) - 1) * 100, Number(/&page=(\d+)/.exec(url)?.[1]) * 100)) : Response.json({ private: false });
  }) as typeof fetch })) });
  const theirs = setUp({ env: { LINES_CASES_REPO: "public-org/history" }, kit: named("public-org/history") as never });
  const before = gitHub.calls.filter((c) => !c.startsWith("GET ")).length;
  const { status, body } = await race(theirs.ask);
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal((await theirs.ask("GET")).body.repo, "public-org/history");
  const own = setUp({ kit: named("ana/shop") as never });
  await own.ask("POST", { do: "plan", ...WANT });
  assert.deepEqual([...new Set(reads)], ["public-org/history", "ana/shop"]);
  // Nothing went to the rules' own repo either: a race writes only its row in the database.
  assert.equal(gitHub.calls.filter((c) => !c.startsWith("GET ")).length, before);
  for (const bad of ["", "a/b/c", "../x", "x"]) assert.equal((await setUp({ env: { LINES_CASES_REPO: bad, LINES_REPO: "" } }).ask("POST", { do: "plan", ...WANT })).status, 409, bad);
});

// wb-14: a person labels a rule's cases, one closed issue at a time, and a race may use their labels.
const labeling = (how: How = {}) => {
  const { routes } = setUp(how);
  return async (method: "GET" | "POST", body?: unknown, query = "?rule=kind-of", headers: Record<string, string> = { origin: ADDRESS }) => {
    const route = routes.find((r) => r.method === method && r.path === LABELS) ?? assert.fail("no route");
    const res = await route.handler(new Request(ADDRESS + LABELS + (method === "GET" ? query : ""), { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    return { status: res.status, body: (await res.json()) as any };
  };
};

test("labeling reads only as many issues as it needs: the labeled ones and forty more", async () => {
  const asked: (number | undefined)[] = [];
  const ask = labeling({ kit: { closedIssues: (repo: string, reader: { token: string }, most?: number) => (asked.push(most), closedIssues!(repo, { ...reader, send: (async (url: string) => (url.endsWith("/repos/ana/shop") ? Response.json({ private: true }) : Response.json(ISSUES.slice(0, 100)))) as typeof fetch }, most)) } as never });
  await ask("GET");
  await ask("POST", { do: "label", rule: "kind-of", case: "ana/shop#1", option: "bug" });
  await ask("GET");
  assert.deepEqual(asked, [40, 41]);
});

test("labeling shows the next closed issues and the rule's options, keeps each label in Lines' own store, and writes nothing to GitHub", async () => {
  const ask = labeling();
  const first = await ask("GET");
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual([first.body.repo, first.body.labeled, first.body.options.map((o: any) => o.id), first.body.next.length, first.body.next[0].id], ["ana/shop", 0, ["bug", "idea"], 10, "ana/shop#1"]);
  assert.equal(first.body.next[0].body, SECRET_WORDS);
  const before = gitHub.calls.filter((c) => !c.startsWith("GET ")).length;
  for (const [n, option] of [[1, "bug"], [2, "idea"], [3, "bug"]] as const) assert.equal((await ask("POST", { do: "label", rule: "kind-of", case: `ana/shop#${n}`, option })).status, 200);
  // A label given again takes the first one's place, and null takes it back.
  await ask("POST", { do: "label", rule: "kind-of", case: "ana/shop#3", option: "idea" });
  await ask("POST", { do: "label", rule: "kind-of", case: "ana/shop#2", option: null });
  const next = await ask("GET");
  assert.deepEqual([next.body.labeled, next.body.byOption, next.body.next[0].id], [2, { bug: 1, idea: 1 }, "ana/shop#2"]);
  // Only each issue's name and its label: never a word of it.
  const kept = JSON.stringify((await db.query("select * from lines_labels")).rows);
  assert.ok(!kept.includes(SECRET_WORDS) && kept.includes("ana/shop#1"));
  assert.equal(gitHub.calls.filter((c) => !c.startsWith("GET ")).length, before);
});

test("only an option of the rule, on an issue of the cases repo, by an admin, from this page", async () => {
  const ask = labeling();
  for (const bad of [{ do: "label", rule: "kind-of", case: "ana/shop#1", option: "maybe" }, { do: "label", rule: "kind-of", case: "other/repo#1", option: "bug" }, { do: "label", rule: "kind-of", case: "ana/shop#0", option: "bug" }, { do: "label", rule: "no-such", case: "ana/shop#1", option: "bug" }, { do: "label", rule: "kind-of", case: "ana/shop#1" }]) assert.ok([400, 404].includes((await ask("POST", bad)).status), JSON.stringify(bad));
  assert.equal((await ask("POST", { do: "label", rule: "kind-of", case: "ana/shop#1", option: "bug" }, "", {})).status, 403);
  assert.equal((await labeling({ login: null })("GET")).status, 401);
  // A member reads, chats, and drafts: no labeling.
  const member = labeling({ login: "mallory", role: "member" });
  assert.deepEqual([(await member("GET")).status, (await member("POST", { do: "label", rule: "kind-of", case: "ana/shop#1", option: "bug" })).status], [403, 403]);
  assert.deepEqual((await db.query("select * from lines_labels")).rows, []);
});

test("a race on a person's labels races on those cases alone, by their answers, not the issues' own labels", async () => {
  const ask = labeling();
  // Issue 1 is labeled bug on GitHub: the person says idea, and theirs is the answer.
  for (const [n, option] of [[1, "idea"], [2, "idea"], [3, "bug"]] as const) await ask("POST", { do: "label", rule: "kind-of", case: `ana/shop#${n}`, option });
  const { ask: racing } = setUp();
  const plan = await racing("POST", { do: "plan", ...WANT, from: "labels" });
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  assert.deepEqual([plan.body.cases, plan.body.byOption], [3, { idea: 2, bug: 1 }]);
  assert.deepEqual((await racing("GET")).body.labeled, { "kind-of": 3 });
  await db.query("delete from lines_labels");
  assert.equal((await racing("POST", { do: "plan", ...WANT, from: "labels" })).status, 409);
});

// The orchestrator's call, Dec 12, A: a run races exactly the cases its plan was stated on, kept in this server's memory alone.
// Live, the second read of vercel/eve took 65 seconds before a race's row or its first model call.
const counted = () => {
  const n = { reads: 0 };
  const closed = ((repo: string, reader: { token: string }, most?: number) =>
    (n.reads++, closedIssues!(repo, { ...reader, send: (async (url: string) => (url.endsWith("/repos/ana/shop") ? Response.json({ private: true }) : Response.json(ISSUES.slice((Number(/&page=(\d+)/.exec(url)?.[1]) - 1) * 100, Number(/&page=(\d+)/.exec(url)?.[1]) * 100)))) as typeof fetch }, most))) as unknown as RaceKit["closedIssues"];
  return { n, closed };
};
const runOf = (planned: { body: any }, more: object = {}) => ({ do: "run", ...WANT, estimateUsd: planned.body.estimateUsd, capUsd: 0.05, plan: planned.body.plan, ...more });

test("a run after its plan reads GitHub no second time, races its cases, and writes its row before its first model call", async () => {
  const { n, closed } = counted();
  let rowsAtFirstAsk: number | null = null;
  const { ask } = setUp({
    kit: { closedIssues: closed },
    ask: async (...a: any[]) => {
      rowsAtFirstAsk ??= (await db.query("select * from lines_races where ended_at is null")).rows.length;
      return mockAsk!(...a).then((r: object) => ({ ...r, costUsd: 0.00002 }));
    },
  });
  const planned = await ask("POST", { do: "plan", ...WANT });
  assert.equal(typeof planned.body.plan, "string");
  const ran = await ask("POST", runOf(planned));
  assert.equal(ran.status, 200, JSON.stringify(ran.body));
  assert.deepEqual([n.reads, ran.body.run.models[0].asked, rowsAtFirstAsk], [1, planned.body.cases, 1]);
  // Used once: the same plan named again gives the same race, and reads and calls nothing.
  assert.deepEqual([(await ask("POST", runOf(planned))).body.id, n.reads], [ran.body.id, 1]);
});

test("a run with no plan, or one for other models or another count, reads again, as before", async () => {
  const { n, closed } = counted();
  const { ask } = setUp({ kit: { closedIssues: closed } });
  for (const more of [{ plan: undefined }, { models: ["made-up/sure", "made-up/keeps"] }, { most: 100 }]) {
    const planned = await ask("POST", { do: "plan", ...WANT });
    const before = n.reads;
    const ran = await ask("POST", runOf(planned, more));
    assert.equal(n.reads, before + 1, JSON.stringify(more));
    assert.ok([200, 409].includes(ran.status), JSON.stringify(ran.body));
  }
});

test("another admin cannot use a plan; one past ten minutes is gone; the twenty-first pushes out the oldest", async () => {
  const { n, closed } = counted();
  let at = Date.parse("2026-12-12T18:00:00.000Z");
  let who = { login: "ana", githubId: "7" };
  const { ask } = setUp({ kit: { closedIssues: closed }, who: () => who, clock: () => at, ask: (...a: any[]) => mockAsk!(...a).then((r: object) => ({ ...r, costUsd: 0.00002 })) });
  const used = async (planned: { body: any }) => {
    const before = n.reads;
    await ask("POST", runOf(planned));
    await db.query("update lines_races set ended_at = now() where ended_at is null");
    return n.reads === before;
  };
  // bo, an admin too, names ana's plan.
  const anas = await ask("POST", { do: "plan", ...WANT });
  who = { login: "bo", githubId: "8" };
  const [before, got] = [n.reads, await ask("POST", runOf(anas))];
  assert.deepEqual([got.status, n.reads], [400, before]);
  who = { login: "ana", githubId: "7" };
  // Ten minutes and a second.
  const old = await ask("POST", { do: "plan", ...WANT });
  at += 10 * 60_000 + 1000;
  assert.equal(await used(old), false);
  // Twenty-one plans: the first is gone, the last is kept.
  const plans = [];
  for (let i = 0; i < 21; i++) plans.push(await ask("POST", { do: "plan", ...WANT }));
  assert.equal(await used(plans[0]!), false);
  assert.equal(await used(plans[20]!), true);
});

test("a plan's case words reach no database row, no log, and no answer", async () => {
  const said: string[] = [];
  const real = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  for (const k of Object.keys(real) as (keyof typeof real)[]) console[k] = (...a: unknown[]) => void said.push(a.map(String).join(" "));
  try {
    const { ask } = setUp();
    const planned = await ask("POST", { do: "plan", ...WANT });
    const ran = await ask("POST", runOf(planned));
    const kept = JSON.stringify((await db.query("select * from lines_races")).rows);
    for (const text of [JSON.stringify(planned.body), JSON.stringify(ran.body), kept, said.join("\n")]) assert.ok(!text.includes(SECRET_WORDS));
  } finally {
    Object.assign(console, real);
  }
});

// Nate's words, Dec 12: "some kind of racing visual". The race keeps its progress on its row as calls come back.
test("a race keeps its progress on its row as calls come back, numbers only, and the page may read it while it runs", async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  let asked = 0;
  const { ask } = setUp({
    ask: async (...a: any[]) => {
      // The first ten come back at once; the rest wait until the test has looked.
      if (++asked > 10) await held;
      return mockAsk!(...a).then((r: object) => ({ ...r, costUsd: 0.00002 }));
    },
  });
  const planned = await ask("POST", { do: "plan", ...WANT });
  const running = ask("POST", runOf(planned));
  let seen: any = null;
  for (let i = 0; i < 40 && !(seen?.progress?.back >= 10); i++) {
    await new Promise((r) => setTimeout(r, 100));
    seen = (await ask("GET")).body.races.find((r: any) => r.endedAt === null) ?? null;
  }
  assert.ok(seen, "the race shows while it runs");
  assert.deepEqual([seen.run, seen.progress.calls, seen.progress.models[0].id, seen.progress.models[0].calls], [null, 200, "made-up/sure", 200]);
  assert.ok(seen.progress.back >= 10 && seen.progress.back < 200, String(seen.progress.back));
  release();
  const done = await running;
  assert.equal(done.status, 200);
  const p = done.body.progress;
  assert.deepEqual([p.back, p.models[0].back, p.models[0].right, p.models[0].failed, p.models[0].dropped], [200, 200, done.body.run.models[0].right, 0, false]);
  assert.ok(Math.abs(p.spentUsd - 200 * 0.00002) < 1e-9);
  assert.ok(!JSON.stringify(p).includes(SECRET_WORDS) && !JSON.stringify(p).includes("ana/shop#"));
});

/** A clock of its own, and timers on it. With `drift`, time moves a little between any two reads; with `early`, a timer fires before its time. */
function madeUpClock({ drift = 0, early = 0 } = {}) {
  let t = 1_000;
  const timers: { at: number; f: () => void }[] = [];
  const run = (to: number) => {
    for (let next = timers.sort((a, b) => a.at - b.at)[0]; next && next.at <= to; next = timers.sort((a, b) => a.at - b.at)[0]) {
      timers.splice(timers.indexOf(next), 1);
      t = Math.max(t, next.at);
      next.f();
    }
    t = Math.max(t, to);
  };
  return {
    now: () => (t += drift) - drift,
    later: (f: () => void, wait: number) => {
      const timer = { at: t + (wait > early ? wait - early : wait), f };
      timers.push(timer);
      return () => void (timers.includes(timer) && timers.splice(timers.indexOf(timer), 1));
    },
    run,
    waiting: () => timers.length,
  };
}

test("a write comes at once, then as soon as 250 ms has passed and never sooner, whatever the clock and the timers do", () => {
  for (const how of [{}, { drift: 1 }, { early: 1 }, { drift: 1, early: 2 }]) {
    const clock = madeUpClock(how);
    const at: number[] = [];
    const { soon, stop } = atMostEvery(250, (t) => at.push(t), clock);
    // A call back every 10 ms, for two seconds.
    for (let t = 1_000; t <= 3_000; t += 10) {
      clock.run(t);
      soon();
    }
    const gaps = at.slice(1).map((t, i) => t - at[i]!);
    assert.equal(at[0], 1_000, "the first at once");
    assert.ok(gaps.every((g) => g >= 250), `${JSON.stringify(how)}: ${gaps}`);
    assert.ok(gaps.every((g) => g <= 260), `as soon as it may, ${JSON.stringify(how)}: ${gaps}`);
    assert.ok(at.length >= 7, `${JSON.stringify(how)}: ${at.length} writes`);
    stop();
    assert.equal(clock.waiting(), 0);
  }
});

// Nate's "now" order of Dec 17, part 3: "the server writes progress as calls come back, at most every 250 ms".
test("progress is written as calls come back, the first at once, then at most every 250 ms, each numbered and timed", async () => {
  const writes: { seq: number; at: number; back: number; last: boolean }[] = [];
  const pool = poolOver(db) as { query(sql: string, values?: unknown[]): Promise<unknown> };
  const spy = {
    query: async (sql: string, values: unknown[] = []) => {
      if (/set progress = \$2 /.test(sql)) writes.push({ ...JSON.parse(String(values[1])), last: false });
      if (/progress = \$4 /.test(sql)) writes.push({ ...JSON.parse(String(values[3])), last: true });
      return pool.query(sql, values);
    },
  };
  // 200 calls back over 1.2 s, steadily, by the clock: the nth is back no sooner than 6n ms after the first was asked. Waits added up do not
  // hold it, since a short one takes 6 ms or 16 by what else this machine runs, and then the race was over before a third write.
  let [began, nth] = [0, 0];
  const { ask } = setUp({
    ask: async (...a: any[]) => {
      began ||= Date.now();
      const due = began + ++nth * 6;
      do await new Promise((r) => setTimeout(r, Math.max(1, due - Date.now())));
      while (Date.now() < due);
      return mockAsk!(...a).then((r: object) => ({ ...r, costUsd: 0.00002 }));
    },
    kit: { pool: () => spy as never },
  });
  const done = await race(ask);
  assert.equal(done.status, 200);
  // Numbered from 0 with no gap, so the Work pane can read them as one run's events.
  assert.deepEqual(writes.map((w) => w.seq), writes.map((_, i) => i));
  assert.deepEqual([writes[0]!.back, writes.at(-1)!.last, writes.at(-1)!.back], [0, true, 200]);
  // Each names when the first was written, at the grid.
  assert.ok(writes.every((w) => (w as { from?: number }).from === writes[0]!.at));
  // While it runs, never two writes closer than 250 ms. That one always comes as soon as it may is held by the test above, on a clock of
  // its own: here the machine may be busy, and a busy machine writes late.
  const going = writes.filter((w) => !w.last);
  for (const [i, w] of going.entries()) if (i > 0) assert.ok(w.at - going[i - 1]!.at >= 250, `writes ${i - 1} and ${i} were ${w.at - going[i - 1]!.at} ms apart`);
  assert.ok(going.length > 2, `${going.length} writes while it ran`);
  assert.ok(going.every((w, i) => i === 0 || w.back >= going[i - 1]!.back));
  assert.equal(done.body.progress.seq, writes.length - 1);
});

test("a model whose first call fails is out of the race, and a failed call is back and never right", async () => {
  const { ask } = setUp({ ask: async (_m: unknown, ...a: any[]) => ({ reading: { pick: null, probability: null, modelId: null }, costUsd: 0, ms: 1, error: "made up" }) as never });
  const planned = await ask("POST", { do: "plan", ...WANT });
  const done = await ask("POST", runOf(planned));
  const [m] = done.body.progress.models;
  assert.deepEqual([m.dropped, m.right, m.failed >= 1, m.back === m.failed], [true, 0, true, true]);
});

// The cases of a public repo, for one with no GitHub, by the orchestrator's call, Dec 16: Lines' App's token first; if GitHub refuses
// that read, once more with no token, GET only, and only for a public repo that is not the rules repo.

/** A GitHub that refuses the App's token for one repo, and answers anyone with no token, and what it was asked, with or without one. */
const casesGitHub = (repo: string, { hidden = false, refuseToken = true, spent = false } = {}) => {
  const asked: string[] = [];
  const send = (async (url: string, init?: RequestInit) => {
    const auth = new Headers(init?.headers).has("authorization");
    asked.push(`${init?.method ?? "GET"} ${auth ? "token" : "none"} ${url.replace("https://api.github.com", "")}`);
    // Anyone may search a public repo's closed issues: with no token that is how they are read, the engine's way of Dec 19.
    const page = Number(/&page=(\d+)/.exec(url)?.[1] ?? "1");
    if (!auth && spent) return Response.json({ message: "API rate limit exceeded" }, { status: 403, headers: { "x-ratelimit-remaining": "0" } });
    if (!auth && !hidden && url.includes(`/search/issues?q=repo%3A${encodeURIComponent(repo)}%20`)) return Response.json({ total_count: ISSUES.length, incomplete_results: false, items: ISSUES.slice((page - 1) * 100, page * 100) });
    if (!url.includes(`/repos/${repo}`)) return Response.json({}, { status: 404 });
    if (auth && refuseToken) return Response.json({ message: "Resource not accessible by integration" }, { status: 403 });
    if (url.endsWith(`/repos/${repo}`)) return Response.json({ private: hidden });
    return Response.json(ISSUES.slice((Number(/&page=(\d+)/.exec(url)?.[1]) - 1) * 100, Number(/&page=(\d+)/.exec(url)?.[1]) * 100));
  }) as typeof fetch;
  return { asked, kit: { closedIssues: (r: string, { token }: { token: string }, most?: number) => closedIssues!(r, { token, send }, most) } };
};
/** One with no GitHub: a Lines account, an admin by the owner's yes. */
const noGitHub = (repo: string, more: Parameters<typeof casesGitHub>[1] = {}, env: Env = {}) => {
  const g = casesGitHub(repo, more);
  const s = setUp({ env: { LINES_CASES_REPO: repo, ...env }, who: () => ({ id: "Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu", name: "Dana", email: "dana@example.com", emailVerified: true, role: "admin" }), appToken: async () => TOKEN, kit: g.kit as never });
  return { ...s, asked: g.asked };
};

test("one with no GitHub races a public repo the App's token may not read: GitHub refuses it, and one read with no token takes its cases", async () => {
  const { ask, asked } = noGitHub("public-org/history");
  const { status, body } = await ask("POST", { ...WANT, do: "plan" });
  assert.equal(status, 200, JSON.stringify(body));
  // The App's token first, refused; then GET with no token, of that repo alone.
  assert.equal(asked[0], "GET token /repos/public-org/history");
  assert.ok(asked.length > 1 && asked.slice(1).every((a) => a.startsWith("GET none /repos/public-org/history") || a.startsWith("GET none /search/issues?q=repo%3Apublic-org%2Fhistory%20is%3Aissue%20is%3Aclosed&")), asked.join("\n"));
  // How much was read is said beside the cost, before anything is asked of a model, in the words the command line says too.
  assert.match(String(body["read"]), /^Read (all [\d,]+|the newest [\d,]+( of [\d,]+)?) closed issues\./);
});

test("where GitHub's reads with no sign-in are spent, the person is told so, and when to try again, and not the App's own refusal", async () => {
  const { ask } = noGitHub("public-org/history", { spent: true });
  const { status, body } = await ask("POST", { ...WANT, do: "plan" });
  assert.notEqual(status, 200);
  assert.match(JSON.stringify(body), /read only so much at a time, and that is spent\. Try again in /);
});

test("the retry is never for the rules repo, never for a private repo, and never when the token's read worked", async () => {
  // The rules repo: the App's token is made for it, so a refusal there stands.
  const rules = noGitHub("ana/lines");
  assert.notEqual((await rules.ask("POST", { ...WANT, do: "plan" })).status, 200);
  assert.deepEqual(rules.asked.filter((a) => a.includes(" none ")), []);
  // A private repo: one read with no token finds it so, and its cases are never taken.
  const hidden = noGitHub("public-org/secret", { hidden: true });
  const got = await hidden.ask("POST", { ...WANT, do: "plan" });
  assert.notEqual(got.status, 200);
  assert.ok(!JSON.stringify(got.body).includes("cases"));
  // The token's read worked: one read, by the token, and none without.
  const fine = noGitHub("public-org/history", { refuseToken: false });
  assert.equal((await fine.ask("POST", { ...WANT, do: "plan" })).status, 200);
  assert.deepEqual(fine.asked.filter((a) => a.includes(" none ")), []);
});

test("one with GitHub of their own is never retried with no token: their own token's refusal stands", async () => {
  const g = casesGitHub("public-org/history");
  const { ask } = setUp({ env: { LINES_CASES_REPO: "public-org/history" }, kit: g.kit as never });
  assert.notEqual((await ask("POST", { ...WANT, do: "plan" })).status, 200);
  assert.deepEqual(g.asked.filter((a) => a.includes(" none ")), []);
});

// A database that goes silent as a race begins. Nothing was called, so the race that never began may not keep the next one waiting.
const SOON = { ms: 60, every: 20, pause: 5 };
const QUICK = { begin: SOON, save: SOON };
const INSERT = /^insert into lines_races/;
const BEGUN = /^update lines_races set progress = \$2 /;
const rowsNow = async () => (await db.query<{ ended: boolean; why: string | null }>("select ended_at is not null as ended, why from lines_races order by started_at")).rows;
const NEVER_BEGAN = "It did not begin, since this Lines could not reach its database. Nothing was called.";

for (const [when, at] of [["its row is made", INSERT], ["it is marked as begun", BEGUN]] as const)
  for (const done of [true, false])
    test(`the answer is lost as ${when}, ${done ? "after" : "before"} it was done: nothing is called, and the next race begins at once`, async (t) => {
      const logged = t.mock.method(console, "error", () => {});
      const silent = silentPool(dbPool(), { at, done, times: 1 });
      const { ask } = setUp({ kit: { pool: () => silent, waits: QUICK } });
      const got = await inMadeUpTime(t, () => race(ask));
      assert.deepEqual([got.status, got.body.why, asked, silent.lost], [503, "This Lines could not reach its database. Nothing was called. Try again in a minute.", 0, 1]);
      assert.deepEqual(logged.mock.calls.map((c) => c.arguments), [["POST /eve/v1/lines/race failed at race, asking the database: Error"]]);
      // Where the row was made, it has ended, and says why.
      assert.deepEqual(await rowsNow(), at === INSERT && !done ? [] : [{ ended: true, why: NEVER_BEGAN }]);
      assert.equal((await race(ask)).status, 200);
    });

test("the database stays silent: the race that never began ends as soon as the database answers, at a look or at the next press", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const next of ["look", "press"] as const) {
    await db.query("delete from lines_races");
    const silent = silentPool(dbPool(), { at: INSERT, done: true });
    // From the row on, every question is met by silence.
    const pool = { query: (sql: string, values: unknown[] = []) => (silent.lost ? silentPool(dbPool(), { done: false }) : silent).query(sql, values) };
    let answers = false;
    const { ask } = setUp({ kit: { pool: () => (answers ? dbPool() : pool) as never, waits: QUICK } });
    assert.equal((await race(ask)).status, 503);
    assert.deepEqual(await rowsNow(), [{ ended: false, why: null }]);
    assert.equal((await ask("GET")).status, 503, "still silent");
    answers = true;
    if (next === "press") assert.equal((await race(ask)).status, 200);
    else {
      const [seen] = (await ask("GET")).body.races;
      assert.deepEqual([seen.why, seen.run, typeof seen.endedAt], [NEVER_BEGAN, null, "string"]);
      assert.deepEqual(await rowsNow(), [{ ended: true, why: NEVER_BEGAN }]);
    }
  }
});

test("another copy of the server, which knows nothing of it, waits a minute for a race that never began, and never for one that did", async () => {
  const row = (ago: string, progress: object | null) => db.query("insert into lines_races (id, rule, by, cap_usd, started_at, progress) values ('other', 'kind-of', 'bo', 0.05, now() - $1::interval, $2)", [ago, progress && JSON.stringify(progress)]);
  const begun = { calls: 5, back: 0, spentUsd: 0, capUsd: 0.05, models: [] };
  for (const [ago, progress, ended] of [["20 seconds", null, false], ["2 minutes", null, true], ["2 minutes", begun, false], ["7 minutes", begun, true]] as const) {
    await db.query("delete from lines_races");
    await row(ago, progress);
    const { ask } = setUp();
    const about = `${ago} ago, ${progress ? "begun" : "never begun"}`;
    // A page that looks is told the same, though a look writes nothing.
    const [seen] = (await ask("GET")).body.races;
    assert.deepEqual([seen.endedAt !== null, seen.why], [ended, !ended ? null : progress ? "It was cut off." : NEVER_BEGAN], about);
    assert.deepEqual(await rowsNow(), [{ ended: false, why: null }], about);
    assert.equal((await race(ask)).status, ended ? 200 : 409, about);
  }
});

test("a race whose row was ended before it was marked as begun calls nothing", async (t) => {
  t.mock.method(console, "error", () => {});
  const pool = dbPool();
  const { ask } = setUp({ kit: { pool: () => ({ query: async (sql: string, values: unknown[] = []) => (BEGUN.test(sql) && (await db.query("update lines_races set ended_at = now(), why = 'made up'")), pool.query(sql, values)) }) as never, waits: QUICK } });
  const got = await race(ask);
  assert.deepEqual([got.status, got.body.why, asked], [500, "Lines could not do that. Nothing was called. Try again in a minute.", 0]);
});

test("the walk's made-up database holds what no press of these tests comes to: a race that has ended, one that a later press began, and two rules raced at once", async () => {
  const run = JSON.stringify({ ranAt: NOW, rows: [] });
  const rows: [string, string, string, boolean, object | null, string | null][] = [
    ["ended", "kind-of", "1 hour", true, { from: 1 }, null],
    ["later", "kind-of", "1 minute", false, { from: 2 }, null],
    ["mine", "kind-of", "3 hours", true, null, run],
    ["theirs", "half", "2 hours", true, null, run],
  ];
  for (const [id, rule, ago, over, progress, kept] of rows)
    await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, ended_at, progress, run) values ($1, $2, 'ana', 0.05, now() - $3::interval, case when $4::boolean then now() end, $5, $6)", [id, rule, ago, over, progress && JSON.stringify(progress), kept]);
  const { query } = dbPool();
  await query("update lines_races set progress = $2 where id = $1 and ended_at is null", ["ended", JSON.stringify({ from: 9 })]);
  await query("update lines_races set ended_at = now(), why = $2, progress = null where id = $1 and ended_at is null and (progress is null or progress->>'from' = $3)", ["later", "made up", "1"]);
  const seen = (await db.query<{ id: string; why: string | null; progress: { from: number } | null }>("select id, why, progress from lines_races order by id")).rows;
  assert.deepEqual(seen.map((r) => [r.id, r.why, r.progress?.from]), [["ended", null, 1], ["later", null, 2], ["mine", null, undefined], ["theirs", null, undefined]]);
  // Each rule's own, though the other's ran at that very time and began later.
  assert.equal((await query("select run from lines_races where rule = $1 and run is not null and run->>'ranAt' = any($2::text[]) order by started_at desc limit 1", ["kind-of", [NOW]])).rows.length, 1);
  await db.query("delete from lines_races where id = 'mine'");
  assert.deepEqual((await query("select run from lines_races where rule = $1 and run is not null and run->>'ranAt' = any($2::text[]) order by started_at desc limit 1", ["kind-of", [NOW]])).rows, []);
});

// A race that is paid for is never lost: Lines asks again to keep its end, gives what it found all the same, and never runs one twice.
const SAVED = /^update lines_races set ended_at = .* run = \$3/;
const MAY_NOT = "This Lines could not reach its database. This race may not be kept. What it found is here until you close it. Its lines cannot be signed. Open it again in a minute to see.";
const NOT_KNOWN = "That is not a press Lines knows. Nothing was called.";

for (const done of [true, false])
  test(`the answer is lost as a race's end is kept, ${done ? "after" : "before"} it was done: it is asked again, and the race is kept once`, async (t) => {
    const silent = silentPool(dbPool(), { at: SAVED, done, times: 2 });
    const { ask } = setUp({ kit: { pool: () => silent, waits: QUICK } });
    const got = await inMadeUpTime(t, () => race(ask));
    assert.deepEqual([got.status, got.body.notKept, got.body.run.models[0].right, silent.lost, asked], [200, undefined, 200, 2, 200]);
    const [seen, ...more] = (await ask("GET")).body.races;
    assert.deepEqual([seen, more], [got.body, []]);
  });

test("the database stays silent as a race ends: what it found is given all the same, and it is kept as soon as the database answers", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const silent = silentPool(dbPool(), { at: SAVED, done: false });
  const { ask } = setUp({ kit: { pool: () => silent, waits: QUICK } });
  const planned = await ask("POST", { do: "plan", ...WANT });
  const got = await ask("POST", runOf(planned));
  assert.deepEqual([got.status, got.body.notKept, got.body.run.models[0].right, got.body.run.rows], [200, MAY_NOT, 200, undefined]);
  // What was spent is said either way, and it is as a kept race reads.
  assert.ok(got.body.run.spentUsd > 0 && got.body.progress.spentUsd > 0);
  assert.deepEqual([got.body.id, got.body.rule, got.body.by, got.body.why, got.body.progress.back], [planned.body.plan, "kind-of", "ana", null, 200]);
  assert.ok(Date.parse(got.body.endedAt) >= Date.parse(got.body.startedAt));
  assert.ok(!JSON.stringify(got.body).includes("ana/shop#"));
  assert.deepEqual(logged.mock.calls.map((c) => c.arguments), [["POST /eve/v1/lines/race failed at result, asking the database: Error"]]);
  assert.ok(silent.lost > 1, `${silent.lost} tries`);

  // Still silent: a look says so, and a second press does not say that nothing was called, since Lines cannot tell.
  assert.equal((await ask("GET")).status, 503);
  const unsure = await ask("POST", runOf(planned));
  assert.deepEqual([unsure.status, unsure.body.why, asked], [503, "This Lines could not reach its database. It cannot tell whether this race was run. Press Race again in a minute: one that was run is not run again.", 200]);
  silent.back();
  const [seen] = (await ask("GET")).body.races;
  assert.deepEqual([seen.run, seen.why, seen.notKept], [got.body.run, null, undefined]);
  // And a second press gives it, and calls no model.
  const again = await ask("POST", runOf(planned));
  assert.deepEqual([again.status, again.body, asked], [200, seen, 200]);
});

test("a race that broke, with the database silent, says why and what is known to be spent", async (t) => {
  t.mock.method(console, "error", () => {});
  const runs: RaceKit["runRace"] = async (_plan, { onRow }) => (onRow!({ model: "made-up/sure", pick: "bug", truth: "bug", usd: 0.012, error: null } as never), Promise.reject(new Error("made up")));
  const { ask } = setUp({ kit: { runRace: runs, pool: () => silentPool(dbPool(), { at: SAVED, done: false }), waits: QUICK } });
  const got = await race(ask);
  assert.deepEqual([got.status, got.body.run, got.body.why, got.body.progress.spentUsd, typeof got.body.endedAt], [200, null, "It stopped, and Lines does not know why.", 0.012, "string"]);
});

test("an end the database refuses is not asked again, and the race is given all the same", async (t) => {
  t.mock.method(console, "error", () => {});
  let refused = 0;
  const { ask } = setUp({ kit: { pool: () => ({ query: (sql: string, values: unknown[] = []) => (SAVED.test(sql) ? (refused++, Promise.reject(Object.assign(new Error("made up"), { code: "22P05" }))) : dbPool().query(sql, values)) }), waits: QUICK } });
  const got = await race(ask);
  assert.deepEqual([got.status, got.body.notKept, got.body.run.models[0].right, refused], [200, "Lines could not keep this race. What it found is here until you close it. Its lines cannot be signed.", 200, 1]);
});

test("Race pressed twice for one cost: done, it gives what the race found; going, it shows where it is; and no model is called again", async () => {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  const { ask } = setUp({ ask: async (...a: any[]) => (asked++, asked > 5 ? await held : undefined, { ...(await mockAsk!(...a)), costUsd: 0.00002 }) });
  const planned = await ask("POST", { do: "plan", ...WANT });
  const first = ask("POST", runOf(planned));
  while (asked < 6) await new Promise((r) => setTimeout(r, 5));
  const second = await ask("POST", runOf(planned));
  assert.deepEqual([second.status, second.body.id, second.body.run, second.body.endedAt, second.body.progress.calls], [200, planned.body.plan, null, null, 200]);
  // A copy of the server that never saw the plan says the same.
  assert.deepEqual([(await setUp().ask("POST", runOf(planned))).body.id], [planned.body.plan]);
  release();
  const got = await first;
  assert.deepEqual([got.body.id, asked], [planned.body.plan, 200]);
  for (const ask2 of [ask, setUp().ask]) assert.deepEqual((await ask2("POST", runOf(planned))).body, got.body);
  assert.deepEqual([asked, (await rowsNow()).length], [200, 1]);
  // A race a person means is a new one: See the cost makes a new plan.
  const next = await race(ask, {});
  const planned2 = await ask("POST", { do: "plan", ...WANT });
  const meant = await ask("POST", runOf(planned2));
  assert.deepEqual([next.status, meant.status, meant.body.id === planned2.body.plan, planned2.body.plan === planned.body.plan, asked], [200, 200, true, false, 600]);
});

test("two presses for one cost at the same moment, at one copy of the server or two, are one race", async () => {
  for (const copies of [1, 2]) {
    await db.query("delete from lines_races");
    asked = 0;
    const one = setUp().ask;
    const two = copies === 1 ? one : setUp().ask;
    const planned = await one("POST", { do: "plan", ...WANT });
    const both = await Promise.all([one, two].map((ask) => ask("POST", runOf(planned))));
    assert.deepEqual([both.map((r) => [r.status, r.body.id]), asked, (await rowsNow()).length], [[[200, planned.body.plan], [200, planned.body.plan]], 200, 1], `${copies}`);
  }
});

test("two presses that have each looked, and found no race, begin one: the row is marked once, and one that has ended is not opened again", async () => {
  for (const second of ["marks beside the first", "comes after the first has ended"] as const) {
    await db.query("delete from lines_races");
    asked = 0;
    // The second press is held after its look, until the first is where this case has it.
    let [inserts, marks, first] = [0, 0, () => {}];
    const over = new Promise<void>((r) => (first = r));
    const pool = {
      query: async (sql: string, values: unknown[] = []) => {
        if (INSERT.test(sql) && ++inserts === 2 && second === "comes after the first has ended") await over;
        if (BEGUN.test(sql) && / returning id$/.test(sql)) marks++;
        const got = await dbPool().query(sql, values);
        // Each has made its row before either marks it, and neither hears before both have.
        if (second === "marks beside the first") while ((INSERT.test(sql) && inserts < 2) || (/ returning id$/.test(sql) && marks < 2)) await new Promise((r) => setTimeout(r, 1));
        return got;
      },
    };
    const [one, two] = [0, 1].map(() => setUp({ kit: { pool: () => pool } }).ask) as [ReturnType<typeof setUp>["ask"], ReturnType<typeof setUp>["ask"]];
    const planned = await one("POST", { do: "plan", ...WANT });
    const presses = [one, two].map((ask) => ask("POST", runOf(planned)).finally(first));
    const got = await Promise.all(presses);
    assert.deepEqual([got.map((r) => [r.status, r.body.id]), asked, await rowsNow()], [[[200, planned.body.plan], [200, planned.body.plan]], 200, [{ ended: true, why: null }]], second);
  }
});

/** Who asks the database, where two presses go on at once. */
const press = new AsyncLocalStorage<"first" | "second">();
const NOT_BEGUN = "This Lines could not reach its database. Nothing was called. Try again in a minute.";
const NOT_TOLD = "This Lines could not reach its database. It cannot tell whether this race was run. Press Race again in a minute: one that was run is not run again.";
/**
 * One plan pressed twice at the same moment. The second is under way before the first takes the plan, and hears nothing at its question
 * `from`, which by then is after the first has called a model. `more` is what the server has where that is not the usual.
 */
const twoPresses = async (from: number, { done = false, more = {} }: { done?: boolean; more?: Partial<RaceKit> } = {}) => {
  await db.query("delete from lines_races");
  asked = 0;
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  const until = async (so: () => boolean) => {
    while (!so()) await new Promise((r) => setTimeout(r, 1));
  };
  const n = { first: 0, second: 0 };
  let looked = false;
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      const who = press.getStore();
      if (!who) return dbPool().query(sql, values);
      const nth = ++n[who];
      if (who === "first") {
        await until(() => n.second > 0);
        // It has the plan now. Where the second is to find no race at its first look, that look comes before this one's row.
        if (nth > 1) await until(() => from === 1 || looked);
        return dbPool().query(sql, values);
      }
      await until(() => (from === 1 || nth > 1 ? asked > 0 : n.first > 1));
      if (nth < from || done) {
        const got = await dbPool().query(sql, values);
        looked = true;
        if (nth < from) return got;
      }
      throw new Error("Query read timeout");
    },
  };
  const { ask } = setUp({ ask: async (...a: any[]) => (asked++, await held, { ...(await mockAsk!(...a)), costUsd: 0.00002 }), kit: { pool: () => pool as never, waits: QUICK, ...more } });
  const planned = await ask("POST", { do: "plan", ...WANT });
  const first = press.run("first", () => ask("POST", runOf(planned)));
  const second = await press.run("second", () => ask("POST", runOf(planned)));
  const calledByThen = asked;
  release();
  return { first: await first, second, id: planned.body.plan as string, calledByThen, questions: n.second };
};

test("one plan pressed twice at the same moment, and silence at each question of the second in turn: it never says that nothing was called, since the first has called", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const done of [false, true])
    for (const from of [1, 2, 3, 4, 5]) {
      const got = await twoPresses(from, { done });
      const about = `question ${from}, ${done ? "done" : "not done"}`;
      assert.ok(got.calledByThen > 0 && got.questions >= from, about);
      assert.deepEqual([got.second.status, got.second.body.why], [503, NOT_TOLD], about);
      // And the first is not touched by it.
      assert.deepEqual([got.first.status, got.first.body.id, got.first.body.run?.models[0].right, asked], [200, got.id, 200, 200], about);
    }
  // With no silence it is shown where the race is.
  const well = await twoPresses(99);
  assert.deepEqual([well.second.status, well.second.body.id, well.second.body.run, well.questions, asked], [200, well.id, null, 5, 200]);
});

test("the second of two presses, whose plan is made again and would be refused: it is shown the race that the first began, and where Lines cannot look, it does not say that nothing was called", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const [how, second] of [["it costs more now", MODELS.map((m) => ({ ...m, usdPerInputToken: m.usdPerInputToken * 3, usdPerCall: 1 }))], ["its model is gone", []]] as const) {
    let lists = 0;
    const more = { listModels: async () => (lists++ ? second : MODELS) as typeof MODELS };
    const well = await twoPresses(99, { more });
    assert.deepEqual([well.second.status, well.second.body.id, well.second.body.run, well.questions], [200, well.id, null, 2], how);
    lists = 0;
    const silent = await twoPresses(2, { more });
    assert.deepEqual([silent.second.status, silent.second.body.why, silent.first.status], [503, NOT_TOLD, 200], how);
  }
});

/** The most that a test may take in which two presses wait for each other: one that waits for ever says so by itself. */
const WAITS_MS = 90_000;

test("the second of two presses is refused while the first is at the race's row: it waits for that, and is shown the race", { timeout: WAITS_MS }, async (t) => {
  t.mock.method(console, "error", () => {});
  let lists = 0;
  const dearer = MODELS.map((m) => ({ ...m, usdPerInputToken: m.usdPerInputToken * 3, usdPerCall: 1 }));
  const pool = { query: async (sql: string, values: unknown[] = []) => (BEGUN.test(sql) && / returning id$/.test(sql) && (await new Promise((r) => setTimeout(r, 100))), dbPool().query(sql, values)) };
  const { ask } = setUp({ kit: { pool: () => pool as never, listModels: async () => (lists++ ? dearer : MODELS) as typeof MODELS } });
  const planned = await ask("POST", { do: "plan", ...WANT });
  const got = await inMadeUpTime(t, () => Promise.all([1, 2].map(() => ask("POST", runOf(planned)))));
  assert.deepEqual([got.map((r) => [r.status, r.body.id, r.body.why]), lists, asked], [Array(2).fill([200, planned.body.plan, null]), 2, 200]);
});

/** Longer than a whole race takes here, in made-up time. */
const LONG_MS = 100;

test("one plan pressed twice, and the database fails for the first press alone, at each of its questions in turn: the second runs the race, once, and the first never says that nothing was called", { timeout: WAITS_MS }, async (t) => {
  t.mock.method(console, "error", () => {});
  for (const whose of ["here", "made by another copy"] as const)
    for (const how of ["one answer is lost, and it was done", "one answer is lost, and it was not done", "none comes from there on", "none comes from there on, and the first was done"] as const) {
      let from = 1;
      for (; ; from++) {
        await db.query("delete from lines_races");
        asked = 0;
        let n = 0;
        let second: ReturnType<ReturnType<typeof setUp>["ask"]> | undefined;
        let at = 0;
        const pool = {
          query: async (sql: string, values: unknown[] = []) => {
            if (press.getStore() !== "first" || asked > 0 || ++n < from || (n > from && how.startsWith("one"))) return dbPool().query(sql, values);
            if (n === from && how.endsWith(" was done")) await dbPool().query(sql, values);
            // The other press comes as this one waits, and could have run the whole race before its wait is over.
            if (!second) [at, second] = [Date.now(), press.run("second", () => ask("POST", runOf(planned)))];
            await new Promise((r) => setTimeout(r, LONG_MS));
            throw new Error("Query read timeout");
          },
        };
        const { ask } = setUp({ clock: () => Date.now(), kit: { pool: () => pool as never, waits: QUICK } });
        const planned = await (whose === "here" ? ask : setUp().ask)("POST", { do: "plan", ...WANT });
        const [first, other] = await inMadeUpTime(t, async () => {
          const got = await press.run("first", () => ask("POST", runOf(planned)));
          return [got, await second] as const;
        });
        // It asks no more before the race is on, so each question has been met.
        if (!other) {
          assert.equal(first.status, 200);
          break;
        }
        const about = `${whose}, question ${from}, ${how}`;
        assert.deepEqual([first.status, first.body.why], [503, NOT_TOLD], about);
        assert.deepEqual([other.status, other.body.id, other.body.run?.models[0].right, asked, await rowsNow()], [200, planned.body.plan, 200, 200, [{ ended: true, why: null }]], about);
        // Where it waited for the first, its race's own clock began after that.
        if (from > 1) assert.ok(other.body.progress.from >= at + LONG_MS, about);
      }
      assert.equal(from, 5, `${whose}, ${how}`);
    }
});

test("one plan of another copy's pressed twice, and the database silent for both as the race is marked as begun: once it answers, no race that no one runs stays open", { timeout: WAITS_MS }, async (t) => {
  t.mock.method(console, "error", () => {});
  // Which of the two is told last, the one that marked it or the other: what each still owes must not depend on it.
  for (const [done, next, other] of [true, false].flatMap((d) => (["a look", "another race", "the same two presses"] as const).flatMap((n) => [10, 60].map((o) => [d, n, o] as const)))) {
    await db.query("delete from lines_races");
    asked = 0;
    let [quiet, answers, inserts] = [false, false, 0];
    const pool = {
      query: async (sql: string, values: unknown[] = []) => {
        if (INSERT.test(sql)) inserts++;
        // Both have made the row before either marks it, unless the other waits for this one.
        if (!answers && BEGUN.test(sql)) for (let i = 0; i < 20 && inserts < 2; i++) await new Promise((r) => setTimeout(r, 1));
        quiet ||= BEGUN.test(sql);
        if (!quiet || answers) return dbPool().query(sql, values);
        if (done && BEGUN.test(sql)) await dbPool().query(sql, values);
        await new Promise((r) => setTimeout(r, BEGUN.test(sql) ? 30 : other));
        throw new Error("Query read timeout");
      },
    };
    // A clock that never says one time twice, as the two presses are never at the very same one.
    let ms = Date.parse(NOW);
    const { ask } = setUp({ clock: () => ms++, kit: { pool: () => pool as never, waits: QUICK } });
    const planned = await setUp().ask("POST", { do: "plan", ...WANT });
    const twice = () => Promise.all([1, 2].map(() => ask("POST", runOf(planned))));
    const about = `${done ? "marked" : "not marked"}, then ${next}, ${other}`;
    assert.deepEqual([(await inMadeUpTime(t, twice)).map((r) => [r.status, r.body.why]), asked], [[[503, NOT_TOLD], [503, NOT_TOLD]], 0], about);
    answers = true;
    if (next === "a look") {
      const [seen] = (await ask("GET")).body.races;
      assert.deepEqual([seen.why, typeof seen.endedAt, seen.run], [NEVER_BEGAN, "string", null], about);
    } else if (next === "another race") assert.deepEqual([(await race(ask)).status, asked], [200, 200], about);
    else assert.deepEqual([(await twice()).map((r) => [r.status, r.body.id]), asked, await rowsNow()], [[[200, planned.body.plan], [200, planned.body.plan]], 200, [{ ended: true, why: null }]], about);
  }
});

test("what a race found is owed until it is kept, whatever another press of the same plan owes beside it", { timeout: WAITS_MS }, async (t) => {
  t.mock.method(console, "error", () => {});
  let [quiet, answers, inserts, release] = [false, false, 0, () => {}];
  const made: string[] = [];
  const ended = new Promise<void>((r) => (release = r));
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      if (answers && sql.startsWith("update")) made.push(SAVED.test(sql) ? "what it found" : "an end");
      if (answers) return dbPool().query(sql, values);
      // The second press comes to the race's row once the first has run it and could not keep it.
      if (INSERT.test(sql) && ++inserts > 1) await ended;
      if (SAVED.test(sql)) quiet = true;
      if (quiet) throw new Error("Query read timeout");
      return dbPool().query(sql, values);
    },
  };
  // No model answers before the second press is at the row.
  const calls = async (...a: any[]) => {
    asked++;
    while (inserts < 2) await new Promise((r) => setImmediate(r));
    return { ...(await mockAsk!(...a)), costUsd: 0.00002 };
  };
  const { ask } = setUp({ ask: calls, kit: { pool: () => pool as never, waits: QUICK } });
  const planned = await setUp().ask("POST", { do: "plan", ...WANT });
  const got = await inMadeUpTime(t, async () => {
    const [first, second] = [ask("POST", runOf(planned)), ask("POST", runOf(planned))];
    void first.finally(release);
    return Promise.all([first, second]);
  });
  assert.deepEqual([got[0].status, got[0].body.notKept, got[0].body.run?.models[0].right, got[1].body.why, asked], [200, MAY_NOT, 200, NOT_TOLD, 200]);
  answers = true;
  const [seen] = (await ask("GET")).body.races;
  assert.deepEqual([seen.id, seen.why, seen.run?.models[0].right, typeof seen.endedAt], [planned.body.plan, null, 200, "string"]);
  // Each is made once, by the first look that the database answers, and not again.
  await ask("GET");
  assert.deepEqual(made.sort(), ["an end", "what it found"]);
});

test("a press waits for another of the same plan for 20 seconds in all, and then says that it cannot tell", { timeout: WAITS_MS }, async (t) => {
  t.mock.method(console, "error", () => {});
  let marks = 0;
  const pool = { query: (sql: string, values: unknown[] = []) => (BEGUN.test(sql) && !marks++ ? new Promise((_, no) => setTimeout(() => no(new Error("Query read timeout")), 60_000)) : dbPool().query(sql, values)) };
  const { ask } = setUp({ clock: () => Date.now(), kit: { pool: () => pool as never } });
  const planned = await ask("POST", { do: "plan", ...WANT });
  const pass = clock(t);
  const got: { status: number; body: { why?: string; id?: string } }[] = [];
  const goes = () => ask("POST", runOf(planned)).then((r) => got.push(r));
  const presses = [goes(), goes()];
  await pass(10_000);
  // A third, whose time is not over when the second gives up, still waits for the first.
  presses.push(goes());
  await pass(9_500);
  assert.deepEqual([got.length, marks], [0, 1]);
  await pass(1_000);
  assert.deepEqual([got.map((r) => [r.status, r.body.why]), asked], [[[503, NOT_TOLD]], 0]);
  await pass(9_000);
  assert.deepEqual([got.length, marks, asked], [1, 1, 0]);
  await pass(1_000);
  assert.deepEqual([got.map((r) => [r.status, r.body.why]), marks, asked], [Array(2).fill([503, NOT_TOLD]), 1, 0]);
  // The first hears nothing in the end, and by then no other goes on. A press after that runs the race.
  await pass(45_000);
  await Promise.all(presses);
  assert.deepEqual([got[2]?.status, got[2]?.body.why], [503, NOT_BEGUN]);
  t.mock.timers.reset();
  assert.deepEqual([(await ask("POST", runOf(planned))).body.id, asked], [planned.body.plan, 200]);
});

test("silence at each question of a press in turn: nothing was called is said of a plan that is here, or that this press took, and of no other", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const [whose, why] of [["here", NOT_BEGUN], ["made by another copy", NOT_TOLD], ["used by a press before", NOT_TOLD]] as const)
    for (const from of [1, 2, 3, 4]) {
      await db.query("delete from lines_races");
      asked = 0;
      let [n, quiet] = [0, 0];
      const pool = { query: (sql: string, values: unknown[] = []) => (quiet && ++n >= quiet ? Promise.reject(new Error("Query read timeout")) : dbPool().query(sql, values)) };
      const { ask } = setUp({ kit: { pool: () => pool as never, waits: QUICK } });
      const planned = await (whose === "made by another copy" ? setUp().ask : ask)("POST", { do: "plan", ...WANT });
      if (whose === "used by a press before") {
        quiet = 2;
        assert.equal((await ask("POST", runOf(planned))).body.why, NOT_BEGUN);
        n = 0;
      }
      quiet = from;
      const got = await ask("POST", runOf(planned));
      assert.deepEqual([got.status, got.body.why, asked], [503, why, 0], `${whose}, question ${from}`);
      // And the next press runs it, once.
      quiet = 0;
      assert.deepEqual([(await ask("POST", runOf(planned))).status, asked], [200, 200], `${whose}, question ${from}`);
    }
});

test("a call that came back with no bill is counted, so what a race spent is not said as sure", async () => {
  const { ask } = setUp({
    ask: async (...a: any[]) => {
      const nth = asked++;
      return { ...(await mockAsk!(...a)), costUsd: nth % 2 ? null : 0.00002 };
    },
  });
  const { body } = await race(ask);
  assert.deepEqual([body.run.unbilled, body.progress.models[0].unbilled, body.progress.models[0].failed], [100, 100, 0]);
  assert.equal((await race(setUp().ask)).body.progress.models[0].unbilled, undefined);
});

test("a call the Gateway said no to cost nothing, and is counted so; any other that failed may have cost, by the page's own reading", async () => {
  for (const [label, nothing] of [["GatewayInternalServerError 403", true], ["GatewayRateLimitError 429", true], ["RetryError 429", false], ["AI_RetryError 402", false], ["GatewayError 408", false], ["GatewayInternalServerError 500", false], ["GatewayTimeoutError", false], ["unknown", false]] as const) {
    const { ask } = setUp({ ask: async () => ({ reading: { pick: null, probability: null, modelId: null }, costUsd: null, ms: 1, error: label }) as never });
    const { body } = await race(ask);
    const [m] = body.progress.models;
    assert.deepEqual([m.failed, m.refused ?? 0, m.unbilled ?? 0, costNothing(label), costIsSure(body.run), costIsSure(body.progress)], [1, nothing ? 1 : 0, nothing ? 0 : 1, nothing, nothing, nothing], label);
  }
});

test("where the race is not there, its plan is made again, and its cost is held to what was stated", async (t) => {
  t.mock.method(console, "error", () => {});
  const planned = await setUp().ask("POST", { do: "plan", ...WANT });
  // Where the database is silent before the first press is looked up, this copy knows that its plan was never used, and says so.
  const mute = setUp({ kit: { pool: () => silentPool(dbPool(), { done: false }) } });
  const unused = await mute.ask("POST", runOf(await mute.ask("POST", { do: "plan", ...WANT })));
  assert.match(unused.body.why, /Nothing was called\. Try again in a minute\.$/);
  const other = setUp({ kit: { listModels: async () => MODELS.map((m) => ({ ...m, usdPerInputToken: m.usdPerInputToken * 3, usdPerCall: m.usdPerCall * 3 })) as never } });
  const dearer = await other.ask("POST", runOf(planned));
  assert.deepEqual([dearer.status, dearer.body.stale, asked], [409, true, 0]);
  const got = await setUp().ask("POST", runOf(planned));
  assert.deepEqual([got.status, got.body.id, asked], [200, planned.body.plan, 200]);
});

test("an id that is none, another person's plan, and another person's race are each a press Lines does not know", async () => {
  const ana = setUp();
  const planned = await ana.ask("POST", { do: "plan", ...WANT });
  const bo = setUp({ who: () => ({ login: "bo", githubId: "8" }) });
  const boPlan = await bo.ask("POST", { do: "plan", ...WANT });
  assert.equal(boPlan.status, 200, JSON.stringify(boPlan.body));
  assert.equal((await ana.ask("POST", runOf(planned))).status, 200);
  const known = { ...runOf(boPlan) };
  for (const plan of ["x", 7, null, planned.body.plan]) {
    const got = await bo.ask("POST", { ...known, plan });
    assert.deepEqual([got.status, got.body], [400, { why: NOT_KNOWN }], String(plan));
  }
  // One's own race of another rule is not this one's either.
  assert.deepEqual((await ana.ask("POST", { ...runOf(planned), rule: "half" })).body, { why: NOT_KNOWN });
  assert.equal(asked, 200);
});

test("a race with no end that was never heard of again is told as over, with what is known to be spent, and is not run again", async () => {
  const { ask } = setUp();
  const planned = await ask("POST", { do: "plan", ...WANT });
  await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, progress) values ($1, 'kind-of', 'ana', 0.05, now() - interval '7 minutes', $2)", [planned.body.plan, JSON.stringify({ calls: 200, back: 90, spentUsd: 0.0018, capUsd: 0.05, models: [] })]);
  const got = await ask("POST", runOf(planned));
  assert.deepEqual([got.status, got.body.run, got.body.why, got.body.progress.spentUsd, typeof got.body.endedAt, asked], [200, null, "It was cut off.", 0.0018, "string", 0]);
});

test("a race that never began is begun by the next press for the same cost", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const at of [INSERT, BEGUN]) {
    await db.query("delete from lines_races");
    asked = 0;
    const { ask } = setUp({ kit: { pool: () => silent, waits: QUICK } });
    const silent = silentPool(dbPool(), { at, done: true, times: 1 });
    const planned = await ask("POST", { do: "plan", ...WANT });
    assert.equal((await ask("POST", runOf(planned))).status, 503);
    const got = await ask("POST", runOf(planned));
    assert.deepEqual([got.status, got.body.id, asked, (await rowsNow()).length], [200, planned.body.plan, 200, 1]);
  }
});

test("a race stops itself in time for its end to be kept, however long its cases took to read", async (t) => {
  const given: number[] = [];
  const real = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => (given.push(ms), real(ms)));
  let t0 = Date.now();
  for (const slow of [0, 65_000]) {
    let read = 0;
    const { ask } = setUp({ clock: () => t0 + read, kit: { listModels: async () => ((read = slow), MODELS) } });
    assert.equal((await ask("POST", { do: "run", ...WANT, estimateUsd: 1, capUsd: 0.05 })).status, 200);
    t0 += 1_000_000;
  }
  assert.deepEqual(given, [240_000, 300_000 - 65_000 - 30_000]);
});
