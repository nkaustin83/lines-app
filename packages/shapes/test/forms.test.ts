// The three types of rule, by Nate's order of Dec 18, Phase H. What is here already reads as it did, and a Flag and a Rate
// are held to their own shape.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  askedOf,
  doesNothing,
  doesOf,
  formOf,
  labelFor,
  labelsFor,
  offTheLists,
  optionList,
  parseLabels,
  parseLines,
  parseLists,
  parseRule,
  parseTicket,
  parseYeses,
  questionCanonical,
  runsInBrief,
  typesOf,
  wordsFingerprint,
  type Rule,
} from "../src/index.ts";

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;
const sort = read<Rule>("../examples/rule.made-up.json");
const flag = read<Rule>("../examples/rule.flag.made-up.json");
const rate = read<Rule>("../examples/rule.rate.made-up.json");

test("a file that does not say its type is a Sort, and one that says sort comes back without it", () => {
  assert.equal(formOf(parseRule(sort)), "sort");
  const said = parseRule({ ...sort, form: "sort" });
  assert.deepEqual(said, parseRule(sort));
  assert.equal(Object.hasOwn(said, "form"), false, "so a Sort is always written the way the mount on npm reads it");
  assert.equal(JSON.stringify(parseRule(sort)), JSON.stringify(sort), "its fields keep their order");
});

test("a Flag and a Rate keep their type, and it sits after the id", () => {
  for (const r of [flag, rate]) assert.equal(JSON.stringify(parseRule(r)), JSON.stringify(r));
});

test("a Flag is exactly yes and no, and neither type has a way out", () => {
  const [yes, no] = flag.options as [Rule["options"][0], Rule["options"][0]];
  for (const options of [[no, yes], [yes], [yes, no, { id: "maybe", sentence: "Made up." }], [yes, { id: "nope", sentence: "Made up." }]]) {
    assert.throws(() => parseRule({ ...flag, options }));
  }
  assert.throws(() => parseRule({ ...flag, wayOut: "no" }), /A Flag has no way out/);
  assert.throws(() => parseRule({ ...rate, wayOut: "3" }), /A Rate has no way out/);
});

test("a Rate has three to seven levels", () => {
  const levels = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `level-${i}`, sentence: "Made up." }));
  for (const n of [2, 8]) assert.throws(() => parseRule({ ...rate, askOnly: [], options: levels(n) }), /A Rate has 3 to 7 levels/);
  for (const n of [3, 7]) assert.equal(parseRule({ ...rate, askOnly: [], options: levels(n) }).options.length, n);
});

test("a Sort's fingerprint is the string it always was, with the type written or not", async () => {
  const was = JSON.stringify({ instructions: sort.question, options: [...sort.options].map((o) => [o.id, o.sentence]).sort(([a], [b]) => ((a as string) < (b as string) ? -1 : 1)) });
  assert.equal(questionCanonical(askedOf(sort)), was);
  assert.equal(questionCanonical(askedOf({ ...sort, form: "sort" })), was);
  assert.equal(await wordsFingerprint({ ...sort, options: [...sort.options].reverse() }), await wordsFingerprint(sort), "and a Sort's order is not part of it");
});

