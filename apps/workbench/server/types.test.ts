// Flag and Rate on the server, by Nate's order of Dec 18, Phase H: a race on the cases another rule was raced on, a Flag signed by side,
// the issues behind its count for the owner alone, where a rule runs, and which rules the running build does not hold yet. The engine's own
// packages, over a real Postgres in memory. GitHub, the Gateway's list, and the models are made up: nothing leaves this machine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, afterEach, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import * as rulesKit from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { wordsFingerprint } from "@eve-lines/shapes";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { hostedRoutes } from "./hosted.ts";
import { besideMadeUp, sameAsPostgres } from "../test/beside-made-up.ts";
import { poolOver, TOKEN } from "./made-up-auth.mjs";
import { MISSED, RACE, type RaceKit } from "./race.ts";
import { RUNNING } from "./running.ts";
import type { Auth, Env } from "./sign-in.ts";

const race = (await import(new URL("../../../packages/race/src/index.ts", import.meta.url).href)) as Record<string, (...a: any[]) => any>;
const { convert, giveYes, readRuleset } = rulesKit;
// On a tree without the engine's buildHolds yet, its tests here say so and are skipped, never passed.
const saveDraft = (rulesKit as Record<string, unknown>)["saveDraft"] as never;
const buildHolds = (rulesKit as Record<string, unknown>)["buildHolds"] as never;

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: "ana:7,bo:8", LINES_RULES_REPO: "ana/lines", LINES_RULES_BRANCH: "main", LINES_REPO: "ana/shop" };
const AT = "2026-12-10T10:00:00-08:00";
const base = { kind: "lines-rule", version: 1, wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "a test", acceptedBy: "ana", acceptedAt: AT };
const SORT = { ...base, id: "kind-of", question: "Pick what this issue is.", options: [{ id: "bug", sentence: "Something is broken." }, { id: "idea", sentence: "Something new." }] };
const FLAG = { ...base, id: "is-bug", form: "flag", question: "Is it a bug?", options: [{ id: "yes", sentence: "Something is broken." }, { id: "no", sentence: "Nothing is." }] };
const RATE = { ...base, id: "how-big", form: "rate", question: "How big is it?", options: [{ id: "3", sentence: "Small." }, { id: "2", sentence: "Middling." }, { id: "1", sentence: "Large." }] };
const LABELS = { kind: "lines-rule-labels", version: 1, project: "shop", workflow: "issues", type: "label", tags: [] };
const MODEL = "made-up/sure";
const SECRET_WORDS = "words only a case holds";
const N = 320;
/** Half of them bugs. The first two bugs read as ideas, so a model takes each for a no. */
const ISSUES = Array.from({ length: N }, (_, i) => ({ number: i + 1, title: i % 2 === 0 && i > 3 ? "a bug" : "an idea", body: SECRET_WORDS, labels: [{ name: i % 2 ? "idea" : "bug" }] }));

/** A made-up model: it reads the title, and is sure. */
const reading = (pick: string, list: string[], more: object = {}) => ({ reading: { pick, probability: 0.97, confidence: null, ranked: list, probabilities: Object.fromEntries(list.map((o) => [o, o === pick ? 0.97 : 0.03 / (list.length - 1)])), modelId: MODEL, ...more }, costUsd: 0.00002, inputTokens: 1, outputTokens: 1, ms: 1, error: null });
const answers = async (_m: unknown, job: { form?: string }, state: { title: string }) => {
  const bug = state.title === "a bug";
  if (job.form === "flag") return reading(bug ? "yes" : "no", ["yes", "no"]);
  if (job.form === "rate") return reading(bug ? "1" : "2", ["3", "2", "1"], { place: bug ? 2 : 1 });
  return reading(bug ? "bug" : "idea", ["bug", "idea"]);
};

