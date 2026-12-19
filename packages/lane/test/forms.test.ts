// A Flag and a Rate in the lane, by Nate's order of Dec 18, Phase H: how each is asked, read, banded, and kept, and what a
// sure no never does. Everything here is made up, but for the answers Jev gave on made-up text, read from the probe.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { Experimental_DecisionMockModelV4 } from "ai/test";

import {
  apply,
  appMayApply,
  askModel,
  band,
  decide,
  fileLineShut,
  isSureNo,
  jobFromRule,
  linesOf,
  loadLines,
  questionFingerprint,
  questionOf,
  readAnswer,
  readBoolean,
  readScore,
  share,
  shutFileLines,
  TicketStore,
  type AskedAs,
  type FlagLines,
  type Job,
  type Line,
  type Reading,
  type Ticket,
} from "../src/index.ts";

const example = (form: "flag" | "rate") => ({ ...JSON.parse(readFileSync(new URL(`../../shapes/examples/rule.${form}.made-up.json`, import.meta.url), "utf8")), madeUp: undefined });
const flag = jobFromRule(example("flag"));
/** Its levels are named 3, 2, 1, lowest first, so a record would put them the other way round. */
const rate = jobFromRule(example("rate"));
const sort: Job = { id: "type", instructions: "Pick one.", options: { yes: "Broken.", no: "Not." }, undo: true, outsideEffect: false, floor: "ask" };

const line = (job: Job, over: Partial<Line> = {}, askedAs?: AskedAs): Line => ({
  job: job.id, model: "m/1", file: 0.9, call: 0.6, zeroDataRetention: true, signedBy: "test", signedAt: "2026-12-18T00:00:00.000Z",
  evidence: { model: "m/1", questionFingerprint: questionFingerprint(job), cases: 400, rightRate: 0.9, aboveCall: { cases: 300, right: 285 }, aboveFile: { cases: 120, right: 117 }, askedWith: [], ...(askedAs ? { askedAs } : {}), report: "test", measuredAt: "2026-12-18T00:00:00.000Z" },
  ...over,
});
const sides = (yes: Partial<Line> | null, no: Partial<Line> | null): FlagLines => ({
  job: flag.id, model: "m/1", zeroDataRetention: true, askedAs: "boolean",
  yes: yes && line(flag, { answer: "yes", ...yes }, "boolean"),
  no: no && line(flag, { answer: "no", ...no }, "boolean"),
});
const store = () => new TicketStore(mkdtempSync(join(tmpdir(), "lines-forms-")));
const boolean = (p: number): Reading => readBoolean({ type: "boolean", probability: p }, {}, "m/1", "pick");
/** A model that answers as it is told, and keeps what it was asked. */
function says(answer: object) {
  const asked: { type: string; criteria?: unknown }[] = [];
  const model = new Experimental_DecisionMockModelV4({
    provider: "m",
    modelId: "m/1",
    supportedQuestionTypes: ["choice", "boolean", "score"],
    doDecide: async ({ questions }) => {
      asked.push(questions["pick"] as never);
      return { answers: { pick: answer as never }, usage: { inputTokens: 1, outputTokens: 0 }, warnings: [], response: { modelId: "m/1" } };
    },
  });
  return { model, asked };
}
const decided = async (job: Job, lines: Line | FlagLines | null, answer: object) => {
  const { model, asked } = says(answer);
  const kept = store();
  return { ...(await decide({ job, subject: "made-up/sandbox#1", state: { title: "x" }, model, line: lines, store: kept })), asked, kept };
};

