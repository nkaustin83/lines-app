// A Flag and a Rate through the owner's yeses, by Nate's order of Dec 18, Phase H: signed by side, where each runs, and
// "mark" for what "flag" was.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseLines, parseRule, parseYeses, wordsFingerprint } from "@eve-lines/shapes";

import { askedRuleIds, briefRuleIds, briefRulesSource, convert, fileLineOf, GENERATED, giveYes, readRuleset, saveDraft, type Ask, type Files, type Result, type UnsignedLine } from "../src/index.ts";
import { withChange } from "../src/files.ts";
import { accepted, files, given, json, labelsOf, lineOf, OWNER, ruleOf } from "./made-up.ts";

const SIGN = "2026-12-10T13:00:00-08:00";
const LATER = "2026-12-10T14:00:00-08:00";
const YES_NO = [{ id: "yes", sentence: "It is." }, { id: "no", sentence: "It is not." }];
const LEVELS = [{ id: "3", sentence: "Low." }, { id: "2", sentence: "Mid." }, { id: "1", sentence: "High." }];
const flagOf = (more: object = {}) => accepted("is-bug", { form: "flag", options: YES_NO, ...more });
const rateOf = (more: object = {}) => accepted("urgency", { form: "rate", options: LEVELS, ...more });
const side = (rule: object, answer: "yes" | "no", more: Partial<UnsignedLine> = {}, evidence: object = {}) => lineOf(rule, { answer, ...more }, { askedAs: "boolean", ...evidence });

async function yes(at: Files, ask: Ask, how = given()): Promise<Files> {
  const r = await giveYes(at, ask, how);
  assert.ok(r.ok, r.ok ? "" : r.why);
  return withChange(at, r.files);
}
const refused = (r: Result, why: RegExp) => assert.ok(!r.ok && why.test(r.why), r.ok ? "it was taken" : r.why);
const stateOf = async (at: Files, id: string) => (await readRuleset(at)).rules.find((r) => r.id === id)!;
const sign = (rule: string, lines: readonly UnsignedLine[]): Ask => ({ kind: "sign", rule, lines });
const typed = (at = SIGN) => given(at, { typed: "is-bug" });

test("a Flag's whole life: a draft, accepted, both sides signed by one press, off, on, reopened, undone, deleted", async () => {
  let at: Files = files({ size: accepted("size") });
  const draft = ruleOf("is-bug", { form: "flag", options: YES_NO });
  const made = await convert(at, { rule: draft, labels: labelsOf({ runs: "asked" }) }, given());
  assert.ok(made.ok, made.ok ? "" : made.why);
  at = withChange(at, made.files);
  assert.deepEqual([(await stateOf(at, "is-bug")).state, (await stateOf(at, "is-bug")).inBrief], ["accepted", false]);

  const lines = [await side(draft, "no", { call: 0.7 }), await side(draft, "yes")];
  const r = await giveYes(at, sign("is-bug", lines), typed());
  assert.ok(r.ok, r.ok ? "" : r.why);
  assert.equal(r.message, `rules/is-bug: signed for made-up/model-1, on yes, a call line at 0.8, a file line at 0.95; on no, a call line at 0.7, a file line at 0.95, by ${OWNER} at ${SIGN}`);
  at = withChange(at, r.files);
  const kept = parseLines(JSON.parse(at["rules/is-bug/lines.json"] as string)).lines;
  assert.deepEqual(kept.map((l) => [l.answer, l.call, l.signedBy]), [["yes", 0.8, OWNER], ["no", 0.7, OWNER]], "yes first, whatever order they came in");
  const yeses = parseYeses(JSON.parse(at["rules/yeses.json"] as string)).yeses.filter((y) => y.kind === "sign");
  assert.deepEqual(yeses.map((y) => [y.line.answer, y.at]), [["yes", SIGN], ["no", SIGN]], "each side on record, with the one time");

  const s = await stateOf(at, "is-bug");
  assert.deepEqual([s.state, s.line, s.lines.map((l) => l.answer), fileLineOf(s)?.answer], ["signed", null, ["yes", "no"], "yes"]);
  // The list carries both sides. packages/cli's tests open such a list in the lane.
  const listed = /export const briefLines = (\{[\s\S]*\}) as const;/.exec(at[GENERATED] as string)?.[1] as string;
  assert.deepEqual(parseLines(new Function(`return ${listed}`)()).lines.map((l) => [l.rule, l.answer, l.call]), [["is-bug", "yes", 0.8], ["is-bug", "no", 0.7]]);

  at = await yes(at, { kind: "off", rule: "is-bug" });
  assert.doesNotMatch(at[GENERATED] as string, /is-bug/, "off takes it out of the one list, so the ask tool has it no more");
  at = await yes(at, { kind: "on", rule: "is-bug" });
  assert.deepEqual([await briefRuleIds(at), await askedRuleIds(at)], [["size"], ["is-bug"]]);
  at = await yes(at, { kind: "reopen", rule: "is-bug" });
  const words = await wordsFingerprint(parseRule(draft));
  at = await yes(at, { kind: "undo", rule: "is-bug", words });
  assert.deepEqual([(await stateOf(at, "is-bug")).state, (await stateOf(at, "is-bug")).lines], ["draft", []]);
  at = await yes(at, { kind: "delete", rule: "is-bug", words });
  assert.equal(await stateOf(at, "is-bug"), undefined);
});

