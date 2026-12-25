// The three types of rule, Sort, Flag and Rate, through what keeps, reads and sorts them. Nate's order of Dec 18, Phase H. Each of
// the first tests is a break that nothing showed: written first, seen to fail, then mended.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { giveYes } from "@eve-lines/rules";
import { parseRule, type Rule, wordsFingerprint } from "@eve-lines/shapes";

import { ruleFromAgent } from "../agent/eve-draft.ts";
import { emptyRule, parseRuleDraft } from "../drafts/rule-draft.ts";
import { weakSpots } from "../drafts/weak-spots.ts";
import { formOf, keptDrafts, labelsOf } from "./drafts.ts";
import { madeUpFolder } from "./made-up-folder.ts";
import { writeConverted } from "./folder.ts";
import { asLabels } from "./place.ts";
import { readRuleset, rulesOf } from "./read.ts";
import { copyToProject, defaultView, parseView, type RulesetItem, sectionsOf } from "./ruleset.ts";
import { readAsWords } from "./race.ts";
import { asType, lineInWords, oneSided } from "./types.ts";

const example = (name: string): Rule => {
  const { madeUp: _, ...rule } = parseRule(JSON.parse(readFileSync(new URL(`../../../../packages/shapes/examples/rule.${name}.made-up.json`, import.meta.url), "utf8")));
  return { ...rule, acceptedBy: null, acceptedAt: null };
};
const FLAG = example("flag");
const RATE = example("rate");
const { form: _form, ...asSort } = FLAG;
const SORT: Rule = { ...asSort, options: [{ id: "large", sentence: "Many files." }, { id: "small", sentence: "A few lines." }, { id: "unsure", sentence: "A person decides." }], wayOut: "unsure", askOnly: ["unsure"] };
const LABELS = { project: "shop", workflow: "orders", type: "label", runs: "asked" as const, tags: ["big"] };

test("a draft kept on the device comes back whole: every field of a Sort, a Flag and a Rate, and where it runs", () => {
  const kept: Record<string, string> = {};
  const store = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) };
  for (const rule of [SORT, FLAG, RATE]) {
    assert.deepEqual(formOf(JSON.parse(JSON.stringify(rule)), "a test"), rule, rule.form ?? "sort");
    keptDrafts(store, "d", "a test").save({ key: "k", rule, labels: LABELS, savedAt: "now" });
    const [back] = keptDrafts(store, "d", "a test").list();
    assert.deepEqual([back?.rule, back?.labels], [rule, LABELS]);
  }
  assert.deepEqual(labelsOf(LABELS), LABELS);
});

test("a draft sent to the owner, and a rule converted into a folder, keep their type and where they run", async () => {
  assert.equal((asLabels(LABELS) as { runs?: string }).runs, "asked");
  const { dir, files } = madeUpFolder({ "sheets/data/answers.json": JSON.stringify({ kind: "lines-answers", answers: [] }), "rules/lists.json": JSON.stringify({ types: ["label"] }) });
  await writeConverted(dir, { rule: FLAG, labels: LABELS }, "2026-12-18T10:00:00-06:00");
  assert.equal(JSON.parse(files[`rules/${FLAG.id}/rule.json`]!).form, "flag");
  assert.equal(JSON.parse(files[`rules/${FLAG.id}/labels.json`]!).runs, "asked");
});

test("eve's draft keeps its type, and a Sort's never says it", () => {
  const draft = (form: string, options: object[], wayOut: string | null = null) => ruleFromAgent({ draft: { id: "x", form, question: "Is it?", options, wayOut } });
  const two = [{ id: "yes", sentence: "It is." }, { id: "no", sentence: "It is not." }];
  assert.equal(parseRule(draft("flag", two)).form, "flag");
  assert.equal(parseRule(draft("rate", [...two, { id: "most", sentence: "All of it." }])).form, "rate");
  assert.equal(Object.hasOwn(draft("sort", two)!, "form"), false);
});

const line = (words: string, answer: "yes" | "no", call: number, file: number | null) => ({
  rule: FLAG.id, answer, model: "made-up/model-1", call, file, zeroDataRetention: true,
  evidence: { model: "made-up/model-1", questionFingerprint: words, cases: 200, rightRate: 0.95, aboveCall: { cases: 180, right: 175 }, aboveFile: file === null ? null : { cases: 150, right: 148 }, askedWith: [], askedAs: "boolean" as const, report: "a test", measuredAt: "2026-12-18T09:00:00.000Z" },
});
async function signed(sides: readonly ("yes" | "no")[], type = "label") {
  const rule = { ...FLAG, acceptedBy: "ana", acceptedAt: "2026-12-18T08:00:00.000Z" };
  const words = await wordsFingerprint(rule);
  const files: Record<string, string> = {
    "config/owner.json": JSON.stringify({ github: "ana" }),
    [`rules/${rule.id}/rule.json`]: JSON.stringify(rule),
    [`rules/${rule.id}/labels.json`]: JSON.stringify({ kind: "lines-rule-labels", version: 1, project: "shop", workflow: "orders", type, runs: "asked", tags: [] }),
    "rules/lists.json": JSON.stringify({ kind: "lines-lists", version: 1, about: "", projects: ["shop"], workflows: ["orders"], types: ["label", "route", "flag"] }),
    "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [{ kind: "accept", rule: rule.id, by: "ana", at: rule.acceptedAt, words }] }),
  };
  const lines = [line(words, "yes", 0.7, 0.9), line(words, "no", 0.8, 0.95)].filter((l) => sides.includes(l.answer));
  const got = await giveYes(files, { kind: "sign", rule: rule.id, lines }, { by: "ana", at: "2026-12-18T10:00:00.000Z", typed: rule.id });
  assert.ok(got.ok, got.ok ? "" : got.why);
  return { ...files, ...(got.files as Record<string, string>) };
}