// ---------- What Jev really sent ----------
test("the adapter reads the live answers: a yes or no says the side that answered, and a scale its likeliest level", () => {
  const { models } = JSON.parse(readFileSync(new URL("./fixtures/form-shapes.json", import.meta.url), "utf8"));
  const calls = models["typesafe-ai/jev-1.14.0"].calls as { issue: string; form: string; answer: object; providerMetadata: unknown; modelId: string }[];
  const of = (issue: string, form: string) => calls.find((c) => c.issue === issue && c.form === form)!;
  const read = (issue: string) => {
    const c = of(issue, "boolean");
    return readBoolean(c.answer, c.providerMetadata, c.modelId, "pick");
  };
  assert.deepEqual([read("clear").pick, read("clear").probability], ["yes", 0.72]);
  assert.deepEqual([read("unclear").pick, read("unclear").probability], ["no", 0.64], "0.36 for yes is a no at 0.64");
  assert.equal(read("clear").confidence, null, "TypeSafe sends none with a yes or no");
  const c = of("clear", "score");
  const scale = readScore(c.answer, ["p2", "p1", "p0"], c.providerMetadata, c.modelId, "pick");
  assert.deepEqual([scale.pick, scale.probability, scale.place, scale.confidence], ["p2", 0.6, 0.41, 0.4]);
  assert.deepEqual(scale.ranked, ["p2", "p1", "p0"]);
});

// ---------- How each is asked ----------
test("each type is asked its own way: a Flag's sentences are what true and false mean, and a Rate's levels go lowest first", async () => {
  assert.deepEqual(questionOf(flag, "boolean"), { type: "boolean", instructions: flag.instructions, criteria: { true: "Made up: a change across many files.", false: "Made up: a change of a few lines." } });
  assert.deepEqual((questionOf(rate, "score") as { criteria: unknown }).criteria, ["Made up: it touches nothing a person sees.", "Made up: it changes one screen.", "Made up: it changes what is kept."], "with levels named 3, 2, 1");
  assert.equal(questionOf(sort, "choice").type, "choice");
  for (const [job, way] of [[sort, "boolean"], [flag, "score"], [rate, "boolean"]] as const) assert.throws(() => questionOf(job, way), /is never asked as a/);
  const { model, asked } = says({ type: "boolean", probability: 0.7 });
  await askModel({ job: flag, state: "x", model, zeroDataRetention: true });
  assert.equal(asked[0]?.type, "boolean", "left out, the way is the rule's own");
});

test("decide asks the way the line was measured, so a Flag or a Rate measured as a choice is asked as one", async () => {
  const yes = { type: "choice", choice: "yes", probabilities: { yes: 0.95, no: 0.05 } };
  const asChoice = { ...sides({}, {}), askedAs: "choice" as const };
  const f = await decided(flag, asChoice, yes);
  assert.deepEqual([f.asked[0]?.type, f.result.band, f.reading.pick, f.reading.probability], ["choice", "sure", "yes", 0.95]);
  const r = await decided(rate, line(rate, {}, "choice"), { type: "choice", choice: "2", probabilities: { 1: 0.1, 2: 0.7, 3: 0.2 } });
  assert.deepEqual([r.asked[0]?.type, r.reading.pick, r.result.band], ["choice", "2", "likely"]);
  const native = await decided(rate, line(rate, {}, "score"), { type: "score", score: 1.1, probabilities: { 0: 0.1, 1: 0.7, 2: 0.2 } });
  assert.deepEqual([native.asked[0]?.type, native.reading.pick, native.reading.place], ["score", "2", 1.1]);
});

// ---------- How each is read ----------
test("the no side is one less yes, and exactly half is a yes", () => {
  assert.deepEqual([boolean(0.5).pick, boolean(0.5).probability], ["yes", 0.5]);
  assert.deepEqual([boolean(0.49).pick, boolean(0.49).probability], ["no", 0.51]);
  assert.deepEqual(boolean(0.36).probabilities, { yes: 0.36, no: 0.64 });
  const tie = readAnswer(flag, "choice", { type: "choice", choice: "no", probabilities: { yes: 0.5, no: 0.5 } }, {}, "m/1", "pick");
  assert.equal(tie.pick, "yes", "asked as a choice, half is a yes too");
});