test("one side may be signed and not the other, and a press says the whole of it: a side left out is not signed any more", async () => {
  let at = files({ "is-bug": flagOf() });
  const both = [await side(flagOf(), "yes"), await side(flagOf(), "no")];
  at = await yes(at, sign("is-bug", both), typed());
  at = await yes(at, sign("is-bug", [both[1] as UnsignedLine]), typed(LATER));
  const s = await stateOf(at, "is-bug");
  assert.deepEqual([s.state, s.lines.map((l) => l.answer), fileLineOf(s)], ["signed", ["no"], null]);
  refused(await giveYes(at, { kind: "reopen", rule: "is-bug" }, given(LATER)), /no signed file line to reopen/);
  refused(await giveYes(at, sign("is-bug", [both[1] as UnsignedLine]), typed(LATER)), /signed already, these ones/);
  // A side put back by hand, whose yes was to an earlier press, stays shut.
  const lines = parseLines(JSON.parse(at["rules/is-bug/lines.json"] as string)).lines;
  const byHand = { ...at, "rules/is-bug/lines.json": json({ version: 1, lines: [{ ...lines[0], answer: "yes" }, lines[0]] }) };
  assert.deepEqual((await stateOf(byHand, "is-bug")).lines.map((l) => l.answer), ["no"]);
});

test("signing a Flag refuses, in words, what is not its sides, whole and from one race", async () => {
  const at = files({ "is-bug": flagOf(), size: accepted("size"), urgency: rateOf() });
  const yesSide = await side(flagOf(), "yes");
  const noSide = await side(flagOf(), "no");
  const give = (lines: readonly UnsignedLine[]) => giveYes(at, sign("is-bug", lines), typed());
  refused(await give([]), /Say which side/);
  refused(await give([await lineOf(flagOf())]), /which side it is for/);
  refused(await give([yesSide, yesSide]), /there twice/);
  refused(await give([yesSide, { ...noSide, model: "made-up/model-2", evidence: { ...noSide.evidence, model: "made-up/model-2" } }]), /two races/);
  refused(await give([yesSide, await side(flagOf(), "no", {}, { askedAs: "choice" })]), /two races/);
  refused(await give([yesSide, await side(flagOf(), "no", {}, { aboveFile: { cases: 99, right: 99 } })]), /99 cases sit above the file line, on the no side, and it needs 100/);
  refused(await giveYes(at, sign("size", [{ ...(await lineOf(accepted("size"))), answer: "yes" }]), given(SIGN, { typed: "size" })), /one pair of lines, and no sides/);
  refused(await giveYes(at, { kind: "sign", rule: "urgency", line: await lineOf(rateOf(), {}, {}) }, given(SIGN, { typed: "size" })), /type the rule's name/);
  assert.ok((await giveYes(at, { kind: "sign", rule: "urgency", line: await lineOf(rateOf(), {}, { askedAs: "score" }) }, given(SIGN, { typed: "urgency" }))).ok);
});

test("a yes that cannot be undone has no file line, and its no may", async () => {
  for (const more of [{ undo: false }, { outsideEffect: true }]) {
    const rule = flagOf(more);
    const at = files({ "is-bug": rule });
    refused(await giveYes(at, sign("is-bug", [await side(rule, "yes")]), typed()), /never files/);
    assert.ok((await giveYes(at, sign("is-bug", [await side(rule, "no"), await side(rule, "yes", { file: null }, { aboveFile: null })]), typed())).ok);
  }
});

test("where a rule runs can change later, and it stays accepted and signed", async () => {
  let at = files({ "is-bug": flagOf() });
  at = await yes(at, sign("is-bug", [await side(flagOf(), "yes")]), typed());
  assert.deepEqual([await briefRuleIds(at), await askedRuleIds(at)], [["is-bug"], []], "a labels file from before runs in the Brief");
  const moved = await saveDraft(at, { rule: JSON.parse(at["rules/is-bug/rule.json"] as string), labels: labelsOf({ runs: "asked" }) });
  assert.ok(moved.ok);
  at = withChange(at, moved.files);
  assert.deepEqual([(await stateOf(at, "is-bug")).state, await briefRuleIds(at), await askedRuleIds(at)], ["signed", [], ["is-bug"]]);
  assert.equal(at[GENERATED], await briefRulesSource(at));
  assert.match(at[GENERATED] as string, /briefRules: readonly string\[\] = \[\]/);
  assert.match(at[GENERATED] as string, /"rule":"is-bug"/, "its signed line is there for the ask tool");
});

test("a Sort is written without its type, whoever says it, and the old word for mark is not added beside the new", async () => {
  const r = await saveDraft(files(), { rule: ruleOf("size", { form: "sort" }), labels: labelsOf({ type: "mark" }) });
  assert.ok(r.ok);
  assert.equal(Object.hasOwn(JSON.parse(r.files["rules/size/rule.json"] as string), "form"), false);
  assert.equal(r.files["rules/lists.json"], undefined, "a copy whose lists say flag has mark already");
  const fresh = await saveDraft({ "config/owner.json": json({ github: OWNER }) }, { rule: ruleOf("size"), labels: labelsOf({ type: "flag" }) });
  assert.ok(fresh.ok);
  assert.deepEqual(JSON.parse(fresh.files["rules/lists.json"] as string).types, ["label", "route", "mark"]);
});
