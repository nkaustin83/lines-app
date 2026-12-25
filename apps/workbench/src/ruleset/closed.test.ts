// Why a signed line is not in use, held to the lane's own loadLines: whatever it closes as Lines starts, the page says, for the same
// reason. And what an application can work out, held to the lane's own band(), not to the words here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { askedOf, parseLines, parseRule, type Rule, wordsFingerprint } from "@eve-lines/shapes";

import { aboutLines } from "./about-lines.ts";
import { closedOf, closedWords, closes } from "./closed.ts";
import { mayOf } from "./may.ts";
import { noLabels, type RulesetItem } from "./ruleset.ts";
import { canWorkOut, type SidedLine } from "./types.ts";

// The lane's own files, by their address: its types are checked in its package, under its own settings.
/** The lane has its own word for a line that names another rule. */
const named = (reason: string) => (reason.startsWith("unknown-") ? "another-rule" : reason);
type Lane = {
  band(reading: object, asked: never, line: unknown): { band: string; floor: boolean };
  loadLines(doc: unknown, rules: readonly never[], asking: { signedBy: string }): { closed: readonly { reason: string; answer?: "yes" | "no" }[] };
  linesOf(loaded: unknown, id: string): unknown;
};
const lane = async (name: string) => (await import(new URL(`../../../../packages/lane/src/${name}.ts`, import.meta.url).href)) as Lane;
const { band } = await lane("band");
const { linesOf, loadLines } = await lane("lines");

const MODEL = "made-up/model-1";
/** Who reads: the owner, an admin on a Lines that can race, and a member. */
const OWNER = mayOf({ standing: "owner", can: { where: true } });
const ADMIN = mayOf({ standing: "admin", can: { where: true } });
const MEMBER = mayOf({ standing: "member", can: { where: true } });
const example = (name: string): Rule => parseRule({ ...JSON.parse(readFileSync(new URL(`../../../../packages/shapes/examples/${name}.made-up.json`, import.meta.url), "utf8")), madeUp: undefined });
const RULES = { sort: { ...example("rule"), id: "size" }, flag: { ...example("rule.flag"), id: "is-large" }, rate: { ...example("rule.rate"), id: "how-hard" } };
type Form = keyof typeof RULES;
const words = Object.fromEntries(await Promise.all(Object.entries(RULES).map(async ([k, r]) => [k, await wordsFingerprint(r)]))) as Record<Form, string>;
const askedAs = (r: Rule) => ({ id: r.id, ...askedOf(r), undo: r.undo, outsideEffect: r.outsideEffect, floor: r.floor, askOnly: r.askOnly }) as never;

type Over = { answer?: "yes" | "no"; rule?: string; model?: string; signedBy?: string; call?: number; file?: number | null; evidence?: object; zeroDataRetention?: boolean; exemptionSignedBy?: string };
const line = (form: Form, { evidence = {}, ...over }: Over = {}) => {
  const file = over.file === undefined ? 0.9 : over.file;
  return {
    rule: RULES[form].id, ...(form === "flag" && !("answer" in over) ? { answer: "yes" } : {}), model: MODEL, call: 0.7, zeroDataRetention: true, signedBy: "ana", signedAt: "2026-12-20T01:00:00.000Z", ...over, file,
    evidence: { model: MODEL, questionFingerprint: words[form], cases: 300, rightRate: 0.9, aboveCall: { cases: 200, right: 190 }, aboveFile: file === null ? null : { cases: 150, right: 148 }, askedWith: [], report: "made up", measuredAt: "2026-12-20T00:00:00.000Z", ...evidence },
  };
};
const file = (...lines: object[]) => ({ version: 1, lines });
const ana = (s: string) => s === "ana";
const pageSays = (form: Form, text: string) => closedOf({ rule: RULES[form], text, words: words[form], theOwner: ana });
const laneSays = (form: Form, doc: unknown) => loadLines(doc, [askedAs(RULES[form])], { signedBy: "ana" });

