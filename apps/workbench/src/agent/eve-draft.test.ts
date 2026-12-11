// wb-eve's draft: what Lines takes from eve's answer parses as rule.json's frozen shape, through the same parser the mount
// uses, and nothing eve sends can mark a rule accepted.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseRuleDraft } from "../drafts/rule-draft.ts";
import { adviceFromAgent, EVE_DRAFTED_BY, ruleFromAgent } from "./eve-draft.ts";

const answer = {
  draft: {
    id: "has-repro",
    question: "Does this issue say how to make the problem happen again?",
    options: [
      { id: "has-steps", sentence: "It gives steps that make the problem happen again." },
      { id: "no-steps", sentence: "It does not say how to make the problem happen again." },
      { id: "not-a-bug", sentence: "It is not about a problem, so steps do not apply." },
    ],
    wayOut: "not-a-bug",
  },
};

const parse = (a: unknown) => {
  const fields = ruleFromAgent(a);
  assert.notEqual(fields, null);
  return parseRuleDraft(fields);
};

test("a draft eve gives parses as rule.json's shape, as a draft by a model", () => {
  const got = parse(answer);
  assert.ok("value" in got, "problem" in got ? got.problem : "");
  assert.equal(got.value.id, "has-repro");
  assert.equal(got.value.draftedBy, EVE_DRAFTED_BY);
  assert.equal(got.value.acceptedBy, null);
  assert.equal(got.value.acceptedAt, null);
  assert.equal(got.value.floor, "ask");
  assert.equal(got.value.undo, true);
  assert.equal(got.value.outsideEffect, false);
  assert.deepEqual(got.value.askOnly, ["not-a-bug"]);
});

test("only the drafted fields are taken: eve cannot accept, mark made up, or reach outside", () => {
  const got = parse({ ...answer, draft: { ...answer.draft, acceptedBy: "nkaustin83", acceptedAt: "2026-12-09T00:00:00Z", outsideEffect: true, undo: false, madeUp: true, floor: "skip", askOnly: ["has-steps"] } });
  assert.ok("value" in got);
  assert.equal(got.value.acceptedBy, null);
  assert.equal(got.value.outsideEffect, false);
  assert.equal(got.value.undo, true);
  assert.equal(got.value.madeUp, undefined);
  assert.equal(got.value.floor, "ask");
  assert.deepEqual(got.value.askOnly, ["not-a-bug"]);
  const option = got.value.options[0] as Record<string, unknown>;
  assert.deepEqual(Object.keys(option), ["id", "sentence"]);
});

test("a draft that does not fit the shape is refused in words", () => {
  const cases: [unknown, RegExp][] = [
    [{ draft: { ...answer.draft, wayOut: "maybe" } }, /the way out, maybe, is not one of the options/],
    [{ draft: { ...answer.draft, options: [answer.draft.options[0]] } }, /it needs at least two options/],
    [{ draft: { ...answer.draft, id: "Has Repro" } }, /lowercase words joined by dashes/],
    [{ draft: { ...answer.draft, options: [answer.draft.options[0], answer.draft.options[0]] } }, /two options share the id has-steps/],
    [{ draft: { ...answer.draft, question: " " } }, /the question must be one line/],
  ];
  for (const [a, words] of cases) {
    const got = parse(a);
    assert.ok("problem" in got, `refused: ${JSON.stringify(a)}`);
    assert.match(got.problem, words);
  }
});

test("no draft, and anything that is not an answer, is nothing to show", () => {
  for (const a of [{ draft: null }, null, undefined, "a sentence a model wrote", { draft: "a rule" }, { draft: [] }]) assert.equal(ruleFromAgent(a), null);
});

test("a drafted way out is held for a person, and no way out holds nothing", () => {
  const held = parse(answer);
  assert.ok("value" in held);
  assert.deepEqual(held.value.askOnly, [held.value.wayOut]);
  const none = parse({ draft: { ...answer.draft, wayOut: null } });
  assert.ok("value" in none);
  assert.deepEqual(none.value.askOnly, []);
});

// The agent's instructions quote type's rule as it is, the one accepted rule, and no word of a rule that is a draft.
test("the instructions take the form from type's rule.json, and copy no words from a draft rule", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const said = read("../../agent/instructions.md");
  const rule = (id: string) => JSON.parse(read(`../../../../rules/${id}/rule.json`)) as { question: string; options: { id: string; sentence: string }[]; acceptedBy: string | null };
  const type = rule("type");
  assert.notEqual(type.acceptedBy, null, "type is accepted");
  assert.ok(said.includes(`> ${type.question}`), "type's question, as it is");
  for (const o of type.options.slice(0, 2)) assert.ok(said.includes(`- \`${o.id}\`: ${o.sentence}`), `type's ${o.id}, as it is`);
  for (const id of ["priority", "area", "has-proof"]) {
    const r = rule(id);
    for (const words of [r.question, ...r.options.map((o) => o.sentence)]) assert.ok(!said.includes(words), `${id}'s words: ${words}`);
  }
});

test("eve's advice: short lines, at most three, and nothing else it sends", () => {
  assert.deepEqual(adviceFromAgent({ draft: null, advice: ["  One\nline. ", "One line.", 3, "", "x".repeat(241), "Two.", "Three.", "Four."] }), ["One line.", "Two.", "Three."]);
  assert.deepEqual(adviceFromAgent({ draft: null, advice: ["It asks \u2014 each time."] }), ["It asks, each time."]);
  for (const none of [null, {}, { advice: "one" }, { advice: null }]) assert.deepEqual(adviceFromAgent(none), []);
});

test("eve's advice is never in the rule", () => {
  const rule = ruleFromAgent({ ...answer, advice: ["A date decides this."] });
  assert.ok(!JSON.stringify(rule).includes("A date decides this."));
  assert.ok("value" in parseRuleDraft(rule));
});