let db: PGlite;
before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
});
after(() => db.close());
afterEach(sameAsPostgres);
let gitHub: StandIn;
/** The issues GitHub no longer has. */
let gone: number[] = [];
let graphs = 0;
beforeEach(async () => {
  await db.query("delete from lines_races");
  [gone, graphs] = [[], 0];
  const yes = async (r: typeof SORT) => ({ kind: "accept", rule: r.id, by: "ana", at: AT, words: await wordsFingerprint(r as never) });
  gitHub = standInGitHub(
    {
      "config/owner.json": JSON.stringify({ github: "ana" }),
      "rules/brief.json": JSON.stringify({ kind: "lines-brief", version: 1, project: "shop", workflow: "issues" }),
      "rules/lists.json": JSON.stringify({ kind: "lines-lists", version: 1, about: "", projects: ["shop"], workflows: ["issues"], types: ["label"] }),
      ...Object.fromEntries([SORT, FLAG, RATE].flatMap((r) => [[`rules/${r.id}/rule.json`, JSON.stringify(r)], [`rules/${r.id}/labels.json`, JSON.stringify(r === SORT ? LABELS : { ...LABELS, runs: "asked" })]])),
      "rules/is-bug/cases.json": JSON.stringify({ kind: "lines-case-labels", version: 1, fold: { bug: "yes", idea: "no" } }),
      "rules/how-big/cases.json": JSON.stringify({ kind: "lines-case-labels", version: 1, fold: { bug: "1", idea: "3" } }),
      "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [await yes(SORT), await yes(FLAG as never), await yes(RATE as never)] }),
    },
    { token: TOKEN, owner: "ana", repo: "lines" },
  );
});

