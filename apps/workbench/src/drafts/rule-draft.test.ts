import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyRule, parseRuleDraft } from "./rule-draft.ts";

const filled = {
  ...emptyRule("Made up, by hand"),
  id: "made-up-size",
  question: "Made up: pick how large this change is.",
  options: [
    { id: "small", sentence: "Made up: a few lines." },
    { id: "large", sentence: "Made up: many files." },
  ],
};

test("a rule that fits rule.json's frozen shape parses", () => {
  const got = parseRuleDraft(filled);
  assert.ok("value" in got);
});

test("one that does not fit is its first problem, in plain words, and never throws", () => {
  const problem = (fields: unknown) => {
    const got = parseRuleDraft(fields);
    return "problem" in got ? got.problem : null;
  };
  assert.equal(problem({ ...filled, options: [filled.options[0]] }), "it needs at least two options");
  assert.equal(problem({ ...filled, wayOut: "medium" }), "the way out, medium, is not one of the options");
  assert.equal(problem({ ...filled, extra: 1 }), "it has a field rule.json does not have");
  assert.equal(problem({ ...filled, question: undefined }), "the question is missing");
  assert.equal(problem({ ...filled, id: "Made Up" }), "the rule's name must be lowercase words joined by dashes");
  assert.equal(problem({ ...filled, options: [{ id: "small", sentence: "" }, filled.options[1]] }), "option 1's sentence is empty");
  assert.equal(problem(null), "it is not a rule");
  assert.equal(problem({ ...filled, kind: undefined }), "its kind must be lines-rule");
  assert.doesNotThrow(() => parseRuleDraft(Symbol("not a rule")));
});

test("the empty rule opens by hand with two options and no one who accepted it", () => {
  const e = emptyRule("Nate, by hand");
  assert.equal(e.options.length, 2);
  assert.deepEqual([e.acceptedBy, e.acceptedAt, e.draftedBy], [null, null, "Nate, by hand"]);
});