test("a Flag's and a Rate's fingerprints say their type, and a Rate's keeps its order, with levels named by numbers", async () => {
  assert.notEqual(await wordsFingerprint(flag), await wordsFingerprint({ ...flag, form: undefined }), "the same words, asked as a Sort, are other words");
  assert.notEqual(await wordsFingerprint(rate), await wordsFingerprint({ ...rate, options: [...rate.options].reverse() }));
  assert.deepEqual(Object.keys(askedOf(rate).options), ["1", "2", "3"], "a record puts them in number order, which is the trap");
  assert.deepEqual(optionList(askedOf(rate)).map((o) => o.id), ["3", "2", "1"], "and the list does not");
  assert.match(questionCanonical(askedOf(rate)), /^\{"form":"rate",.*\["3",.*\["2",.*\["1",/);
  assert.throws(() => questionCanonical({ form: "rate", instructions: "Made up.", options: { a: "A." } }), /ordered list/);
});

test("the label a pick puts on: a Flag's yes puts on the rule's name, its no nothing, and a Sort's no is an option as any other", () => {
  const of = (form: "flag" | "rate" | undefined, pick: string) => labelFor({ rule: "is-bug", form, pick });
  assert.deepEqual([of("flag", "yes"), of("flag", "no"), of("rate", "p1"), of(undefined, "bug"), of(undefined, "no")], ["is-bug", null, "p1", "bug", "no"]);
  assert.deepEqual([doesNothing({ form: "flag", pick: "no" }), doesNothing({ pick: "no" })], [true, false]);
  assert.deepEqual([labelsFor({ ...flag, id: "is-bug" }), labelsFor(rate)], [["is-bug"], ["3", "2", "1"]]);
});

const evidence = { model: "made-up/m", questionFingerprint: `sha256:${"a".repeat(64)}`, cases: 100, rightRate: 0.9, aboveCall: { cases: 40, right: 38 }, aboveFile: null, askedWith: [], report: "made up", measuredAt: "2026-12-18T00:00:00.000Z" };
const line = { rule: "is-bug", model: "made-up/m", call: 0.6, file: null, zeroDataRetention: true, signedBy: "made-up-person", signedAt: "2026-12-18T00:00:00.000Z", evidence };

test("a Flag's line names its side, and how it was asked fits the type", () => {
  const take = (more: object, asked?: string) => parseLines({ version: 1, lines: [{ ...line, ...more, evidence: { ...evidence, ...(asked ? { askedAs: asked } : {}) } }] });
  for (const [more, asked] of [[{}, undefined], [{}, "choice"], [{}, "score"], [{ answer: "yes" }, "boolean"], [{ answer: "no" }, "choice"]] as const) assert.equal(take(more, asked).lines.length, 1);
  for (const [more, asked] of [[{}, "boolean"], [{ answer: "yes" }, "score"]] as const) assert.throws(() => take(more, asked), /yes or no is asked of a Flag/);
  assert.throws(() => take({ answer: "maybe" }));
  const yes = { kind: "sign", rule: "is-bug", by: "made-up-person", at: "2026-12-18T00:00:00-06:00", line: { model: "made-up/m", call: 0.6, file: null, words: evidence.questionFingerprint, answer: "no" } };
  assert.equal(parseYeses({ kind: "lines-yeses", version: 1, yeses: [yes] }).yeses.length, 1);
});

test("a ticket may say it is a Flag's or a Rate's, and one from before reads", () => {
  const old = read<object>("../examples/ticket.made-up.json");
  assert.equal(parseTicket(old).form, undefined);
  for (const form of ["flag", "rate"]) assert.equal(parseTicket({ ...old, form }).form, form);
  assert.throws(() => parseTicket({ ...old, form: "sort" }));
});

test("flag, what a rule does, means mark: in labels, in lists, and one on the other's", () => {
  const labels = (type: string) => ({ ...parseLabels(read("../examples/labels.made-up.json")), type });
  const lists = (...types: string[]) => parseLists({ kind: "lines-lists", version: 1, about: "Made up.", projects: ["made-up-project"], workflows: ["made-up-workflow"], types });
  assert.deepEqual([doesOf("flag"), doesOf("mark"), doesOf("route")], ["mark", "mark", "route"]);
  for (const on of ["flag", "mark"]) for (const said of ["flag", "mark"]) assert.deepEqual(offTheLists(labels(said), lists("label", on)), []);
  assert.deepEqual(offTheLists(labels("flag"), lists("label")), ["its type, flag, is not on the lists"]);
  assert.deepEqual(typesOf(lists("label", "flag", "mark")), ["label", "mark"]);
});

test("where a rule runs: in the Brief as before, or only when asked", () => {
  const at = { project: "eve", workflow: "new-issues" };
  assert.equal(runsInBrief(at, at), true, "a labels file from before reads as it did");
  assert.equal(runsInBrief({ ...at, runs: "asked" }, at), false);
  assert.equal(runsInBrief({ ...at, workflow: "other" }, at), false);
  assert.equal(runsInBrief(at, null) || runsInBrief(null, at), false);
  const labels = read<object>("../examples/labels.made-up.json");
  assert.equal(parseLabels({ ...labels, runs: "asked" }).runs, "asked");
  assert.throws(() => parseLabels({ ...labels, runs: "brief" }), "there is one way to say it runs in the Brief: to say nothing");
});