const CASES: [string, Form, unknown][] = [
  ["a good Sort", "sort", file(line("sort"))],
  ["a good Flag, both sides", "flag", file(line("flag"), line("flag", { answer: "no" }))],
  ["a good Rate", "rate", file(line("rate"))],
  ["not its shape", "sort", { version: 1, lines: [{ rule: "size" }] }],
  ["made up", "sort", { ...file(line("sort")), madeUp: true }],
  ["another rule's", "sort", file(line("sort", { rule: "other" }))],
  ["another rule's, beside its own", "sort", file(line("sort"), line("sort", { rule: "other" }))],
  ["someone else's", "sort", file(line("sort", { signedBy: "bo" }))],
  ["two for one rule", "sort", file(line("sort"), line("sort", { call: 0.8 }))],
  ["two for one side", "flag", file(line("flag"), line("flag", { call: 0.8 }), line("flag", { answer: "no" }))],
  ["measured on another model", "sort", file(line("sort", { evidence: { model: "made-up/model-2" } }))],
  ["the words changed", "flag", file(line("flag", { evidence: { questionFingerprint: `sha256:${"0".repeat(64)}` } }))],
  ["asked beside another rule", "sort", file(line("sort", { evidence: { askedWith: ["other"] } }))],
  ["a Flag's line as a level", "rate", file(line("rate", { evidence: { askedAs: "choice" } }))],
  ["a Sort asked as a scale", "sort", file(line("sort", { evidence: { askedAs: "score" } }))],
  ["a side on a Sort", "sort", file(line("sort", { answer: "yes" }))],
  ["no side on a Flag", "flag", file({ ...line("flag"), answer: undefined })],
  ["too few cases", "sort", file(line("sort", { file: null, evidence: { aboveCall: { cases: 29, right: 29 } } }))],
  ["too few for the file line", "sort", file(line("sort", { evidence: { aboveFile: { cases: 99, right: 99 } } }))],
  ["too few for one side's file line", "flag", file(line("flag"), line("flag", { answer: "no", evidence: { aboveFile: { cases: 99, right: 99 } } }))],
  ["two sides on two models", "flag", file(line("flag"), line("flag", { answer: "no", model: "made-up/model-2", evidence: { model: "made-up/model-2" } }))],
  ["two sides asked in two ways", "flag", file(line("flag", { evidence: { askedAs: "boolean" } }), line("flag", { answer: "no" }))],
  ["two sides, one kept by the model", "flag", file(line("flag"), line("flag", { answer: "no", zeroDataRetention: false, exemptionSignedBy: "ana" }))],
];

test("the page closes a line where the lane does, for the lane's own reason, and no other", () => {
  const met = new Set<string>();
  for (const [name, form, doc] of CASES) {
    const text = JSON.stringify(doc);
    const said = laneSays(form, JSON.parse(text));
    const page = pageSays(form, text);
    assert.deepEqual(page.map((c) => [c.why, c.answer]), said.closed.map((c) => [named(c.reason), c.answer]), name);
    // With every line closed, the lane has none to open.
    const own = page.filter((c) => c.why !== "another-rule");
    if (name.startsWith("a good")) assert.deepEqual(page, [], name);
    if (linesOf(said, RULES[form].id) === null) assert.ok(own.some(closes) || page.some((c) => c.why === "another-rule"), name);
    for (const c of page) met.add(c.why);
    for (const words of closedWords(page, OWNER)) assert.match(words, /^(Its|The) (signed|file) line .*is not in use: .+\.$/, name);
  }
  // Every reason the lane has, read from its own file, is tried here: a new one there fails this.
  const source = readFileSync(new URL("../../../../packages/lane/src/lines.ts", import.meta.url), "utf8");
  const reasons = [...source.slice(source.indexOf("export type ClosedReason"), source.indexOf("export interface LoadedLines")).matchAll(/\| "([a-z-]+)"/g)].map((m) => m[1]!);
  assert.ok(reasons.length >= 12, "the lane's reasons were read");
  assert.deepEqual([...met].toSorted(), reasons.map(named).toSorted());
});