test("every signed line of a Flag is read, one for each side, and only its yes side may file by itself", async () => {
  const both = rulesOf(await readRuleset(await signed(["yes", "no"]), null, "ana"), "ana")[0];
  assert.deepEqual(both?.signedLines?.map((l) => [l.answer, l.call, l.file]), [["yes", 0.7, 0.9], ["no", 0.8, 0.95]]);
  assert.deepEqual([both?.state, both?.fileLine], ["signed", true]);
  const no = rulesOf(await readRuleset(await signed(["no"]), null, "ana"), "ana")[0];
  assert.deepEqual(no?.signedLines?.map((l) => l.answer), ["no"]);
  assert.deepEqual([no?.state, no?.fileLine], ["signed", false], "a sure no does nothing, so there is nothing to reopen");
});

const item = (type: string): RulesetItem => ({ key: "k", rule: SORT, labels: { ...LABELS, type }, state: "accepted", uncommitted: false, off: false, converted: true, noDelete: false, waiting: false, madeUp: false, needs: null });
test("a filter kept in a browser as flag reads as mark, and a list or a rule that still says flag shows as mark", async () => {
  const view = parseView({ by: "project", then: "type", show: { type: "flag" } });
  assert.equal(view.show.type, "mark");
  const lists = { project: [], workflow: [], type: ["label", "route", "mark"] };
  assert.deepEqual(sectionsOf([item("mark")], view, lists).flatMap((s) => s.items.length), [1]);
  const read = await readRuleset(await signed(["yes"], "flag"), null, "ana");
  assert.deepEqual([read.lists.type, read.labels[FLAG.id]?.type, read.labels[FLAG.id]?.runs], [["label", "route", "mark"], "mark", "asked"]);
  assert.deepEqual(defaultView().then, "type");
});

test("converting a rule that marks adds no second word for it to a list that still says flag", async () => {
  const { dir, files } = madeUpFolder({ "sheets/data/answers.json": JSON.stringify({ kind: "lines-answers", answers: [] }), "rules/lists.json": JSON.stringify({ projects: ["shop"], workflows: ["orders"], types: ["label", "route", "flag"] }) });
  await writeConverted(dir, { rule: SORT, labels: { ...LABELS, type: "mark" } }, "2026-12-18T10:00:00-06:00");
  assert.deepEqual(JSON.parse(files["rules/lists.json"]!).types, ["label", "route", "flag"]);
});

test("a copy to another project keeps its type and where it runs", () => {
  const got = copyToProject({ ...item("label"), rule: RATE }, "shed", []);
  assert.ok("rule" in got);
  assert.deepEqual([got.rule.form, got.labels.runs], ["rate", "asked"]);
});

test("a draft as another type and back loses nothing, and only what its type has is kept", () => {
  const flag = asType(SORT, "flag");
  assert.deepEqual([flag.form, flag.options, flag.wayOut, flag.askOnly, flag.question], ["flag", [{ id: "yes", sentence: "" }, { id: "no", sentence: "" }], null, [], SORT.question]);
  const back = asType(flag, "sort", SORT.options);
  assert.deepEqual([Object.hasOwn(back, "form"), back.options], [false, SORT.options]);
  const rate = asType(SORT, "rate");
  assert.deepEqual([rate.form, rate.options, rate.wayOut, rate.askOnly], ["rate", SORT.options, null, ["unsure"]]);
  assert.equal(asType(emptyRule("x"), "rate").options.length, 3);
  for (const form of ["sort", "flag", "rate"] as const) assert.deepEqual(asType(emptyRule("x"), form), emptyRule("x", form), form);
});

test("what a draft still lacks is said in its type's own words", () => {
  const problem = (rule: object) => {
    const got = parseRuleDraft(rule);
    return "problem" in got ? got.problem : null;
  };
  const filled = (form: "flag" | "rate") => ({ ...emptyRule("x", form), id: "a", question: "Is it?" });
  assert.equal(problem(filled("flag")), "what yes means is empty");
  assert.equal(problem({ ...filled("flag"), question: "" }), "the statement is empty");
  assert.equal(problem(filled("rate")), "level 1's name must be lowercase words joined by dashes");
  assert.equal(problem({ ...RATE, options: RATE.options.slice(1) }), "a Rate has 3 to 7 levels, and this one has 2");
  assert.equal(problem({ ...FLAG, options: [...FLAG.options].reverse() }), "a Flag's options are exactly yes and no, in that order");
  assert.equal(problem(FLAG), null);
  assert.deepEqual(parseRuleDraft({ ...SORT, form: "sort" }), { value: SORT }, "a Sort never keeps its type");
});

