// What a person should know before they convert a rule. Planted on stale-issues, the rule Nate converted and took back.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseRule } from "@eve-lines/shapes";
import area from "../../../../rules/area/rule.json" with { type: "json" };
import hasProof from "../../../../rules/has-proof/rule.json" with { type: "json" };
import priority from "../../../../rules/priority/rule.json" with { type: "json" };
import typeRule from "../../../../rules/type/rule.json" with { type: "json" };
import { emptyRule } from "../drafts/rule-draft.ts";
import { insightsOf } from "./insight.ts";
import { noLabels } from "./ruleset.ts";

const NEW = { project: "eve", workflow: "new-issues", type: "label", tags: [] };
// As Nate converted it, Dec 10.
const STALE = {
  ...emptyRule("eve, a model, in the workbench"),
  id: "stale-issues",
  question: "What best describes this issue's current status?",
  options: [
    { id: "still-active", sentence: "The issue still needs attention." },
    { id: "no-longer-relevant", sentence: "The issue no longer needs attention." },
    { id: "unclear", sentence: "There is not enough information to tell whether the issue still needs attention." },
  ],
  wayOut: "unclear",
};
const BRIEF = { project: "eve", workflow: "new-issues" };
const ids = (r: Parameters<typeof insightsOf>[0], l = NEW as Parameters<typeof insightsOf>[1]) => insightsOf(r, l, BRIEF, true).map((i) => i.id);

test("stale-issues: each thing Nate was told after converting it is said before", () => {
  assert.deepEqual(insightsOf(STALE, NEW, BRIEF, true).map((i) => [i.rethink, i.says]), [
    [true, 'It says "stale", so a date may decide it. Code can read a date, with no model to race and no line to sign.'],
    [true, 'It says "stale", but it will be asked about new issues. Most of those would get the same answer.'],
    [false, "Once you convert it, the Brief asks you about it on every new GitHub issue, until you sign its lines."],
    [false, "Its lines are signed after a race, which measures models on cases a person labeled."],
  ]);
});

test("by its words alone, under another id, it is still told", () => {
  assert.deepEqual(ids({ ...STALE, id: "check" }), ["not-new", "runs", "cases"]);
});

test("the four rules Nate kept are told nothing to think again about", () => {
  for (const r of [area, hasProof, priority, typeRule]) assert.deepEqual(insightsOf(parseRule(r), NEW, BRIEF, true).filter((i) => i.rethink), [], r.id);
});

test("what it will do follows its floor and its labels", () => {
  const r = parseRule(priority);
  assert.deepEqual(ids(r), ["runs", "cases"]);
  assert.deepEqual(ids({ ...r, floor: "skip" }), ["quiet", "cases"]);
  const asked = "Once you convert it and sign its lines, your coding agent can ask it. Until then nothing runs it, and it asks you nothing.";
  for (const l of [{ ...NEW, runs: "asked" as const }, { ...NEW, project: "made-up-shop", workflow: "orders" }]) assert.deepEqual(insightsOf(r, l, BRIEF, true).map((i) => [i.id, i.says])[0], ["asked", asked]);
  assert.deepEqual(insightsOf(STALE, { ...NEW, runs: "asked" }, BRIEF, true).map((i) => i.id), ["date", "asked", "cases"], "one asked when needed may be about an old issue");
  assert.deepEqual(ids(r, noLabels()), ["cases"]);
});

test("a field decides it, and a date wins when both do", () => {
  const of = (question: string) => ids({ ...parseRule(priority), question }, noLabels());
  assert.deepEqual(of("Pick whether this issue is unassigned."), ["field", "cases"]);
  assert.deepEqual(of("Pick whether this unassigned issue had no activity in 30 days."), ["date", "cases"]);
  assert.deepEqual(of("Pick whether this issue is polite."), ["cases"]);
});