test("a line no yes of the owner's on record signs is not in use, and says so", () => {
  const text = JSON.stringify(file(line("sort")));
  const given = { rule: RULES.sort, text, words: words.sort, theOwner: ana };
  assert.deepEqual(closedOf({ ...given, onRecord: () => false }), [{ why: "no-yes" }]);
  assert.deepEqual(closedOf({ ...given, onRecord: () => true }), []);
  assert.deepEqual(closedOf({ ...given, text: undefined }), []);
});

test("the words name the side, once for both, and say what is left of a line whose file line is shut", () => {
  assert.deepEqual(closedWords([], OWNER), []);
  assert.deepEqual(closedWords([{ why: "question-changed" }], OWNER), ["Its signed line is not in use: the rule's words changed after it was measured. The signature is kept on record. To put a line to work again, race the rule and sign the lines the race finds."]);
  assert.deepEqual(closedWords([{ why: "too-few-cases", answer: "no" }], OWNER), ["The signed line on its no side is not in use: fewer than 30 cases stand above it. The signature is kept on record. To put a line to work again, race the rule and sign the lines the race finds."]);
  // A signature is said to be kept only where the owner gave one that stands on record.
  for (const why of ["schema", "made-up", "another-rule", "not-the-owners", "duplicate", "no-yes", "too-few-cases-for-file-line"] as const) assert.doesNotMatch(closedWords([{ why }], OWNER)[0]!, /signature/, why);
  assert.equal(closedWords([{ why: "sides-differ", answer: "yes" }, { why: "sides-differ", answer: "no" }], OWNER).length, 1);
  assert.deepEqual(closedWords([{ why: "too-few-cases-for-file-line" }], OWNER), ["Its file line is not in use: fewer than 100 cases stand above it. Its call line is."]);
  assert.deepEqual(closedWords([{ why: "too-few-cases-for-file-line", answer: "yes" }], OWNER), ["The file line on its yes side is not in use: fewer than 100 cases stand above it. Its call line is."]);
});

// What an application can work out, counted: every score from one half up, for each side, through the lane's own band().
const leftBy = (yes: number | null, no: number | null) => {
  const asked = askedAs(RULES.flag);
  const lines = parseLines(file(...[["yes", yes], ["no", no]].flatMap(([answer, call]) => (call === null ? [] : [line("flag", { answer: answer as "yes", call: call as number, file: null })])))).lines;
  const open = linesOf(loadLines({ version: 1, lines }, [asked], { signedBy: "ana" }), "is-large");
  const left = { yes: 0, no: 0 };
  for (const pick of ["yes", "no"] as const)
    for (let i = 500; i <= 1000; i++) {
      const got = band({ pick, probability: i / 1000, modelId: MODEL }, asked, open);
      if (got.band === "unsure" && !got.floor) left[pick]++;
    }
  return left;
};
const sided = (yes: number | null, no: number | null): SidedLine[] => [...(yes === null ? [] : [{ answer: "yes" as const, call: yes, file: null }]), ...(no === null ? [] : [{ answer: "no" as const, call: no, file: null }])];