test("at every hundredth from 0.50 to 1.00, a no meets its own line, and a hair under never does", () => {
  let drifted = 0;
  for (let h = 50; h <= 100; h++) {
    const at = h / 100;
    const yes = (100 - h) / 100;
    if (1 - yes < at) drifted++;
    if (h > 50) {
      const r = boolean(yes);
      assert.deepEqual([r.pick, r.probability], ["no", at]);
      assert.equal(band(r, flag, sides(null, { call: at, file: at })).band, "sure", `at ${at}`);
      assert.equal(band(boolean(yes + 0.001), flag, sides(null, { call: at, file: at })).band === "sure", false, `just under ${at}`);
    }
    assert.equal(band(boolean(at), flag, sides({ call: at, file: at }, null)).band, "sure", `yes at ${at}`);
  }
  assert.ok(drifted > 0, "in floating point, some fall short: this test would fail without the rounding");
  assert.equal(share(1 - 0.0551), 0.9449, "and it lifts nothing over a line it did not reach");
});

test("a scale with a place and no probability for a level is a missing number, never a guess", async () => {
  for (const answer of [{ type: "score", score: 1.2 }, { type: "score", score: 1.2, probabilities: { 0: 0.4, 1: 0.6 } }, { type: "refusal" }]) {
    const r = readScore(answer, ["3", "2", "1"], {}, "m/1", "pick");
    assert.deepEqual([r.pick, r.probability], [null, null]);
    assert.deepEqual(band(r, rate, line(rate, {}, "score")), { band: "unsure", floor: true, reason: "missing-number" });
  }
  assert.equal(readScore({ type: "score", score: 0.5, probabilities: { 0: 0.5, 1: 0.5, 2: 0 } }, ["3", "2", "1"], {}, "m/1", "pick").pick, "3", "a tie goes to the lower level");
  for (const answer of [{ type: "refusal" }, { type: "choice", choice: "yes" }, { type: "boolean" }, { type: "boolean", probability: 7 }, undefined]) assert.equal(readBoolean(answer, {}, "m/1", "pick").probability, null);
});

// ---------- The bands ----------
test("a Flag at each of its lines, side by side, and a missing confidence never puts it at its floor", () => {
  const both = sides({ call: 0.6, file: 0.9 }, { call: 0.7, file: 0.95 });
  const at = (p: number) => {
    const r = band(boolean(p), flag, both);
    assert.equal(r.floor, false);
    return `${boolean(p).pick} ${r.band}`;
  };
  assert.deepEqual([0.9, 0.89, 0.6, 0.59, 0.31, 0.3, 0.06, 0.05].map(at), ["yes sure", "yes likely", "yes likely", "yes unsure", "no unsure", "no likely", "no likely", "no sure"]);
});

test("a Flag signed on one side asks about the other, with its numbers, and even where its floor adds nothing", async () => {
  const skip = { ...flag, floor: "skip" as const };
  const yesOnly = { ...sides({}, null) };
  assert.deepEqual(band(boolean(0.01), skip, yesOnly), { band: "unsure", floor: false, reason: "side-closed" });
  assert.equal(band(boolean(0.99), skip, yesOnly).band, "sure");
  assert.equal(band(boolean(0.99), skip, sides(null, {})).reason, "side-closed");
  const { tickets } = await decided(skip, yesOnly, { type: "boolean", probability: 0.01 });
  assert.deepEqual(tickets.map((t) => [t.pick, t.probability, t.band, t.floor]), [["no", 0.99, "unsure", false], ["yes", 0.01, "unsure", false]]);
  const none = await decided(skip, null, { type: "boolean", probability: 0.99 });
  assert.deepEqual([none.result.reason, none.tickets.length, none.asked.length], ["line-closed", 0, 0], "with no side signed it is at its floor, and no model is asked");
});

