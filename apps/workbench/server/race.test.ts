// A race on the web, and the signing of its lines: packages/race and packages/rules themselves, over a real Postgres in memory.
// GitHub, the Gateway's list, and the model are made up, so no model is called and nothing leaves this machine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { wordsFingerprint } from "@eve-lines/shapes";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { hostedRoutes } from "./hosted.ts";
import { poolOver, TOKEN } from "./made-up-auth.mjs";
import { atMostEvery, capOf, LABELS, leftOf, RACE, type RaceKit } from "./race.ts";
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
before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
});
after(() => db.close());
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

type How = { now?: string; env?: Env; login?: string | null; role?: string; kit?: Partial<RaceKit>; ask?: unknown; issues?: unknown[]; /** Who is signed in, read at each request, and the server's clock. */ who?: () => Record<string, unknown>; clock?: () => number; /** Lines' App's token, for one with no GitHub. */ appToken?: () => Promise<string | null> };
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
    pool: () => poolOver(db) as ReturnType<RaceKit["pool"]>,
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
  await db.query("insert into lines_races (id, rule, by, cap_usd, started_at) values ('old', 'kind-of', 'ana', 1, now() - interval '11 minutes')");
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

test("no database, and a race that breaks, are said plainly, and say nothing else", async () => {
  const down = setUp({ kit: { pool: () => { throw new Error(`no database, with ${TOKEN}`); } } });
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
  // Used once: the same plan named again reads again.
  await ask("POST", runOf(planned));
  assert.equal(n.reads, 2);
});

test("a run with no plan, or one for other models, another count, or a name that is none, reads again, as before", async () => {
  const { n, closed } = counted();
  const { ask } = setUp({ kit: { closedIssues: closed } });
  for (const more of [{ plan: undefined }, { plan: "not-a-plan" }, { models: ["made-up/sure", "made-up/keeps"] }, { most: 100 }]) {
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
  assert.equal(await used(anas), false);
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
