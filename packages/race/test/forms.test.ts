// A Flag's and a Rate's race, by Nate's order of Dec 18, Phase H: each side by itself, how far off a level was, and the cases
// another rule was raced on. Everything here is made up.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Asked } from "@eve-lines/lane";
import { parseRule, rightRateLowerBound, wordsFingerprint } from "@eve-lines/shapes";

import { casesOfRace, issuesByNumber, linesToSign, lineToSign, missedYesesOf, missesOf, MOCK_MODEL, mockAsk, moreCases, parseRaceRun, planRace, raceCases, runRace, TARGETS, wayFor, type Ask, type Case, type RaceModel, type RaceRun } from "../src/index.ts";

const OWNED = { wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [] as string[], draftedBy: "made-up-person", acceptedBy: "made-up-owner", acceptedAt: "2026-12-10T10:00:00-08:00" };
const flag = (more: object = {}) => ({ kind: "lines-rule", version: 1, id: "is-bug", form: "flag", question: "Made up: is it a bug?", options: [{ id: "yes", sentence: "It is." }, { id: "no", sentence: "It is not." }], ...OWNED, ...more });
/** Its levels are named 3, 2, 1, lowest first. */
const rate = (more: object = {}) => ({ kind: "lines-rule", version: 1, id: "urgency", form: "rate", question: "Made up: how urgent?", options: [{ id: "3", sentence: "Low." }, { id: "2", sentence: "Mid." }, { id: "1", sentence: "High." }], ...OWNED, ...more });
const sort = (more: object = {}) => ({ kind: "lines-rule", version: 1, id: "type", question: "Made up: which?", options: [{ id: "bug", sentence: "Broken." }, { id: "enhancement", sentence: "New." }, { id: "request", sentence: "Add." }], ...OWNED, ...more });
const FOLD = { kind: "lines-case-labels", version: 1, fold: { bug: "yes", enhancement: "no", request: "no" } } as const;