test("a yes needs an undo and nothing outside to file. A sure no needs neither, and an ask-only answer never files on either side", () => {
  for (const job of [{ ...flag, undo: false }, { ...flag, outsideEffect: true }]) {
    assert.equal(band(boolean(0.99), job, sides({}, {})).reason, "file-needs-undo");
    assert.equal(band(boolean(0.01), job, sides({}, {})).band, "sure");
  }
  const only = { ...flag, askOnly: ["yes", "no"] };
  for (const p of [0.99, 0.01]) assert.deepEqual(band(boolean(p), only, sides({}, {})), { band: "likely", floor: false, reason: "ask-only-option" });
});

test("a Rate is banded as a Sort is, and its ask-only level never files", () => {
  const read = (probabilities: object) => readScore({ type: "score", score: 1, probabilities }, ["3", "2", "1"], {}, "m/1", "pick");
  const r = line(rate, {}, "score");
  assert.equal(band(read({ 0: 0.95, 1: 0.05, 2: 0 }), rate, r).band, "sure");
  assert.equal(band(read({ 0: 0.6, 1: 0.4, 2: 0 }), rate, r).band, "likely");
  assert.equal(band(read({ 0: 0.5, 1: 0.4, 2: 0.1 }), rate, r).band, "unsure");
  assert.equal(band(read({ 0: 0, 1: 0.05, 2: 0.95 }), rate, r).reason, "ask-only-option");
});

test("lines of the wrong shape for the rule are no lines", () => {
  assert.equal(band(boolean(0.99), flag, line(flag)).reason, "line-closed");
  assert.equal(band({ ...boolean(0.99) }, sort, sides({}, {})).reason, "line-closed");
});