test("weak spots by type: only a Sort is told to start with Pick, and a yes that means what no means is caught", () => {
  assert.deepEqual(weakSpots(FLAG), []);
  assert.deepEqual(weakSpots(RATE), []);
  assert.match(weakSpots({ ...FLAG, options: FLAG.options.map((o) => ({ ...o, sentence: "Same." })) })[0]!, /^Yes and no mean the same thing/);
  assert.match(weakSpots({ ...RATE, options: RATE.options.map((o) => ({ ...o, sentence: "Same." })) })[0]!, /^Two levels, 3 and 2,/);
});

test("how another rule's answers were read is said in one sentence, and not at all where they were read as they are", () => {
  assert.equal(readAsWords("type", { bug: "yes", enhancement: "no", "registry-request": "no" }, "flag"), `type's answers are read as yes or no here: bug is yes, the rest are no.`);
  assert.equal(readAsWords("type", { bug: "yes", crash: "yes", idea: "no" }, "flag"), `type's answers are read as yes or no here: bug and crash are yes, idea is no.`);
  assert.equal(readAsWords("type", { bug: "high", idea: "low" }, "rate"), `type's answers are read as this rule's here: bug is high, idea is low.`);
  for (const none of [undefined, {}]) assert.equal(readAsWords("priority", none, "rate"), null);
});

test("a Flag's lines in words, each side by itself: a sure no adds nothing", () => {
  assert.equal(lineInWords({ answer: "yes", call: 0.7, file: 0.9 }, { mine: true }), "On yes: below 0.7, it asks you. From 0.7 up, it suggests yes. From 0.9 up, it files the yes by itself, and you can undo it.");
  assert.equal(lineInWords({ answer: "no", call: 0.8, file: 0.95 }, { mine: true }), "On no: below 0.8, it asks you. From 0.8 up, it suggests no. From 0.95 up, it takes the no by itself: nothing is added, and no card opens.");
  assert.match(lineInWords({ answer: "no", call: 0.8, file: null }, { mine: true }), /It always asks you about a no\.$/);
  assert.equal(oneSided([{ answer: "yes", call: 0.7, file: 0.9 }], { mine: true }), "Only its yes side is signed, so it asks you about every no.");
  // Two lines at one score leave no likely between them, so nothing is said twice.
  assert.equal(lineInWords({ answer: "yes", call: 0.5, file: 0.5 }, { mine: true, asked: true }), "On yes: from 0.5 up, it answers yes, as sure.");
  assert.equal(lineInWords({ call: 0.5, file: 0.5 }, { mine: true }), "Below 0.5, it asks you. From 0.5 up, it files by itself, and you can undo it.");
  assert.equal(lineInWords({ answer: "no", call: 0.5, file: 0.5 }, { mine: true }), "On no: from 0.5 up, it takes the no by itself: nothing is added, and no card opens.");
  // Under one half the other side answered, so a side whose line is there has no below to say. A Sort's and a Rate's do.
  assert.equal(lineInWords({ answer: "no", call: 0.5, file: 0.6 }, { mine: true, asked: true }), "On no: from 0.5 up, it answers no, as likely. From 0.6 up, it answers no, as sure.");
  assert.equal(lineInWords({ answer: "yes", call: 0.51, file: null }, { mine: true }), "On yes: below 0.51, it asks you. From 0.51 up, it suggests yes. It never files a yes by itself.");
  assert.match(lineInWords({ call: 0.5, file: null }, { mine: true }), /^Below 0\.5, it asks you\. From 0\.5 up/);
  // Asked by an agent, it files nothing, suggests nothing, and asks no one: it answers, or says a person decides.
  for (const answer of [undefined, "yes", "no"] as const) {
    for (const file of [0.9, null]) assert.doesNotMatch(lineInWords({ answer, call: 0.7, file }, { mine: true, asked: true }), /files|suggests|asks you|undo|card/);
  }
  assert.equal(lineInWords({ answer: "no", call: 0.8, file: 0.95 }, { mine: true, asked: true }), "On no: below 0.8, it says a person decides. From 0.8 up, it answers no, as likely. From 0.95 up, it answers no, as sure.");
  assert.equal(lineInWords({ call: 0.8, file: null }, { mine: true, asked: true }), "Below 0.8, it says a person decides. From 0.8 up, it answers, as likely. It is never sure.");
  assert.equal(oneSided([{ answer: "yes", call: 0.7, file: 0.9 }], { mine: true, asked: true }), "Only its yes side is signed, so when it would say no, it says a person decides.");
  assert.deepEqual([oneSided([{ call: 0.7, file: 0.9 }], { mine: true }), oneSided(undefined, { mine: true }), oneSided([{ answer: "yes", call: 0.7, file: 0.9 }, { answer: "no", call: 0.7, file: 0.9 }], { mine: true })], [null, null, null]);
});