type How = { role?: string; login?: string | null; kit?: Partial<RaceKit>; env?: Env; build?: () => unknown };
const setUp = (how: How = {}) => {
  const auth: Auth = { handler: async () => new Response(null), api: { getSession: async () => (how.login === null ? null : { session: { id: "s" }, user: { login: how.login ?? "ana", githubId: how.login === "bo" ? "8" : "7", role: how.role } }), listUserAccounts: async () => [{ id: "a", providerId: "github" }], getAccessToken: async () => ({ accessToken: TOKEN }) } };
  const send = (async (url: string, init?: { body?: string }) => {
    if (url.endsWith("/repos/ana/shop")) return Response.json({ private: false });
    if (url.includes("/repos/ana/shop/issues?")) return Response.json(ISSUES.slice((Number(/&page=(\d+)/.exec(url)?.[1]) - 1) * 100, Number(/&page=(\d+)/.exec(url)?.[1]) * 100));
    if (url.endsWith("/graphql")) {
      graphs++;
      // As GitHub does: null for an issue that is gone, and its own "not found" beside it. A null with no such word is no answer.
      const numbers = [...String(init?.body).matchAll(/i(\d+): issue/g)].map((m) => Number(m[1]));
      return Response.json({ data: { repository: { isPrivate: false, ...Object.fromEntries(numbers.map((n) => [`i${n}`, gone.includes(n) ? null : { number: n, title: ISSUES[n - 1]!.title, body: SECRET_WORDS }])) } }, errors: numbers.filter((n) => gone.includes(n)).map((n) => ({ type: "NOT_FOUND", path: ["repository", `i${n}`] })) });
    }
    return Response.json({}, { status: 404 });
  }) as typeof fetch;
  const kit = {
    ...race,
    listModels: async () => [{ id: MODEL, usdPerInputToken: 1e-8, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" }],
    closedIssues: (repo: string, { token }: { token: string }, most?: number) => race["closedIssues"]!(repo, { token, send }, most),
    issuesByNumber: (ids: string[], { token }: { token: string }) => race["issuesByNumber"]!(ids, { token, send }),
    readRuleset,
    pool: () => besideMadeUp(poolOver(db) as Parameters<typeof besideMadeUp>[0]),
    ask: answers,
    ...(how.build ? { running: how.build } : {}),
    ...how.kit,
  } as unknown as RaceKit;
  const routes = hostedRoutes({ convert, giveYes, saveDraft, buildHolds, githubRepo: (o: object) => githubRepo({ ...o, api: "https://github.example", send: gitHub.send } as never) } as never, { env: how.env ?? ENV, owner: "ana", auth: () => auth, now: () => Date.now(), race: kit });
  return async (path: string, body?: unknown) => {
    const url = new URL(path, ADDRESS);
    const route = routes.find((r) => r.path === url.pathname && r.method === (body === undefined ? "GET" : "POST"));
    assert.ok(route, path);
    const res = await route.handler(new Request(url, body === undefined ? { headers: { "sec-fetch-site": "same-origin" } } : { method: "POST", headers: { "content-type": "application/json", origin: ADDRESS, "sec-fetch-site": "same-origin" }, body: JSON.stringify(body) }));
    return { status: res.status, body: (await res.json()) as any };
  };
};
/** A race, from its cost to its end. */
async function raced(ask: ReturnType<typeof setUp>, want: object) {
  const plan = await ask(RACE, { do: "plan", models: [MODEL], most: 500, ...want });
  assert.equal(plan.status, 200, plan.body.why);
  const run = await ask(RACE, { do: "run", models: [MODEL], most: 500, ...want, estimateUsd: plan.body.estimateUsd, capUsd: 0.05, typed: "", plan: plan.body.plan });
  assert.equal(run.status, 200, run.body.why);
  return { plan: plan.body, race: run.body, model: run.body.run?.models[0] };
}
const flagRace = async (ask: ReturnType<typeof setUp>) => {
  await raced(ask, { rule: "kind-of", from: "issues" });
  return raced(ask, { rule: "is-bug", from: "race", of: "kind-of" });
};

test("a Flag is raced on the cases another rule was raced on: all of them, counted as read, with the two side by side", async () => {
  const ask = setUp();
  assert.deepEqual((await ask(`${RACE}?rule=is-bug`)).body.others, [], "no race of another rule yet");
  await raced(ask, { rule: "kind-of", from: "issues" });
  const [other] = (await ask(`${RACE}?rule=is-bug`)).body.others;
  assert.deepEqual([other.rule, other.cases], ["kind-of", N]);
  gone = [320, 319, 318];
  const { plan, race: r, model } = await raced(ask, { rule: "is-bug", from: "race", of: "kind-of", most: 50 });
  assert.deepEqual([plan.cases, plan.leftOut, plan.form, plan.options, plan.byOption], [N - 3, 3, "flag", ["yes", "no"], { yes: 159, no: 158 }], "every case it could read, whatever most says");
  assert.equal(graphs, 4, "317 issues, a hundred at a time, and read once for the cost and the race");
  assert.deepEqual([r.run.form, r.run.sameAs.rule, r.run.sameAs.left], ["flag", "kind-of", 3]);
  assert.deepEqual(r.progress.read, { bug: "yes", idea: "no" }, "how the other rule's answers were read, kept with the race");
  assert.deepEqual(r.run.sameAs.models, [{ id: MODEL, cases: N - 3, right: N - 5, wasRight: N - 5 }]);
  assert.deepEqual([model.line, model.sides.yes.cases, model.sides.no.cases, model.letPast], [null, 157, 160, 2]);
  assert.ok(!JSON.stringify([plan, r]).includes(SECRET_WORDS));
  assert.ok(!JSON.stringify(r).includes("ana/shop#"), "a race as a page reads it names no case");
});

test("its race is found by rule, however many have run since; and one its lines were signed on comes before a newer one", async () => {
  const ask = setUp();
  const first = await raced(ask, { rule: "kind-of", from: "issues" });
  const signed = await ask(RACE, { do: "sign", race: first.race.id, model: MODEL, typed: "kind-of" });
  assert.equal(signed.status, 200, signed.body.why);
  await raced(ask, { rule: "kind-of", from: "issues", most: 60 });
  // Each at its own time: of two that began at the same one, a database may give either first.
  for (let i = 0; i < 25; i++) await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, ended_at) values ($1, 'other', 'ana', 0.05, now() + $2::int * interval '10 milliseconds', now() + interval '1 second')", [crypto.randomUUID(), i]);
  const { body } = await ask(`${RACE}?rule=is-bug`);
  assert.equal(body.races.some((x: { rule: string }) => x.rule === "kind-of"), false, "not in the newest twenty");
  assert.deepEqual(body.others.map((o: { rule: string; cases: number; ranAt: string; models: string[] }) => [o.rule, o.cases, o.ranAt, o.models]), [["kind-of", N, first.race.run.ranAt, [MODEL]]], "and the model it was measured on");
});

test("a race that cannot be used says why, and calls nothing", async () => {
  const ask = setUp();
  const of = (more: object) => ask(RACE, { do: "plan", models: [MODEL], rule: "is-bug", from: "race", ...more });
  assert.deepEqual([(await of({ of: "kind-of" })).body.why, (await of({})).status, (await of({ of: "is-bug" })).status, (await of({ of: "../x" })).status], ["There is no race of kind-of here. Nothing was called.", 400, 400, 400]);
  await raced(ask, { rule: "kind-of", from: "issues" });
  const elsewhere = setUp({ env: { ...ENV, LINES_CASES_REPO: "public-org/history" } });
  assert.deepEqual((await elsewhere(`${RACE}?rule=is-bug`)).body.others, []);
  assert.match((await elsewhere(RACE, { do: "plan", models: [MODEL], rule: "is-bug", from: "race", of: "kind-of" })).body.why, /was on issues this Lines does not read: it reads public-org\/history/);
  assert.equal(graphs, 0);
});

test("a Rate says its levels in order, though they are named 3, 2, 1, and how far off its wrong ones were", async () => {
  const ask = setUp();
  await raced(ask, { rule: "kind-of", from: "issues" });
  const { plan, race: r, model } = await raced(ask, { rule: "how-big", from: "race", of: "kind-of" });
  assert.deepEqual([plan.options, r.run.levels], [["3", "2", "1"], ["3", "2", "1"]]);
  assert.deepEqual(model.misses, { oneLow: 2, oneHigh: 160, moreLow: 0, moreHigh: 0 });
});

test("a Flag is signed by side: one, then both, each time whole, by the owner typing its name once", async () => {
  const ask = setUp();
  const { race: r } = await flagRace(ask);
  const sign = (more: object, who = ask) => who(RACE, { do: "sign", race: r.id, model: MODEL, typed: "is-bug", ...more });
  const lines = () => JSON.parse(gitHub.files()["rules/is-bug/lines.json"] ?? '{"lines":[]}').lines.map((l: { answer?: string }) => l.answer);
  assert.match((await sign({})).body.why, /Say which side of is-bug you sign/);
  for (const sides of [["maybe"], ["yes", "yes"], "yes"]) assert.equal((await sign({ sides })).status, 400);
  assert.equal((await sign({ sides: ["yes"], typed: "type" })).status, 409);
  assert.match((await sign({ sides: ["yes"] }, setUp({ login: "bo" }))).body.why, /Only ana gives a yes here/);
  assert.deepEqual(lines(), []);
  assert.equal((await sign({ sides: ["yes"] })).status, 200);
  assert.deepEqual(lines(), ["yes"]);
  assert.equal((await sign({ sides: ["no", "yes"] })).status, 200);
  assert.deepEqual(lines(), ["yes", "no"]);
  assert.equal((await sign({ sides: ["no"] })).status, 200);
  assert.deepEqual(lines(), ["no"], "a side left out is not signed any more");
});

test("the issues a sure no would let past are the owner's alone: an admin, a member, one who waits, and a visitor get none", async () => {
  const ask = setUp();
  const { race: r } = await flagRace(ask);
  const path = `${MISSED}?race=${r.id}&model=${encodeURIComponent(MODEL)}`;
  assert.deepEqual((await ask(path)).body, { issues: ["ana/shop#1", "ana/shop#3"] });
  for (const how of [{ login: "bo" }, { login: "cy", role: "member" }, { login: "cy", role: "admin" }, { login: "cy" }, { login: null }]) {
    const { status, body } = await setUp(how)(path);
    assert.ok(status === 401 || status === 403, JSON.stringify(how));
    assert.deepEqual(Object.keys(body).filter((k) => k === "issues"), []);
    const look = await setUp(how)(RACE);
    assert.ok(!JSON.stringify(look.body).includes("ana/shop#"), JSON.stringify(how));
  }
  assert.equal((await ask(`${MISSED}?race=nope&model=x`)).status, 400);
  assert.equal((await ask(`${MISSED}?race=${crypto.randomUUID()}&model=x`)).status, 404);
  assert.deepEqual([(await ask(RACE)).body.owner, (await setUp({ login: "bo" })(RACE)).body.owner], [true, false]);
});

const RULES = "/eve/v1/lines/rules";
test("where a rule runs is changed by the owner alone, and it stays accepted", async () => {
  const ask = setUp();
  const labels = () => JSON.parse(gitHub.files()["rules/is-bug/labels.json"]!);
  assert.equal((await setUp({ login: "bo" })(RULES, { do: "where", rule: "is-bug", runs: "brief" })).status, 403);
  assert.equal((await ask(RULES, { do: "where", rule: "is-bug", runs: "sometimes" })).status, 400);
  assert.equal(labels().runs, "asked");
  const rule = gitHub.files()["rules/is-bug/rule.json"];
  assert.equal((await ask(RULES, { do: "where", rule: "is-bug", runs: "brief" })).status, 200);
  assert.deepEqual([labels().runs, labels().project, labels().workflow], [undefined, "shop", "issues"]);
  const set = await readRuleset(gitHub.files());
  assert.deepEqual(set.rules.filter((r) => r.id === "is-bug").map((r) => [r.state, r.inBrief]), [["accepted", true]]);
  assert.deepEqual(JSON.parse(gitHub.files()["rules/is-bug/rule.json"]!), JSON.parse(rule!));
  assert.equal((await ask(RULES, { do: "where", rule: "is-bug", runs: "asked" })).status, 200);
  assert.equal(labels().runs, "asked");
});

test("which rules the running build does not hold yet: none, then the one just signed, then none again", { skip: buildHolds ? false : "the engine's buildHolds is not on this tree yet" }, async () => {
  const { ids, set } = { ids: (b: any) => b.behind, set: () => readRuleset(gitHub.files()) };
  const builtNow = async () => {
    const s = await set();
    const on = s.rules.filter((r) => r.state !== "draft" && !r.off);
    return { ruleFiles: on.map((r) => r.rule), briefRules: on.filter((r) => r.inBrief).map((r) => r.id), briefLines: { lines: on.flatMap((r) => r.lines) } };
  };
  let build = await builtNow();
  const ask = setUp({ build: () => build });
  assert.deepEqual(ids((await ask(RULES)).body), []);
  const { race: r } = await flagRace(ask);
  await ask(RACE, { do: "sign", race: r.id, model: MODEL, typed: "is-bug", sides: ["yes"] });
  const after = (await ask(RULES)).body;
  assert.deepEqual(ids(after), ["is-bug"]);
  const calls = gitHub.calls?.length;
  assert.deepEqual((await ask(`${RUNNING}?at=${after.at}`)).body, { behind: ["is-bug"], at: after.at });
  assert.equal(gitHub.calls?.length, calls, "this server knows that commit, so GitHub is not asked again");
  // The next deploy is a new server, made from the repo as it is.
  build = await builtNow();
  assert.deepEqual(ids((await setUp({ build: () => build })(`${RUNNING}?at=${after.at}`)).body), []);
  for (const how of [{ login: "cy", role: "member" }, { login: null }]) assert.ok([401, 403].includes((await setUp({ ...how, build: () => build })(RUNNING)).status));
  assert.deepEqual((await setUp()(RUNNING)).body.behind, null, "where a server cannot say, nothing waits");
  assert.equal("behind" in (await setUp()(RULES)).body, false);
});
