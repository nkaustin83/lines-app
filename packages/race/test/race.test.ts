import assert from "node:assert/strict";
import { test } from "node:test";

import type { Asked, Reading } from "@eve-lines/lane";
import { wordsFingerprint, parseRule } from "@eve-lines/shapes";

import { caseFileOf, casesFor, caseLabelOf, closedIssues, fromTaps, gitHubIssue, lineToSign, listModels, MOCK_MODEL, mockAsk, parseRaceRun, planRace, runRace, TARGETS, trains, type Ask, type Case, type Plan, type RaceModel, type RaceRun } from "../src/index.ts";

const SECRET = "a-persons-own-words";
const rule = (more: object = {}) => ({
  kind: "lines-rule",
  version: 1,
  id: "size",
  question: "Made up: how big is it?",
  options: [
    { id: "big", sentence: "It is big." },
    { id: "small", sentence: "It is small." },
  ],
  wayOut: null,
  floor: "ask",
  undo: true,
  outsideEffect: false,
  askOnly: [],
  draftedBy: "made-up-person",
  acceptedBy: "made-up-owner",
  acceptedAt: "2026-12-10T10:00:00-08:00",
  ...more,
});
const model = (id = "made-up/model-1", more: Partial<RaceModel> = {}): RaceModel => ({ id, usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all", ...more });
const casesOf = (n: number, truth = "big"): Case[] => Array.from({ length: n }, (_, i) => ({ id: `made-up/repo#${i + 1}`, state: { title: `Issue ${i + 1}`, body: SECRET }, truth }));
const answer = (pick: string | null, p: number | null, more: Partial<Asked> = {}, by: string | null = null): Asked => ({
  reading: { pick, probability: p, confidence: null, ranked: [], probabilities: {}, modelId: by } satisfies Reading,
  costUsd: 1e-5,
  inputTokens: 100,
  outputTokens: 0,
  ms: 5,
  error: null,
  ...more,
});
const says = (pick: string, p: number, more: Partial<Asked> = {}): Ask => async (m) => answer(pick, p, more, m.id);
function planned(more: object = {}): Plan {
  const p = planRace({ rule: rule(), cases: casesOf(120), from: "public", models: [model()], ...more });
  assert.ok("plan" in p, "why" in p ? p.why : "");
  return p.plan;
}
const whyNot = (more: object) => {
  const p = planRace({ rule: rule(), cases: casesOf(40), from: "public", models: [model()], ...more });
  return "why" in p ? p.why : "it may run";
};
async function ran(plan: Plan, ask: Ask, more: object = {}): Promise<RaceRun> {
  const r = await runRace(plan, { capUsd: 1, ask, report: "cases/race/made-up.json", ...more });
  assert.ok("run" in r, "why" in r ? r.why : "");
  return r.run;
}

test("planning a race states its cost and calls nothing; running one with no cap, or under its cost, calls nothing either", async () => {
  let calls = 0;
  const ask: Ask = async (m) => (calls++, answer("big", 0.9, {}, m.id));
  const plan = planned();
  assert.equal(plan.calls, 120);
  assert.ok(plan.estimateUsd > 0);
  assert.deepEqual(plan.byOption, { big: 120, small: 0 });
  for (const capUsd of [Number.NaN, -1, Infinity, plan.estimateUsd - 1e-9, 0]) assert.ok("why" in (await runRace(plan, { capUsd, ask, report: "x" })), String(capUsd));
  assert.equal(calls, 0);
  // A model priced by the call costs that too.
  assert.ok(planned({ models: [model("made-up/model-1", { usdPerCall: 0.001 })] }).estimateUsd >= 0.12);
});

test("a race stops before it passes its cap, even when every call is billed many times its estimate, and proposes nothing from part of a race", async () => {
  const plan = planned();
  const each = plan.estimateUsd / plan.calls;
  for (const times of [1, 3, 9]) {
    const run = await ran(plan, async (m) => answer("big", 0.97, { costUsd: each * times }, m.id), { capUsd: plan.estimateUsd * 2 });
    assert.ok(run.spentUsd <= run.capUsd, `${times} times its estimate: ${run.spentUsd} of ${run.capUsd}`);
    if (times > 2) {
      assert.match(run.stopped ?? "", /Stopped before passing/);
      assert.ok(run.rows.length < plan.calls);
      assert.equal(run.models[0]?.line, null);
      assert.match(run.models[0]?.why ?? "", /before the race stopped/);
    }
  }
  // A call whose bill does not come back counts at its estimate, so silence cannot spend past the cap.
  const silent = await ran(plan, async (m) => answer("big", 0.97, { costUsd: null }, m.id), { capUsd: plan.estimateUsd });
  assert.match(silent.stopped ?? "", /Stopped before passing/);
  // A model's first call could be billed many times its estimate, so under a cap that small it is never made.
  const single = planned({ cases: casesOf(1) });
  const none = await ran(single, async () => assert.fail("it was called"), { capUsd: single.estimateUsd * 5 });
  assert.deepEqual([none.rows.length, none.spentUsd], [0, 0]);
});

test("a model with no price is never raced, and an answer with no bill keeps all that was set aside for it", async () => {
  for (const free of [{ usdPerInputToken: 0 }, { usdPerInputToken: Number.NaN }, { usdPerInputToken: -1 }]) assert.match(whyNot({ models: [model("made-up/model-1", free)] }), /does not say what/);
  assert.equal(whyNot({ models: [MOCK_MODEL] }), "it may run");
  const plan = planned();
  const run = await ran(plan, async (m) => answer("big", 0.97, { costUsd: null }, m.id), { capUsd: plan.estimateUsd * 3 });
  // Ten times its estimate each, so however much each really cost up to that, the cap held.
  assert.ok(run.rows.length * (plan.estimateUsd / plan.calls) * 10 <= run.capUsd * 1.01, String(run.rows.length));
  assert.equal(run.unbilled, run.rows.length);
  assert.match(run.stopped ?? "", /Stopped before passing/);
});

test("a pick that only asks is no case for a file line", async () => {
  // Four hundred right of one that never files, and ninety of a hundred of the one that does.
  const cases = [...casesOf(400), ...Array.from({ length: 100 }, (_, i): Case => ({ id: `s${i}`, state: { title: "s", body: i < 90 ? "right" : "wrong" }, truth: i < 90 ? "small" : "big" }))];
  const ask: Ask = async (m, _j, s) => answer(s.title === "s" ? "small" : "big", 0.97, {}, m.id);
  const all = (await ran(planned({ cases }), ask)).models[0]?.line;
  assert.notEqual(all?.file, null);
  const some = (await ran(planned({ cases, rule: rule({ askOnly: ["big"] }) }), ask)).models[0]?.line;
  assert.equal(some?.call, all?.call);
  assert.equal(some?.file, null, "90 in 100 of what would file is under its target");
});

test("a person may stop it, and it keeps the rows it paid for", async () => {
  const stop = new AbortController();
  const kept: unknown[] = [];
  const run = await ran(planned(), async (m) => answer("big", 0.97, {}, m.id), { signal: stop.signal, onRow: (row: unknown) => (kept.push(row), kept.length === 20 && stop.abort()) });
  assert.equal(run.stopped, "Stopped when asked.");
  assert.ok(run.rows.length >= 20 && run.rows.length < 40);
  assert.deepEqual(kept, run.rows);
});

test("zero retention only: a model that keeps what it is sent runs only by a signed exception, and then never on private cases", async () => {
  const keeps = model("made-up/keeper", { zeroDataRetention: "none" });
  assert.match(whyNot({ models: [keeps] }), /keeps what it is sent/);
  assert.match(whyNot({ models: [model(), keeps], exceptions: { "made-up/other": "made-up-owner" } }), /keeps what it is sent/);
  assert.match(whyNot({ models: [keeps], exceptions: { "made-up/keeper": "made-up-owner" }, from: "private" }), /private/);
  const sent: boolean[] = [];
  const ask: Ask = async (m, _job, _state, o) => (sent.push(o.zeroDataRetention), answer("big", 0.97, {}, m.id));
  await ran(planned({ from: "private" }), ask);
  await ran(planned({ models: [model("made-up/model-1", { zeroDataRetention: "some" })] }), ask);
  assert.ok(sent.length === 240 && sent.every((z) => z === true), "asked for on every call");
  sent.length = 0;
  const run = await ran(planned({ models: [keeps], exceptions: { "made-up/keeper": "made-up-owner" } }), ask);
  assert.ok(sent.every((z) => z === false));
  assert.deepEqual([run.models[0]?.line?.zeroDataRetention, run.models[0]?.line?.exemptionSignedBy], [false, "made-up-owner"]);
});

test("a draft, a made-up rule, no cases, a model named twice, and a case of no option are refused, in words", () => {
  assert.equal(whyNot({}), "it may run");
  assert.match(whyNot({ rule: rule({ acceptedBy: null, acceptedAt: null }) }), /is a draft/);
  assert.match(whyNot({ rule: rule({ madeUp: true }) }), /made-up/);
  assert.match(whyNot({ cases: [] }), /big, small/);
  assert.match(whyNot({ models: [] }), /at least one model/);
  assert.match(whyNot({ models: [model(), model()] }), /named twice/);
  assert.match(whyNot({ cases: casesOf(3, "huge") }), /does not have/);
  assert.match(whyNot({ cases: [...casesOf(2), ...casesOf(1)] }), /there twice/);
});

test("the run holds numbers and names, and never a word of a case, nor of an error", async () => {
  const run = await ran(planned({ models: [model(), model("made-up/model-2")] }), async (m, _j, _s) => (m.id.endsWith("2") ? answer(null, null, { error: "Made up 500" }) : answer("big", 0.97, {}, m.id)));
  assert.ok(!JSON.stringify(run).includes(SECRET));
  assert.ok(!JSON.stringify(run).includes("Issue 1"));
  assert.deepEqual(parseRaceRun(JSON.parse(JSON.stringify(run))), run);
  // A model whose first call fails is asked nothing more, and the other goes on.
  assert.deepEqual(run.models.map((m) => [m.id, m.asked, m.failed]), [["made-up/model-1", 120, 0], ["made-up/model-2", 1, 1]]);
  assert.match(run.models[1]?.why ?? "", /No call answered: Made up 500/);
});

test("the lines it proposes: the lowest the rate could be must reach each target, with 30 cases above a call line and 100 above a file line", async () => {
  const one = async (plan: Plan, ask: Ask) => (await ran(plan, ask)).models[0];
  const sure = await one(planned(), says("big", 0.97));
  assert.equal(sure?.rightRate, 1);
  assert.deepEqual([sure?.line?.call, sure?.line?.file], [0.5, 0.5]);
  assert.equal(sure?.line?.evidence.questionFingerprint, await wordsFingerprint(parseRule(rule())));
  // 30 right of 30 could really be 89 in 100, so it does not reach 90.
  assert.equal((await one(planned({ cases: casesOf(30) }), says("big", 0.97)))?.line, null);
  // Enough for a call line, and 99 cases is too few for a file line.
  const few = await one(planned({ cases: casesOf(99) }), says("big", 0.97));
  assert.deepEqual([few?.line?.call, few?.line?.file], [0.5, null]);
  // A rule that cannot be undone, or that reaches outside, gets no file line at all.
  for (const more of [{ undo: false }, { outsideEffect: true }]) assert.equal((await one(planned({ rule: rule(more) }), says("big", 0.97)))?.line?.file, null);
  // Wrong low, right high: both lines sit above where it goes wrong.
  const cases = [...casesOf(150), ...Array.from({ length: 50 }, (_, i): Case => ({ id: `made-up/repo#${1000 + i}`, state: { title: "x", body: "low" }, truth: "small" }))];
  const mixed = await one(planned({ cases }), async (m, _j, s) => answer("big", s.body === "low" ? 0.6 : 0.95, {}, m.id));
  assert.ok((mixed?.line?.call ?? 0) > 0.6 && (mixed?.line?.file ?? 0) > 0.6);
  assert.equal(mixed?.right, 150);
  assert.ok((mixed?.lowestRate ?? 1) < (mixed?.rightRate ?? 0));
  // Read by the rate, as Nate's own are, 30 of 30 draws a call line.
  const byRate = await ran(planned({ cases: casesOf(30) }), says("big", 0.97), { targets: { ...TARGETS, callReading: "rate" } });
  assert.equal(byRate.models[0]?.line?.call, 0.5);
});

test("a name that stands for another model, a model that does not say its name, missing scores, and too many failures draw no line", async () => {
  const one = async (ask: Ask) => (await ran(planned(), ask)).models[0];
  assert.match((await one(async () => answer("big", 0.97, {}, "made-up/model-1.2")))?.why ?? "", /answered as made-up\/model-1\.2/);
  assert.match((await one(async () => answer("big", 0.97, {}, null)))?.why ?? "", /did not say/);
  assert.equal((await one(async (m) => answer("big", null, {}, m.id)))?.line, null, "no score is never read as sure");
  let n = 0;
  const failing = await one(async (m) => (n++ % 5 === 4 ? answer(null, null, { error: "Made up 429", costUsd: null }) : answer("big", 0.97, {}, m.id)));
  assert.match(failing?.why ?? "", /24 of 120 calls failed/);
  // A failed call is no wrong answer: it counts against the race, and not against the model.
  assert.equal(failing?.rightRate, 1);
});

test("a line changed after the race is never the one to sign", async () => {
  const run = await ran(planned(), says("big", 0.97));
  const got = lineToSign(run, "made-up/model-1");
  assert.ok("line" in got);
  const read = () => parseRaceRun(JSON.parse(JSON.stringify(run)));
  assert.ok("line" in lineToSign(read(), "made-up/model-1"), "read back from its file, it is the same");
  for (const spoil of [(l: { call: number }) => (l.call = 0.55), (l: { file: number | null }) => (l.file = 0.9), (l: { evidence: { cases: number } }) => (l.evidence.cases = 999)]) {
    const bad = read();
    spoil(bad.models[0]?.line as never);
    assert.match((lineToSign(bad, "made-up/model-1") as { why: string }).why, /changed since the race/);
  }
  const rows = read();
  for (const r of rows.rows.slice(0, 60)) (r as { pick: string }).pick = "small";
  assert.match((lineToSign(rows, "made-up/model-1") as { why: string }).why, /changed since the race/);
  assert.match((lineToSign(run, "made-up/model-9") as { why: string }).why, /not in that race/);
  const none = await ran(planned({ cases: casesOf(30) }), says("big", 0.97));
  assert.match((lineToSign(none, "made-up/model-1") as { why: string }).why, /proposes no lines/);
});

test("cases from a file: a rule's own pick, or the one label that names an option, with a rule's folded labels; the rest are left out", () => {
  const file = caseFileOf(
    JSON.stringify({
      kind: "lines-cases",
      from: "made-up",
      cases: [
        { id: "1", title: "a", picks: { size: "big" } },
        { id: "2", title: "b", body: "c", labels: ["small", "urgent"] },
        { id: "3", title: "c", labels: ["big", "small"] },
        { id: "4", title: "d", labels: ["tiny"] },
        { id: "5", title: "e", picks: { other: "big" } },
        { id: "6", title: "f", picks: { size: "huge" } },
        { id: "7", title: "g", picks: { size: "big" }, labels: ["small"] },
        { id: "8", title: "h", labels: ["toString", "big"] },
      ],
    }),
  );
  const got = casesFor(file, parseRule(rule()), { kind: "lines-case-labels", version: 1, fold: { tiny: "small" } });
  assert.deepEqual(got.map((c) => [c.id, c.truth]), [["1", "big"], ["2", "small"], ["4", "small"], ["7", "big"], ["8", "big"]]);
  assert.equal(caseLabelOf(["big"], ["x"], { x: "gone" }), null, "a label folded to an option the rule no longer has");
  for (const bad of [`not json ${SECRET}`, JSON.stringify({ kind: "lines-cases", from: "public", cases: [{ id: "1", title: SECRET, odd: SECRET }] }), JSON.stringify({ kind: "lines-cases", cases: [] }), JSON.stringify({ kind: "lines-cases", from: "public", cases: [{ id: "1", title: "a" }, { id: "1", title: "b" }] })]) {
    assert.throws(() => caseFileOf(bad), (e: Error) => !e.message.includes(SECRET) && /cases file/.test(e.message));
  }
});

test("cases from the owner's taps: the last tap on an issue counts, one that only says no is none, and one whose issue is gone is left out", async () => {
  const tap = (at: string, subject: string, label: string | null, ruleId = "size") => ({ at, how: "short-list" as const, rule: ruleId, subject, label, not: null, decisionId: "d", modelId: null, by: "x" });
  const file = await fromTaps(
    [tap("2026-12-10T12:00:00Z", "a/b#1", "small"), tap("2026-12-10T11:00:00Z", "a/b#1", "big"), tap("2026-12-10T11:00:00Z", "a/b#1", "yes", "other"), tap("2026-12-10T11:00:00Z", "a/b#2", null), tap("2026-12-10T11:00:00Z", "a/b#3", "big")],
    async (subject) => (subject === "a/b#3" ? null : { title: subject, body: "words" }),
  );
  assert.equal(file.from, "private");
  assert.deepEqual(file.cases.map((c) => [c.id, c.picks]), [["a/b#1", { size: "small", other: "yes" }]]);
  assert.deepEqual(casesFor(file, parseRule(rule())).map((c) => c.truth), ["small"]);
  // Picked, and taken back with Undo: not a case. Picked again after, it is one.
  const undo = (at: string, not: string) => ({ ...tap(at, "a/b#9", null), how: "undo" as const, not });
  const of = async (...taps: Parameters<typeof fromTaps>[0]) => (await fromTaps(taps, async () => ({ title: "t", body: "" }))).cases.map((c) => c.picks);
  assert.deepEqual(await of(tap("2026-12-10T11:00:00Z", "a/b#9", "small"), undo("2026-12-10T12:00:00Z", "small")), []);
  assert.deepEqual(await of(tap("2026-12-10T11:00:00Z", "a/b#9", "small"), undo("2026-12-10T12:00:00Z", "big")), [{ size: "small" }]);
  assert.deepEqual(await of(undo("2026-12-10T10:00:00Z", "small"), tap("2026-12-10T11:00:00Z", "a/b#9", "small")), [{ size: "small" }]);
});

test("a repo's closed issues become cases: every page, no pull request, only ever read, and its words for refusals never hold the token", async () => {
  const asked: string[] = [];
  const hub: typeof fetch = async (input, init) => {
    const r = new Request(input, init);
    const url = new URL(r.url);
    asked.push(`${r.method} ${url.pathname}${url.search}`);
    if (url.pathname === "/repos/a/b") return Response.json({ private: false });
    if (url.pathname === "/repos/a/b/issues/7") return Response.json({ number: 7, title: "seven", body: null, labels: [] });
    if (url.pathname !== "/repos/a/b/issues") return new Response(null, { status: 404 });
    const page = Number(url.searchParams.get("page"));
    const n = page === 1 ? 100 : 5;
    return Response.json(Array.from({ length: n }, (_, i) => ({ number: page * 1000 + i, title: "t", body: "b", labels: i % 2 ? [{ name: "big" }] : ["small"], ...(i === 0 ? { pull_request: {} } : {}) })));
  };
  const file = await closedIssues("a/b", { send: hub, token: "made-up-token" });
  assert.equal(file.cases.length, 103);
  assert.equal(file.from, "public");
  assert.equal(casesFor(file, parseRule(rule())).length, 103);
  assert.equal((await closedIssues("a/b", { send: hub }, 10)).cases.length, 10);
  assert.ok(asked.every((a) => a.startsWith("GET ")));
  assert.deepEqual(await gitHubIssue("a/b#7", { send: hub }), { title: "seven", body: "" });
  assert.equal(await gitHubIssue("a/b#8", { send: hub }), null);
  assert.equal(await gitHubIssue("../x#1", { send: hub }), null);
  await assert.rejects(closedIssues("a/../b", { send: hub }), /not a repo/);
  await assert.rejects(closedIssues("a/c", { send: hub }), /no such repo/);
  // A repo that does not say it is public is read as private.
  assert.equal((await closedIssues("a/b", { send: async (i, n) => (new URL(new Request(i, n).url).pathname === "/repos/a/b" ? Response.json({}) : Response.json([])) })).from, "private");
  await assert.rejects(closedIssues("a/b", { token: "made-up-token", send: async () => { throw new Error("no made-up-token"); } }), (e: Error) => !e.message.includes("made-up-token"));
});

test("the gateway's list: decision models alone, each with its price, and one that does not say it keeps nothing is read as keeping", async () => {
  const list = await listModels(async () =>
    Response.json({
      data: [
        { id: "a/one", type: "evaluation", pricing: { input: "0.000000042" }, zdr: "all" },
        { id: "a/two", type: "evaluation", pricing: { request: "0.001" } },
        { id: "a/three", type: "evaluation", zdr: "some" },
        { id: "a/talker", type: "language", pricing: { input: "0.1" }, zdr: "all" },
      ],
    }),
  );
  assert.deepEqual(list.map((m) => [m.id, m.usdPerInputToken, m.usdPerCall, m.zeroDataRetention]), [["a/one", 4.2e-8, 0, "all"], ["a/two", 0, 0.001, "none"], ["a/three", 0, 0, "some"]]);
  await assert.rejects(listModels(async () => new Response(null, { status: 500 })), /could not be read/);
});

test("the mock: a whole race with no key and no cost, whose lines may be signed", async () => {
  const cases = [...Array.from({ length: 120 }, (_, i): Case => ({ id: `${i}`, state: { title: "It is big", body: "" }, truth: "big" })), ...Array.from({ length: 20 }, (_, i): Case => ({ id: `s${i}`, state: { title: "Who knows", body: "" }, truth: "small" }))];
  const run = await ran(planned({ cases, models: [MOCK_MODEL] }), mockAsk, { capUsd: 0 });
  assert.equal(run.spentUsd, 0);
  const got = lineToSign(run, MOCK_MODEL.id);
  assert.ok("line" in got);
  assert.ok(got.line.call > 0.55 && got.line.file !== null);
});

test("no training on any call: a model the gateway lists with no provider that agrees is dropped before a call, in words to act on", async () => {
  const list = await listModels(async () =>
    Response.json({
      data: [
        { id: "a/agrees", type: "evaluation", pricing: { input: "0.00000001" }, zdr: "all", no_training: "all" },
        { id: "a/some", type: "evaluation", pricing: { input: "0.00000001" }, zdr: "all", no_training: "some" },
        { id: "a/trains", type: "evaluation", pricing: { input: "0.00000001" }, zdr: "all", no_training: "none" },
        { id: "a/unsaid", type: "evaluation", pricing: { input: "0.00000001" }, zdr: "all" },
      ],
    }),
  );
  assert.deepEqual(list.map((m) => [m.id, m.noTraining]), [["a/agrees", "all"], ["a/some", "some"], ["a/trains", "none"], ["a/unsaid", undefined]]);
  const [agrees, some, trainer, unsaid] = list;

  const why = trains(trainer!);
  assert.equal(why, "a/trains can't race: Lines asks every model not to train on what it is sent, and the Gateway lists no provider for a/trains that agrees. Pick another model.");
  assert.equal(trains(agrees!), null);
  assert.equal(trains(some!), null);
  assert.equal(trains(unsaid!), null, "a list that does not say goes on: the call still asks, and the gateway is the guard");
  assert.equal(trains(model()), null, "a model not read from the list goes on as before");

  // Dropped from the plan, with its words, and never asked, even with an exception for keeping.
  const plan = planned({ models: [agrees, trainer], exceptions: { "a/trains": "made-up-owner" } });
  assert.deepEqual(plan.models.map((m) => m.id), ["a/agrees"]);
  assert.deepEqual(plan.dropped, [{ id: "a/trains", why }]);
  assert.equal(plan.calls, 120);
  const asked = new Set<string>();
  await ran(plan, async (m) => (asked.add(m.id), answer("big", 0.97, {}, m.id)));
  assert.deepEqual([...asked], ["a/agrees"]);

  // Unsaid goes on, and is asked; only none is dropped.
  const mixed = planned({ models: [unsaid, trainer] });
  assert.deepEqual([mixed.models.map((m) => m.id), mixed.dropped.map((d) => d.id)], [["a/unsaid"], ["a/trains"]]);

  // When none is left, nothing is planned or called.
  assert.equal(whyNot({ models: [trainer] }), `${why} Nothing was called.`);
  assert.deepEqual(planned().dropped, []);
});
