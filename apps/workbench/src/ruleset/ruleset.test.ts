// Rules' sections, filter, marks, and Copy to project, by Nate's answers of Dec 9.
import assert from "node:assert/strict";
import { test } from "node:test";

import area from "../../../../rules/area/rule.json" with { type: "json" };
import hasProof from "../../../../rules/has-proof/rule.json" with { type: "json" };
import priority from "../../../../rules/priority/rule.json" with { type: "json" };
import typeRule from "../../../../rules/type/rule.json" with { type: "json" };
import { parseRule } from "@eve-lines/shapes";
import { parseRuleDraft } from "../drafts/rule-draft.ts";
import { answerShape, copyToProject, defaultView, isBlank, isDefault, type Labels, narrowChoices, noLabels, parseView, type RulesetItem, sectionsOf, slugOf, tagsOf, slugWords } from "./ruleset.ts";

const item = (raw: unknown, labels: Partial<Labels> = {}, more: Partial<RulesetItem> = {}): RulesetItem => {
  const rule = parseRule(raw);
  return { key: rule.id, rule, labels: { ...noLabels(), ...labels }, state: "accepted", uncommitted: false, off: false, converted: false, noDelete: false, waiting: false, madeUp: false, needs: null, ...more };
};
const eve = { project: "eve", workflow: "new-issues" };
const FOUR = [item(typeRule, { ...eve, type: "label", tags: ["github"] }), item(hasProof, { ...eve, type: "flag" }), item(area, { ...eve, type: "label", tags: ["github"] }), item(priority, { ...eve, type: "label", tags: ["github"] })];
const LISTS = { project: ["eve"], workflow: ["new-issues"], type: ["label", "route", "flag"] };
const shown = (s: ReturnType<typeof sectionsOf>) => s.map((x) => [x.words, x.groups.map((g) => [g.words, g.items.map((i) => i.rule.id)])]);

test("by default: project, then rule type, in the order of Nate's list of types", () => {
  assert.deepEqual(shown(sectionsOf(FOUR, defaultView(), LISTS)), [["Eve", [["Label", ["area", "priority", "type"]], ["Flag", ["has-proof"]]]]]);
});

test("a rule with no project yet comes first, in a section that says so", () => {
  const draft = item(typeRule, {}, { key: "d", state: "draft" });
  assert.deepEqual(shown(sectionsOf([...FOUR, draft], defaultView(), LISTS)).map((s) => s[0]), ["No project yet", "Eve"]);
});

test("every rule shows once, whatever the sections", () => {
  for (const by of ["project", "type", "workflow", "state"] as const) {
    const all = sectionsOf(FOUR, { ...defaultView(), by, then: "none" }, LISTS).flatMap((s) => s.groups.flatMap((g) => g.items));
    assert.equal(all.length, 4, by);
  }
});

test("the filter narrows by project, workflow, tag, rule type, and state", () => {
  const some = [...FOUR, item(typeRule, { project: "shop", workflow: "orders", type: "route", tags: ["triage"] }, { key: "x", uncommitted: true })];
  const count = (show: object) => sectionsOf(some, { ...defaultView(), show: { ...defaultView().show, ...show } }, LISTS).reduce((n, s) => n + s.items.length, 0);
  assert.deepEqual([count({ project: "shop" }), count({ workflow: "new-issues" }), count({ tag: "github" }), count({ type: "flag" }), count({ state: "not-committed-yet" }), count({ state: "draft" }), count({ project: "eve", type: "label" })], [1, 4, 3, 1, 1, 0, 3]);
  assert.deepEqual(narrowChoices(some).state, ["accepted", "not-committed-yet"]);
});

test("the answer's shape, read from each rule's options", () => {
  assert.deepEqual(FOUR.map((i) => [i.rule.id, answerShape(i.rule)]), [["type", "Pick one of 3"], ["has-proof", "Yes or no"], ["area", "Pick one of 11"], ["priority", "Pick one of 3"]]);
  const of = (wayOut: string | null, ...ids: string[]) => answerShape({ wayOut, options: ids.map((id) => ({ id, sentence: id })) });
  assert.equal(of("cannot-tell", "stale", "not-stale", "cannot-tell"), "Yes or no");
  // Two options are not a yes and a no unless one of them says no.
  assert.equal(of(null, "large", "small"), "Pick one of 2");
  assert.equal(of(null, "", ""), "No options yet");
});

test("Copy to project: the same words, its own id, a draft, with none of the lines' rule's acceptance", () => {
  const got = copyToProject(FOUR[3] as RulesetItem, "shop", ["type", "has-proof", "area", "priority"]);
  assert.ok("rule" in got);
  assert.equal(got.rule.id, "shop-priority");
  assert.deepEqual(got.rule.options, priority.options);
  assert.equal(got.rule.question, priority.question);
  assert.deepEqual([got.rule.acceptedBy, got.rule.acceptedAt], [null, null]);
  assert.equal(got.labels.project, "shop");
  assert.ok("value" in parseRuleDraft(got.rule));
  // From a second project to a third, the first's name does not pile up.
  const again = copyToProject({ ...(FOUR[3] as RulesetItem), rule: got.rule, labels: got.labels }, "store", []);
  assert.ok("rule" in again && again.rule.id === "store-priority");
});

test("Copy to project says why when it cannot", () => {
  const p = FOUR[3] as RulesetItem;
  assert.deepEqual(copyToProject(p, "", []), { problem: "Pick the project it goes to." });
  assert.deepEqual(copyToProject(p, "eve", []), { problem: "priority is already in Eve." });
  assert.deepEqual(copyToProject(p, "shop", ["shop-priority"]), { problem: "Shop already has shop-priority." });
});

test("a kept view comes back, and one that is not a view is the default", () => {
  const v = { by: "state", then: "project", show: { ...defaultView().show, tag: "github" } } as const;
  assert.deepEqual(parseView(JSON.parse(JSON.stringify(v))), v);
  for (const bad of [null, 3, "x", { by: "toString" }, { by: 1, then: 2, show: 3 }]) assert.ok(isDefault(parseView(bad)), JSON.stringify(bad));
  assert.equal(parseView({ by: "type", then: "type" }).then, "none");
});

test("labels are kept as lowercase words joined by dashes, and read as words", () => {
  assert.equal(slugOf("  New Issues! "), "new-issues");
  assert.deepEqual(tagsOf("GitHub, triage,, triage "), ["github", "triage"]);
  assert.equal(slugWords("new-issues"), "New issues");
});

test("a new rule with nothing in it is blank, and one word is not", () => {
  const blank = { rule: { ...parseRule(typeRule), id: "", question: "", options: [{ id: "", sentence: "" }] }, labels: noLabels() };
  assert.ok(isBlank(blank));
  assert.ok(!isBlank({ ...blank, labels: { ...noLabels(), tags: ["a"] } }));
  assert.ok(!isBlank({ ...blank, rule: { ...blank.rule, question: "P" } }));
});