test("what an application can work out is what the lane's own answers give away, for every pair of lines", () => {
  const at = [null, 0.3, 0.5, 0.51, 0.6, 0.75, 0.9];
  const seen = new Set<string>();
  for (const yes of at)
    for (const no of at) {
      if (yes === null && no === null) continue;
      const left = leftBy(yes, no);
      const said = canWorkOut(sided(yes, no));
      const name = `yes ${yes}, no ${no}: ${JSON.stringify(left)}`;
      const how = said === null ? "nothing" : (/can (often|sometimes)? ?tell that the rule leaned (yes|no)\.$/.exec(said)?.[1] ?? "every time");
      seen.add(how);
      if (left.yes === left.no) assert.equal(said, null, name);
      else {
        const leans = left.yes > left.no ? "yes" : "no";
        assert.ok(said?.endsWith(`leaned ${leans}.`), `${name}: ${said}`);
        assert.equal(how === "every time", Math.min(left.yes, left.no) === 0, name);
        if (how !== "every time") assert.equal(how, yes === null || no === null ? "often" : "sometimes", name);
      }
    }
  assert.deepEqual([...seen].toSorted(), ["every time", "nothing", "often", "sometimes"]);
});

test("planning's three sentences, and the orchestrator's fourth, word for word", () => {
  assert.equal(canWorkOut(sided(0.7, null)), "An application that is left to a person can often tell that the rule leaned no.");
  assert.equal(canWorkOut(sided(null, 0.7)), "An application that is left to a person can often tell that the rule leaned yes.");
  assert.equal(canWorkOut(sided(0.5, null)), "An application that is left to a person can tell that the rule leaned no.");
  assert.equal(canWorkOut(sided(0.5, 0.8)), "An application that is left to a person can tell that the rule leaned no.");
  assert.equal(canWorkOut(sided(0.6, 0.9)), "An application that is left to a person can sometimes tell that the rule leaned no.");
  for (const none of [undefined, [], [{ call: 0.7, file: 0.9 }], sided(0.5, 0.5), sided(0.7, 0.7)]) assert.equal(canWorkOut(none), null);
});

const BRIEF = { project: "shop", workflow: "orders" } as never;
const item = (over: Partial<RulesetItem> = {}): RulesetItem => ({ key: "rule:is-large", rule: RULES.flag, labels: { ...noLabels(), project: "shop", workflow: "orders", runs: "asked" }, state: "accepted", uncommitted: false, off: false, converted: true, noDelete: false, waiting: false, madeUp: false, needs: null, ...over }) as RulesetItem;
test("a rule that is on says it has no line in use and what opens one; a draft, one that is off, and one nothing here runs say nothing", () => {
  const says = (over: Partial<RulesetItem>, at = {}) => aboutLines(item(over), OWNER, { brief: BRIEF, ...at }).map((l) => l.says);
  assert.deepEqual(says({}), ["is-large has no signed line, so an application cannot ask it. To give it one, race it and sign the lines the race finds."]);
  const inBrief = { ...noLabels(), project: "shop", workflow: "orders" };
  assert.match(says({ labels: inBrief, rule: { ...RULES.flag, floor: "ask" } })[0]!, /^is-large has no signed line, so the Brief asks about every case, and an application cannot ask it\. To give it one/);
  assert.match(says({ labels: inBrief, rule: { ...RULES.flag, floor: "skip" } })[0]!, /^is-large has no signed line, so the Brief adds nothing to an issue, and an application cannot ask it\./);
  // How to open one is said once, beside why the old one is shut, or here where nobody's signature is kept.
  const shut = says({ closedLines: [{ why: "question-changed", answer: "yes" }] });
  assert.equal(shut[1], "is-large has no signed line in use, so an application cannot ask it.");
  assert.match(shut[0]!, /The signature is kept on record\. To put a line to work again/);
  assert.match(says({ closedLines: [{ why: "not-the-owners" }] })[1]!, /has no signed line in use, .* To give it one, race it and sign the lines the race finds\.$/);
  for (const quiet of [{ off: true }, { state: "draft" as const }, { state: "gone" as const }, { uncommitted: true }]) assert.deepEqual(says({ ...quiet, signedLines: sided(0.7, null) as never }), []);
  assert.deepEqual(says({}, { elsewhere: true }), []);
  assert.deepEqual(says({ state: "signed", signedLines: sided(0.5, 0.5) as never }), []);
  assert.equal(says({ state: "signed", signedLines: sided(0.7, null) as never }).length, 1);
});