// ---------- The tickets ----------
test("a sure no files nothing and the app may not apply it. A Sort's option called no is an option like any other", async () => {
  const { tickets, kept } = await decided(flag, sides({}, {}), { type: "boolean", probability: 0.01 });
  const [no, yes] = tickets as [Ticket, Ticket];
  assert.deepEqual([no.pick, no.band, no.form, isSureNo(no), appMayApply(no)], ["no", "sure", "flag", true, false]);
  assert.deepEqual([isSureNo(yes), appMayApply(yes)], [false, false]);
  await assert.rejects(apply(kept, no.id, { kind: "app", id: "lines:test" }, () => assert.fail("it did something")), /needs a person's yes/);
  const s = await decided(sort, line(sort), { type: "choice", choice: "no", probabilities: { yes: 0.01, no: 0.99 } });
  assert.deepEqual([s.tickets[0]!.form, isSureNo(s.tickets[0]!), appMayApply(s.tickets[0]!)], [undefined, false, true]);
});

test("every ticket keeps its own likelihood and its type, and at its floor a Rate's options come in its own order", async () => {
  const f = await decided(flag, sides({}, {}), { type: "boolean", probability: 0.72 });
  assert.deepEqual(f.tickets.map((t) => [t.pick, t.probability]), [["yes", 0.72], ["no", 0.28]]);
  const r = await decided(rate, line(rate, {}, "score"), { type: "score", score: 1.1, probabilities: { 0: 0.1, 1: 0.7, 2: 0.2 } });
  assert.deepEqual(r.tickets.map((t) => [t.pick, t.probability, t.form]), [["2", 0.7, "rate"], ["1", 0.2, "rate"], ["3", 0.1, "rate"]]);
  const floor = await decided(rate, null, {});
  assert.deepEqual(floor.tickets.map((t) => t.pick), ["3", "2", "1"]);
});

// ---------- The undo guard ----------
test("the undo guard shuts a Flag's yes side alone, and never counts a no", () => {
  const both = sides({}, {});
  assert.deepEqual([fileLineShut(both).yes?.file, fileLineShut(both).no?.file, fileLineShut(both).yes?.call], [null, 0.9, 0.6]);
  assert.equal(fileLineShut(sides(null, {})).yes, null);
  assert.equal(fileLineShut(line(sort)).file, null);
  const filed = (i: number, pick: string, undone: boolean, form?: "flag") =>
    ({ id: `t${i}`, rule: "is-bug", pick, ...(form ? { form } : {}), state: undone ? "undone" : "applied", appliedBy: "lines:morning-brief", appliedAt: new Date(Date.UTC(2026, 11, 18, 0, i)).toISOString() }) as Ticket;
  const undos = [0, 1, 2].map((i) => filed(i, "yes", true, "flag"));
  const nos = Array.from({ length: 30 }, (_, i) => filed(i + 10, "no", false, "flag"));
  assert.deepEqual(shutFileLines([...undos, ...nos]), ["is-bug"], "thirty nos after them do not push three undos out of the last 20");
  assert.deepEqual(shutFileLines([0, 1, 2].map((i) => filed(i, "no", true, "flag"))), []);
});

// ---------- The lines file ----------
const asFile = (...lines: Line[]) => ({ version: 1, lines: lines.map(({ job, ...rest }) => ({ rule: job, ...rest })) });
test("a Flag's lines open by side, apart from the rest, so code that knows one line a rule leaves it at its floor", () => {
  const yes = line(flag, { answer: "yes" }, "boolean");
  const no = line(flag, { answer: "no" }, "boolean");
  const all = loadLines(asFile(yes, no, line(sort), line(rate, {}, "score")), [flag, sort, rate]);
  assert.deepEqual([all.closed, [...all.open.keys()], [...all.flags.keys()]], [[], [sort.id, rate.id], [flag.id]]);
  const both = linesOf(all, flag.id) as FlagLines;
  assert.deepEqual([both.yes?.answer, both.no?.answer, both.askedAs, both.model], ["yes", "no", "boolean", "m/1"]);
  assert.equal(linesOf(all, "no-such-rule"), null);
  const one = loadLines(asFile(no), [flag]).flags.get(flag.id);
  assert.deepEqual([one?.yes, one?.no?.call], [null, 0.6]);
});

test("a Flag's line that is wrong stays shut, and says which side and why", () => {
  const yes = line(flag, { answer: "yes" }, "boolean");
  const no = line(flag, { answer: "no" }, "boolean");
  const closed = (...lines: Line[]) => {
    const got = loadLines(asFile(...lines), [flag, sort, rate]);
    return [got.flags.size + got.open.size, got.closed.map((c) => `${c.job} ${c.answer ?? "-"} ${c.reason}`)];
  };
  assert.deepEqual(closed(line(flag, {}, "choice")), [0, [`${flag.id} - wrong-side`]]);
  assert.deepEqual(closed(line(sort, { answer: "yes" }, "choice")), [0, ["type yes wrong-side"]]);
  assert.deepEqual(closed(yes, yes), [0, [`${flag.id} yes duplicate`]]);
  assert.deepEqual(closed(yes, { ...no, model: "m/2", evidence: { ...no.evidence, model: "m/2" } }), [0, [`${flag.id} yes sides-differ`, `${flag.id} no sides-differ`]]);
  assert.deepEqual(closed(yes, line(flag, { answer: "no" }, "choice")), [0, [`${flag.id} yes sides-differ`, `${flag.id} no sides-differ`]]);
  assert.deepEqual(closed(line(sort, {}, "score")), [0, ["type - asked-differently"]], "a Sort is only ever asked as a choice");
  const few = loadLines(asFile(yes, { ...no, evidence: { ...no.evidence, aboveFile: { cases: 99, right: 99 } } }), [flag]);
  assert.deepEqual([few.flags.get(flag.id)?.yes?.file, few.flags.get(flag.id)?.no?.file, few.closed], [0.9, null, [{ job: flag.id, reason: "too-few-cases-for-file-line", answer: "no" }]], "each side is held to its own cases");
});