const model = (id = "made-up/model-1", more: Partial<RaceModel> = {}): RaceModel => ({ id, usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all", ...more });
const SECRET = "a-persons-own-words";
/** Cases that say how the model answers them: `answer p`, of a truth. */
const group = (n: number, truth: string, pick: string, p: number, name: string): Case[] => Array.from({ length: n }, (_, i) => ({ id: `made-up/repo#${name}${i + 1}`, state: { title: `${pick} ${p}`, body: SECRET }, truth }));
const asTold: Ask = async (m, _job, state): Promise<Asked> => {
  const [pick, p] = state.title.split(" ") as [string, string];
  return { reading: { pick, probability: Number(p), confidence: null, ranked: [], probabilities: {}, modelId: m.id }, costUsd: 1e-5, inputTokens: 1, outputTokens: 0, ms: 5, error: null };
};
async function raced(rule: object, cases: Case[], more: object = {}, ask: Ask = asTold, how: object = {}): Promise<RaceRun> {
  const p = planRace({ rule, cases, from: "public", models: [model()], ...more });
  assert.ok("plan" in p, "why" in p ? p.why : "");
  const r = await runRace(p.plan, { capUsd: 5, ask, report: "cases/race/made-up.json", ...how });
  assert.ok("run" in r, "why" in r ? r.why : "");
  return parseRaceRun(JSON.parse(JSON.stringify(r.run)));
}
const only = (run: RaceRun) => run.models[0]!;

// 200 sure yeses, 3 wrong. 300 sure nos, 3 of them real yeses. 62 unsure nos, 40 wrong.
const MIXED = [...group(197, "yes", "yes", 0.97, "a"), ...group(3, "no", "yes", 0.97, "b"), ...group(297, "no", "no", 0.96, "c"), ...group(3, "yes", "no", 0.96, "d"), ...group(22, "no", "no", 0.6, "e"), ...group(40, "yes", "no", 0.6, "f")];

test("a Flag's race counts each side by itself, and each side's line is measured on that side's own answers", async () => {
  const run = await raced(flag(), MIXED);
  const { sides, line, letPast, right, asked, askedAs } = only(run);
  assert.deepEqual([run.form, askedAs, line, asked, right], ["flag", "boolean", null, 562, 516]);
  assert.deepEqual([sides?.yes.cases, sides?.yes.right, sides?.no.cases, sides?.no.right], [200, 197, 362, 319]);
  const yes = sides?.yes.line;
  assert.deepEqual([yes?.answer, yes?.evidence.cases, yes?.evidence.rightRate, yes?.evidence.askedAs, yes?.evidence.aboveFile], ["yes", 200, 0.985, "boolean", { cases: 200, right: 197 }]);
  const no = sides?.no.line;
  assert.ok(no && no.call > 0.6 && no.file !== null, "its lines sit above the guesses at 0.6");
  assert.deepEqual([no.evidence.cases, no.evidence.aboveCall], [362, { cases: 300, right: 297 }]);
  assert.equal(no.evidence.questionFingerprint, await wordsFingerprint(parseRule(flag())));
  assert.equal(letPast, 3, "three real yeses sit above the no side's file line");
  assert.deepEqual(missedYesesOf(run, "made-up/model-1"), ["made-up/repo#d1", "made-up/repo#d2", "made-up/repo#d3"]);
  assert.doesNotMatch(JSON.stringify({ ...run, rows: undefined }), /repo#/, "and the run's own numbers name no case");
  assert.doesNotMatch(JSON.stringify(run), new RegExp(SECRET));
});

test("a side with too few cases proposes no line, and says about how many more it needs", async () => {
  const run = await raced(flag(), [...group(120, "yes", "yes", 0.97, "a"), ...group(12, "no", "no", 0.97, "b")]);
  const { yes, no } = only(run).sides!;
  assert.ok(yes.line);
  assert.equal(no.line, null);
  assert.equal(no.callWants, 23, "with every one right, 35 clear 90 percent by the lowest reading");
  assert.equal(rightRateLowerBound(35, 35) >= 0.9 && rightRateLowerBound(34, 34) < 0.9, true);
  assert.equal(no.fileWants, 88, "and a file line needs 100");
  assert.equal(no.why, "It answered no to 12 cases and was right on 12. A line needs about 23 more cases it answers no, as often right.");
  assert.equal(only(run).letPast, null, "with no file line on no, no sure no lets anything past");
  const silent = only(await raced(flag(), group(60, "yes", "yes", 0.97, "a"))).sides!;
  assert.match(silent.no.why ?? "", /^It never answered no\. A line needs about 35 more cases it answers no, nearly all of them right\.$/);
  const bad = only(await raced(flag(), [...group(30, "no", "no", 0.9, "a"), ...group(30, "yes", "no", 0.9, "b")])).sides!;
  assert.deepEqual([bad.no.callWants, /whatever the number of cases/.test(bad.no.why ?? "")], [null, true]);
});

test("how many more cases: none where a line clears, and fewer the surer the right rate", () => {
  const points = (right: number, wrong: number) => [...Array.from({ length: right }, () => ({ p: 0.9, right: true })), ...Array.from({ length: wrong }, () => ({ p: 0.9, right: false }))];
  assert.equal(moreCases(points(40, 0), 0.9, 30, "lowest"), 0);
  const [perfect, good] = [moreCases(points(19, 0), 0.9, 30, "lowest")!, moreCases(points(19, 1), 0.9, 30, "lowest")!];
  assert.ok(perfect < good, `${perfect} and ${good}`);
  assert.equal(rightRateLowerBound(0.95 * (20 + good), 20 + good) >= 0.9, true, "and that many is enough");
  assert.equal(moreCases(points(9, 1), 0.9, 30, "lowest"), null, "at exactly the target, its lowest never reaches it");
  assert.equal(moreCases(points(9, 1), 0.9, 30, "rate"), 20);
});

test("a yes that cannot be undone gets no file line, its no still may, and an ask-only answer gets none on either side", async () => {
  const noUndo = only(await raced(flag({ undo: false }), MIXED)).sides!;
  assert.deepEqual([noUndo.yes.line?.file, noUndo.yes.fileWants, noUndo.no.line?.file !== null], [null, null, true]);
  const asks = only(await raced(flag({ askOnly: ["no"] }), MIXED)).sides!;
  assert.deepEqual([asks.no.line?.file, asks.yes.line?.file !== null], [null, true]);
});

test("signing a Flag takes the sides named, whole, worked out again from the rows; a Sort's and a Rate's one line takes none", async () => {
  const run = await raced(flag(), MIXED);
  const id = "made-up/model-1";
  const got = linesToSign(run, id, ["no", "yes"]);
  assert.ok("lines" in got);
  assert.deepEqual(got.lines.map((l) => l.answer), ["yes", "no"]);
  assert.deepEqual((linesToSign(run, id, ["yes"]) as { lines: unknown[] }).lines.length, 1);
  const why = (r: object) => ("why" in r ? String(r.why) : "it gave lines");
  assert.match(why(linesToSign(run, id)), /Say which side of is-bug you sign/);
  assert.match(why(lineToSign(run, id)), /Say which side/, "what knows one line a rule signs no side of a Flag");
  const changed = structuredClone(run);
  changed.models[0]!.sides!.no.line!.call = 0.5;
  assert.match(why(linesToSign(changed, id, ["yes", "no"])), /changed since the race/);
  const few = await raced(flag(), [...group(120, "yes", "yes", 0.97, "a"), ...group(12, "no", "no", 0.97, "b")]);
  assert.match(why(linesToSign(few, id, ["yes", "no"])), /proposes no lines for made-up\/model-1 on no\. It answered no to 12/);
  const one = await raced(sort(), group(120, "bug", "bug", 0.97, "a"));
  assert.match(why(linesToSign(one, id, ["yes"])), /one pair of lines, and no sides/);
  assert.ok("line" in lineToSign(one, id));
});

test("a Rate's race counts only the exact level as right, says how far off and which way, and keeps its levels in order", async () => {
  const cases = [...group(120, "3", "3", 0.97, "a"), ...group(5, "3", "2", 0.6, "b"), ...group(4, "2", "3", 0.6, "c"), ...group(3, "3", "1", 0.6, "d"), ...group(2, "1", "3", 0.6, "e")];
  const ask: Ask = async (...a) => ({ ...(await asTold(...a)), reading: { ...(await asTold(...a)).reading, place: 1.5 } });
  const run = await raced(rate({ askOnly: ["1"] }), cases, {}, ask);
  assert.deepEqual([run.levels, Object.keys(run.cases), run.rows[0]?.place], [["3", "2", "1"], ["1", "2", "3"], 1.5], "the record's order is the trap, and the list is right");
  const m = only(run);
  assert.deepEqual([m.right, m.misses, m.askedAs], [120, { oneLow: 4, oneHigh: 5, moreLow: 2, moreHigh: 3 }, "score"]);
  assert.deepEqual([m.line?.evidence.askedAs, m.line?.answer], ["score", undefined]);
  assert.deepEqual(missesOf([{ case: "x", truth: "3", pick: null, p: null }], ["3", "2", "1"]), { oneLow: 0, oneHigh: 0, moreLow: 0, moreHigh: 0 });
});

test("a race settles how each model is asked before it states its cost, asks it that way, and keeps it in the evidence", async () => {
  const choiceOnly = { "made-up/plain": ["choice"] } as const;
  assert.deepEqual([wayFor("flag", "made-up/plain", choiceOnly), wayFor("rate", "made-up/plain", choiceOnly), wayFor("flag", "made-up/other", choiceOnly), wayFor("rate", "x/y"), wayFor("sort", "x/y")], ["choice", "choice", "boolean", "score", "choice"]);
  const p = planRace({ rule: flag(), cases: group(120, "yes", "yes", 0.97, "a"), from: "public", models: [model()] });
  assert.ok("plan" in p);
  assert.equal(p.plan.models[0]?.askedAs, "boolean");
  const plain = { ...p.plan, models: p.plan.models.map((m) => ({ ...m, askedAs: "choice" as const })) };
  const asked = new Set<string>();
  const r = await runRace(plain, { capUsd: 5, report: "x", ask: async (m, j, s, how) => (asked.add(how.askedAs), asTold(m, j, s, how)) });
  assert.ok("run" in r);
  assert.deepEqual([[...asked], r.run.models[0]?.askedAs, r.run.models[0]?.sides?.yes.line?.evidence.askedAs], [["choice"], "choice", "choice"]);
  assert.ok("lines" in linesToSign(r.run, "made-up/model-1", ["yes"]), "and it is worked out again the same way to sign");
});

test("a race that stops part way proposes nothing on either side", async () => {
  const stop = new AbortController();
  let n = 0;
  const run = await raced(flag(), MIXED, {}, asTold, { signal: stop.signal, onRow: () => ++n === 200 && stop.abort() });
  assert.deepEqual([only(run).sides?.yes.line, only(run).sides?.no.line, only(run).letPast], [null, null, null]);
  assert.match(only(run).sides?.yes.why ?? "", /before the race stopped/);
});

test("a Sort's run says nothing new, so one from before reads, and is written, as it was", async () => {
  const run = await raced(sort(), group(120, "bug", "bug", 0.97, "a"));
  for (const key of ["form", "levels", "sameAs"]) assert.equal(Object.hasOwn(run, key), false, key);
  for (const key of ["askedAs", "sides", "letPast", "misses"]) assert.equal(Object.hasOwn(only(run), key), false, key);
  assert.deepEqual(Object.keys(only(run).line!), ["rule", "model", "call", "file", "zeroDataRetention", "evidence"]);
  assert.equal(Object.hasOwn(only(run).line!.evidence, "askedAs"), false);
  assert.equal(Object.hasOwn(run.rows[0]!, "place"), false);
});

test("a model that gives no probability is held to no line, in words", async () => {
  const m = only(await raced(rate(), group(40, "3", "3", 0.9, "a"), {}, async (...a) => ({ ...(await asTold(...a)), reading: { ...(await asTold(...a)).reading, probability: null } })));
  assert.deepEqual([m.line, m.why], [null, "It gave no probability with any answer, so nothing could be held to a line."]);
});

// ---------- The cases another rule was raced on ----------
const was = () => raced(sort(), [...group(100, "bug", "bug", 0.97, "a"), ...group(60, "enhancement", "enhancement", 0.97, "b"), ...group(10, "bug", "enhancement", 0.6, "c"), ...group(5, "request", "enhancement", 0.6, "d")]);
/** Every issue but the first three is still there, and the new model says yes to each bug. */
const readAll = (ids: readonly string[]) => Promise.resolve({ from: "public" as const, words: new Map(ids.slice(3).map((id) => [id, { title: /#[ac]/.test(id) ? "yes 0.97" : "no 0.97", body: SECRET }])) });

test("a Flag races on the very cases a Sort was raced on: its recorded answers folded, the words read fresh, and the two side by side", async () => {
  const before = await was();
  assert.deepEqual(raceCases(before, parseRule(flag()), FOLD).filter((c) => c.truth === "yes").length, 110);
  const got = await casesOfRace({ race: before, rule: parseRule(flag()), labels: FOLD, read: readAll });
  assert.ok("cases" in got);
  assert.deepEqual([got.cases.length, got.sameAs.left, got.from], [172, 3, "public"]);
  const run = await raced(flag(), got.cases, { sameAs: got.sameAs });
  assert.deepEqual(run.sameAs, { rule: "type", ranAt: before.ranAt, left: 3, models: [{ id: "made-up/model-1", cases: 172, right: 172, wasRight: 162 }] }, "a Sort that took one no for another was right, as a yes or no");
  assert.equal(run.rows.every((r) => before.rows.some((b) => b.case === r.case)), true, "no case but that race's");
});

test("a Rate races beside the Sort of the same levels, and what its race cannot use is said, not guessed", async () => {
  const levels = sort({ id: "priority", options: rate().options });
  const before = await raced(levels, [...group(30, "3", "3", 0.9, "a"), ...group(10, "1", "2", 0.9, "b")]);
  const got = await casesOfRace({ race: before, rule: parseRule(rate()), read: async (ids) => ({ from: "public", words: new Map(ids.map((id) => [id, { title: "3 0.9", body: "" }])) }) });
  assert.ok("cases" in got);
  const run = await raced(rate(), got.cases, { sameAs: got.sameAs });
  assert.deepEqual(run.sameAs?.models, [{ id: "made-up/model-1", cases: 40, right: 30, wasRight: 30 }]);
  const other = await raced(rate(), got.cases, { sameAs: got.sameAs, models: [model("made-up/model-2")] });
  assert.deepEqual(other.sameAs?.models, [], "a model that race did not have is set beside nothing");
  const why = async (more: object) => {
    const r = await casesOfRace({ race: before, rule: parseRule(flag()), read: readAll, ...more });
    return "why" in r ? r.why : "it gave cases";
  };
  assert.match(await why({}), /None of priority's answers is one of is-bug's/);
  assert.match(await why({ rule: parseRule(rate()), read: async () => ({ from: "public", words: new Map() }) }), /None of the 40 issues .* could be read/);
  const hidden = await casesOfRace({ race: { ...before, from: "private" }, rule: parseRule(rate()), read: async (ids) => ({ from: "public", words: new Map(ids.map((id) => [id, { title: "x", body: "" }])) }) });
  assert.equal("from" in hidden && hidden.from, "private", "a private race stays private");
});

/** Three made-up models, and how far each was when each answer came back. */
const three = ["made-up/model-1", "made-up/model-2", "made-up/model-3"].map((id) => model(id));
const sideBySide = async (n: number, { ask = asTold, how = {}, more = {} }: { ask?: Ask; how?: object; more?: object } = {}) => {
  const back = new Map(three.map((m) => [m.id, 0]));
  let apart = 0;
  let firstDone: number[] | null = null;
  const onRow = (row: { model: string }) => {
    back.set(row.model, back.get(row.model)! + 1);
    const counts = [...back.values()];
    apart = Math.max(apart, Math.max(...counts) - Math.min(...counts));
    if (firstDone === null && Math.max(...counts) === n) firstDone = counts;
  };
  const p = planRace({ rule: flag(), cases: group(n, "yes", "yes", 0.9, "side"), from: "public", models: three, ...more });
  assert.ok("plan" in p, "why" in p ? p.why : "");
  const r = await runRace(p.plan, { capUsd: 5, ask, report: "cases/race/made-up.json", now: () => new Date("2026-12-19T12:00:00.000Z"), onRow, ...how });
  assert.ok("run" in r, "why" in r ? r.why : "");
  return { run: r.run, apart, firstDone: firstDone as number[] | null };
};
const soon = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("the models race side by side: each case goes to every model before the next, so none is ever far ahead", async () => {
  const { apart, firstDone } = await sideBySide(10);
  assert.ok(firstDone!.every((n) => n > 0), "every model has a call back before any has all of its back");
  // That much was always so, since each model's first call goes alone. What is new is that they stay together: no more apart than the
  // six calls that may be out at once, and one.
  assert.ok(apart <= 7, `${apart} apart`);
  const slow = await sideBySide(40, { ask: async (m, job, state, o) => (await soon(m.id.endsWith("2") ? 4 : 0), asTold(m, job, state, o)) });
  assert.ok(slow.apart <= 7, `a slow model: ${slow.apart} apart`);
});

test("the same cases and the same answers are the same run, whatever order the calls are made in or come back", async () => {
  const uneven: Ask = async (m, job, state, o) => {
    await soon(Math.random() * 3);
    const asked = await asTold(m, job, state, o);
    return { ...asked, costUsd: 1e-5 * (1 + Number(/\d+$/.exec(m.id)![0]) / 7) };
  };
  const one = await sideBySide(30, { ask: uneven, how: { workers: 1 } });
  const six = await sideBySide(30, { ask: uneven });
  assert.deepEqual(six.run, one.run);
  assert.deepEqual(one.run.rows.map((x) => x.model), three.flatMap((m) => Array(30).fill(m.id)), "kept by model, then by case");
});

test("a model dropped at its first call takes no turn of the others", async () => {
  const asked: string[] = [];
  const ask = (bad: string | null): Ask => async (m, job, state, o) => {
    asked.push(m.id);
    const a = await asTold(m, job, state, o);
    return m.id === bad ? { ...a, reading: { ...a.reading, pick: null, probability: null }, error: "Made up 500" } : a;
  };
  const { run } = await sideBySide(20, { ask: ask(three[1]!.id) });
  assert.deepEqual(three.map((m) => asked.filter((id) => id === m.id).length), [20, 1, 20]);
  assert.deepEqual(run.models.map((m) => m.asked), [20, 1, 20]);
  // Past the first calls, the two that are left take turns, with no gap where the third was.
  const rest = asked.slice(3);
  assert.ok(rest.every((id, i) => i === 0 || id !== rest[i - 1]), rest.join(" "));
});

test("a race stopped part way, by its cap or by a person, leaves the models about equally far, proposes no line, and sets side by side only what each answered", async () => {
  const before = await raced(sort(), [...group(60, "bug", "bug", 0.9, "side"), ...group(60, "enhancement", "enhancement", 0.9, "new")], { models: three });
  const cases = casesOfRace({ race: before, rule: parseRule(flag()), labels: FOLD, read: async (ids) => ({ from: "public", words: new Map(ids.map((id) => [id, { title: /side/.test(id) ? "yes 0.95" : "no 0.95", body: "" }])) }) });
  const got = await cases;
  assert.ok("cases" in got);
  const more = { cases: got.cases, sameAs: got.sameAs };
  const stop = new AbortController();
  let calls = 0;
  const dear: Ask = async (m, job, state, o) => ({ ...(await asTold(m, job, state, o)), costUsd: 0.01 });
  const NONE = "No model finished, so there are no lines.";
  // Its time runs out at a counted call, as a person's stop does, with the very reason AbortSignal.timeout gives. How many calls fit
  // in a real clock is the machine's to say: on one short of memory, Dec 21, a model was asked 9 in 150 ms.
  const ranOut = AbortSignal.timeout(1);
  while (!ranOut.aborted) await soon(1);
  const late = new AbortController();
  let timedCalls = 0;
  const timed: Ask = async (m, job, state, o) => (await soon(4), ++timedCalls === 100 && late.abort(ranOut.reason), asTold(m, job, state, o));
  for (const [how, ask, words, next] of [
    [{ capUsd: 1 }, dear, "Stopped before passing 100.0 cents.", `${NONE} The cap stopped it: race fewer models or fewer cases, or give it a higher cap.`],
    [{ signal: stop.signal }, async (m, job, state, o) => (++calls === 100 && stop.abort(), asTold(m, job, state, o)), "Stopped when asked.", `${NONE} A person stopped it: race it again to the end, or with fewer models or fewer cases.`],
    [{ signal: late.signal }, timed, "Stopped when its time was up.", `${NONE} Its time ran out: race fewer models or fewer cases.`],
  ] as [{ signal?: AbortSignal }, Ask, string, string][]) {
    const { run, apart } = await sideBySide(120, { ask, how, more });
    assert.equal(run.stopped, words);
    assert.ok(apart <= 7, `${apart} apart`);
    for (const m of run.models) {
      assert.ok(m.asked > 10 && m.asked < 120, `${m.id} was asked ${m.asked}`);
      assert.deepEqual([m.line, m.sides?.yes.line, m.sides?.no.line], [null, null, null]);
      assert.equal(m.why, `It was asked ${m.asked} of 120 cases before the race stopped. ${next}`);
      assert.equal(run.sameAs?.models.find((x) => x.id === m.id)?.cases, m.asked, "side by side on what it answered, and no more");
      assert.ok("why" in linesToSign(run, m.id, ["yes"]));
    }
  }
});

test("where one model had finished when the race stopped, the others' words do not say that none did", async () => {
  // The last call of the last two models is never made: the cap is one call short for each.
  const stop = new AbortController();
  let back = 0;
  const { run } = await sideBySide(30, { ask: async (m, job, state, o) => (++back === 88 && stop.abort(), asTold(m, job, state, o)), how: { workers: 1, signal: stop.signal } });
  assert.deepEqual(run.models.map((m) => m.asked), [30, 29, 29]);
  assert.doesNotMatch(run.models[0]!.why ?? "", /before the race stopped/);
  for (const m of run.models.slice(1)) assert.equal(m.why, "It was asked 29 of 30 cases before the race stopped. Only a model that finished may have lines. A person stopped it: race it again to the end, or with fewer models or fewer cases.");
});

test("an old race kept for its cases, whose lines are null, can never be signed", async () => {
  const kept = await was();
  const imported = parseRaceRun({ ...kept, models: kept.models.map((m) => ({ ...m, line: null, why: "Kept for its cases. It was not raced here." })) });
  for (const r of [lineToSign(imported, "made-up/model-1"), linesToSign(imported, "made-up/model-1")]) assert.match("why" in r ? r.why : "", /proposes no lines .* Kept for its cases/);
});

interface Standing {
  /** Open again, so on no list of closed ones. */
  readonly reopened?: readonly number[];
  /** Answers a question by number, or undefined for GitHub's own way. */
  readonly question?: (numbers: number[]) => Response | Promise<Response> | undefined;
  /** Answers a page of the list, or undefined for GitHub's own way. */
  readonly page?: (page: number, tries: number) => Response | Promise<Response> | undefined;
}
const never = (): Promise<Response> => new Promise(() => undefined);
/**
 * A stand-in GitHub with `most` closed issues, newest first, and a pull request after every second one, as its list has them.
 * 7 is gone and 8 was moved. 9 has no body.
 */
const standIn = (most: number, { reopened = [], question, page }: Standing = {}) => {
  const asked: string[] = [];
  const tries = new Map<number, number>();
  const issue = (n: number) => ({ number: n, title: `T${n}`, body: n === 9 ? null : `b${n}\r\n` });
  const list = Array.from({ length: most }, (_, i) => most - i).filter((n) => n !== 7 && n !== 8 && !reopened.includes(n)).flatMap((n) => [{ ...issue(n), labels: [] }, ...(n % 2 ? [] : [{ ...issue(n + 1_000_000), labels: [], pull_request: {} }])]);
  const send = (async (url: string, init: RequestInit = {}) => {
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer made-up-token");
    const path = url.replace("https://github.example", "");
    if (path === "/graphql") {
      const { query, variables } = JSON.parse(String(init.body)) as { query: string; variables: object };
      assert.ok(init.method === "POST" && query.startsWith("query(") && !/mutation/.test(query));
      assert.deepEqual(variables, { owner: "made-up", name: "repo" });
      const numbers = [...query.matchAll(/number: (\d+)/g)].map((m) => Number(m[1]));
      asked.push(`${numbers.length} by number`);
      return (await question?.(numbers)) ?? Response.json({ data: { repository: { isPrivate: false, ...Object.fromEntries(numbers.map((n) => [`i${n}`, n === 7 || n > most ? null : { ...issue(n), number: n === 8 ? 900 : n }])) } }, errors: numbers.filter((n) => n === 7 || n > most).map((n) => ({ type: "NOT_FOUND", path: ["repository", `i${n}`] })) });
    }
    assert.equal(init.method, undefined, "the list is only ever read");
    if (path === "/repos/made-up/repo") return asked.push("the repo"), Response.json({ private: false });
    const n = Number(/^\/repos\/made-up\/repo\/issues\?state=closed&per_page=100&page=(\d+)$/.exec(path)?.[1] ?? assert.fail(path));
    tries.set(n, (tries.get(n) ?? 0) + 1);
    asked.push(`page ${n}`);
    return (await page?.(n, tries.get(n)!)) ?? Response.json(list.slice((n - 1) * 100, n * 100));
  }) as unknown as typeof fetch;
  return { asked, reader: { token: "made-up-token", api: "https://github.example", send } };
};
const idsTo = (n: number) => Array.from({ length: n }, (_, i) => `made-up/repo#${i + 1}`);
const listed = (asked: readonly string[]) => asked.filter((a) => a.startsWith("page"));
const graphQL = (errors: readonly object[], repository: object | null = null) => Response.json({ data: repository === null ? null : { repository }, errors });

test("many issues are read at once, a hundred to a question, by a query that only reads, and what is gone is left out", async () => {
  const { asked, reader } = standIn(150);
  const got = await issuesByNumber(idsTo(150), reader);
  assert.deepEqual(asked, ["100 by number", "50 by number"], "and the list is not read at all");
  assert.deepEqual([got.from, got.words.size, got.words.has("made-up/repo#7"), got.words.has("made-up/repo#8"), got.words.get("made-up/repo#9")], ["public", 148, false, false, { title: "T9", body: "" }], "7 is gone, and 8 was moved");
  const refuse = (subjects: string[], to: object = reader) => assert.rejects(issuesByNumber(subjects, to), { name: "IssuesError" });
  await refuse(["made-up/repo#1", "other/repo#2"]);
  await refuse(["1"]);
  await refuse([]);
  await refuse(["made-up/repo#1"], { send: reader.send });
});

test("where GitHub will not answer by number, the list of closed issues does, past the newest thousand, with the very same words", async () => {
  const byNumber = await issuesByNumber(idsTo(1_200), standIn(1_200).reader);
  assert.equal(byNumber.words.size, 1_198);
  const ways: Record<string, (numbers: number[]) => Response> = {
    "a sign-in refused": () => new Response("", { status: 403 }),
    "every issue refused": (numbers) => graphQL(numbers.map((n) => ({ type: "FORBIDDEN", path: ["repository", `i${n}`] })), { isPrivate: false, ...Object.fromEntries(numbers.map((n) => [`i${n}`, null])) }),
    "every issue not found": (numbers) => graphQL(numbers.map((n) => ({ type: "NOT_FOUND", path: ["repository", `i${n}`] })), { isPrivate: false, ...Object.fromEntries(numbers.map((n) => [`i${n}`, null])) }),
    "its hourly limit": () => graphQL([{ type: "RATE_LIMITED" }]),
    "no repo": () => graphQL([{ type: "NOT_FOUND", path: ["repository"] }]),
    "broken": () => new Response("<html>", { status: 502 }),
    "no answer that reads": () => new Response("<html>"),
  };
  for (const [why, question] of Object.entries(ways)) {
    const { asked, reader } = standIn(1_200, { question });
    const got = await issuesByNumber(idsTo(1_200), reader);
    assert.equal(asked.filter((a) => a.endsWith("by number")).length, 1, `${why}: asked once, then the list`);
    assert.deepEqual([...got.words], [...byNumber.words], `${why}: the same issues, in the same order, word for word`);
    assert.equal(got.from, "public");
  }
});

test("an issue GitHub answered by number is kept, and only the rest is looked for in its list, which is read no further than it must", async () => {
  // It refuses two of them, and stops answering after the first question.
  const { asked, reader } = standIn(1_200, {
    question: (numbers) => {
      if (!numbers.includes(1_200)) return new Response("", { status: 502 });
      const issues = Object.fromEntries(numbers.map((n) => [`i${n}`, n === 1_199 || n === 1_198 ? null : { number: n, title: "By number", body: "x" }]));
      return graphQL([{ type: "FORBIDDEN", path: ["repository", "i1199"] }], { isPrivate: false, ...issues });
    },
  });
  const ids = Array.from({ length: 200 }, (_, i) => `made-up/repo#${1_200 - i}`);
  const got = await issuesByNumber(ids, reader);
  assert.deepEqual([got.words.size, got.words.get("made-up/repo#1200")?.title, got.words.get("made-up/repo#1199")?.title, got.words.get("made-up/repo#1198")?.title, got.words.get("made-up/repo#1001")?.title], [200, "By number", "T1199", "T1198", "T1001"]);
  assert.deepEqual(listed(asked), ["page 1", "page 2", "page 3", "page 4"], "all found on the first four pages, so no more are read");
});

test("an issue open again is on no list: it is found by number, and left out where only the list answers", async () => {
  const has = async (more: Standing) => (await issuesByNumber(idsTo(30), standIn(30, { reopened: [12], ...more }).reader)).words.has("made-up/repo#12");
  assert.equal(await has({}), true);
  assert.equal(await has({ question: () => new Response("", { status: 403 }) }), false);
});

test("a GitHub that hangs is given up on in time, by number and on the list, though what sends passes no signal on", async () => {
  // Short only where something hangs: a list that answers keeps its own time, since a slow machine may not fit its pages in less.
  const hung = { question: 30, questions: 60 };
  const short = { ...hung, page: 30, list: 120 };
  const by = standIn(250, { question: never });
  assert.equal((await issuesByNumber(idsTo(250), by.reader, hung)).words.size, 248, "the questions hang, and the list answers");
  const began = Date.now();
  await assert.rejects(issuesByNumber(idsTo(250), standIn(250, { question: never, page: never }).reader, short), /did not answer in time/);
  // The package's own shortest limit is 15 seconds, for one question, so under 10 still proves the short ones were kept, and a stall
  // of a few seconds fails nothing.
  assert.ok(Date.now() - began < 10_000);
  // An answer whose body never ends is one that hangs too.
  const half = () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("{")) }));
  assert.equal((await issuesByNumber(idsTo(20), standIn(20, { question: half }).reader, hung)).words.size, 18);
});

test("a list that never ends, or is no list, ends all the same", async () => {
  const question = () => new Response("", { status: 403 });
  const full = () => Response.json(Array.from({ length: 100 }, (_, i) => ({ number: 5_000 + i, title: "x", body: null, labels: [] })));
  await assert.rejects(issuesByNumber(idsTo(20), standIn(20, { question, page: full }).reader, { list: 100 }), /did not answer in time/);
  await assert.rejects(issuesByNumber(idsTo(20), standIn(20, { question, page: () => Response.json({ message: "Made up." }) }).reader), /could not be read/);
});

test("a page that fails for the moment is asked once more, and a list that breaks off is refused whole", async () => {
  const question = () => new Response("", { status: 403 });
  const once = standIn(1_200, { question, page: (n, tries) => (n === 6 && tries === 1 ? new Response("", { status: 502 }) : undefined) });
  assert.equal((await issuesByNumber(idsTo(1_200), once.reader)).words.size, 1_198);
  assert.equal(listed(once.asked).filter((a) => a === "page 6").length, 2);
  await assert.rejects(issuesByNumber(idsTo(1_200), standIn(1_200, { question, page: (n) => (n === 6 ? new Response("", { status: 502 }) : undefined) }).reader), /could not do that just now \(502\)/);
  const limited = standIn(1_200, { question, page: (n) => (n === 6 ? new Response("", { status: 429 }) : undefined) });
  await assert.rejects(issuesByNumber(idsTo(1_200), limited.reader), /asked too much for now/);
  assert.equal(listed(limited.asked).filter((a) => a === "page 6").length, 1, "a refusal is not asked again");
});

test("the mock answers a Flag and a Rate in their own shape, whose lines may be signed", async () => {
  const says = (n: number, title: string, truth: string): Case[] => Array.from({ length: n }, (_, i) => ({ id: `${title}${i}`, state: { title, body: "" }, truth }));
  const f = await raced(flag(), [...says(120, "I say yes", "yes"), ...says(120, "I say no", "no"), ...says(20, "know nothing", "no")], { models: [MOCK_MODEL] }, mockAsk);
  assert.ok("lines" in linesToSign(f, MOCK_MODEL.id, ["yes", "no"]), "and no inside know is no answer");
  const r = await raced(rate(), [...says(120, "level 1 it is", "1"), ...says(20, "level 12", "3")], { models: [MOCK_MODEL] }, mockAsk);
  assert.equal(only(r).right, 140);
  assert.equal(TARGETS.call, 0.9);
});
