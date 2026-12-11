// A draft's weak spots: each one found when planted, none on a draft in type's form, and none ever stops it being converted.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { parseRuleDraft } from "./rule-draft.ts";
import { weakSpots } from "./weak-spots.ts";

// Nate's stale-issues draft, Dec 9, from the dock, as his download has it.
const stale = {
  kind: "lines-rule",
  version: 1,
  id: "stale-issues",
  question: "What best describes this issue's current status?",
  options: [
    { id: "still-active", sentence: "The issue still needs attention." },
    { id: "no-longer-relevant", sentence: "The issue no longer needs attention." },
    { id: "unclear", sentence: "There is not enough information to tell whether the issue still needs attention." },
  ],
  wayOut: "unclear",
  floor: "ask",
  undo: true,
  outsideEffect: false,
  askOnly: [] as string[],
  draftedBy: "eve, a model, in the workbench",
  acceptedBy: null,
  acceptedAt: null,
};

// type's rule.json, the one accepted rule, read as it is.
const type = JSON.parse(readFileSync(new URL("../../../../rules/type/rule.json", import.meta.url), "utf8"));

test("a draft in type's form has no weak spot", () => {
  assert.deepEqual(weakSpots(type), []);
  assert.deepEqual(weakSpots({ ...stale, question: "Pick whether this GitHub issue is stale.", askOnly: ["unclear"] }), []);
});

test("Nate's stale-issues draft shows two: the question, and the way out", () => {
  const spots = weakSpots(stale);
  assert.equal(spots.length, 2);
  assert.match(spots[0]!, /does not start "Pick"/);
  assert.match(spots[1]!, /The way out, unclear, is not held for a person/);
});

test("planted, each weak spot is found alone", () => {
  const fixed = { ...stale, question: "Pick whether this GitHub issue is stale.", askOnly: ["unclear"] };
  const planted: [string, typeof stale, RegExp][] = [
    ["a question that does not start Pick", { ...fixed, question: "Is this GitHub issue stale?" }, /does not start "Pick"/],
    ["a question that starts with a word like Picking", { ...fixed, question: "Picking one: is this stale?" }, /does not start "Pick"/],
    ["a way out not held for a person", { ...fixed, askOnly: [] }, /The way out, unclear, is not held/],
    ["a way out held for another option only", { ...fixed, askOnly: ["still-active"] }, /The way out, unclear, is not held/],
    [
      "two options with the same sentence",
      { ...fixed, options: [fixed.options[0]!, { id: "needs-attention", sentence: " The issue still needs attention. " }, fixed.options[2]!] },
      /Two options, still-active and needs-attention, have the same sentence/,
    ],
  ];
  for (const [what, rule, words] of planted) {
    const spots = weakSpots(rule);
    assert.equal(spots.length, 1, `${what}: ${JSON.stringify(spots)}`);
    assert.match(spots[0]!, words, what);
  }
});

test("a blank question is not yet written, so A new rule opens with no weak spot", () => {
  assert.deepEqual(weakSpots({ question: "", options: [{ id: "", sentence: "" }, { id: "", sentence: "" }], wayOut: null, askOnly: [] }), []);
});

test("no way out is no weak spot, and an id that does not match its sentence is left for Nate's look", () => {
  assert.deepEqual(weakSpots({ ...stale, question: "Pick one.", wayOut: null }), []);
  assert.deepEqual(weakSpots({ ...stale, question: "Pick one.", askOnly: ["unclear"], options: [{ id: "still-active", sentence: "Closed long ago." }, stale.options[2]!] }), []);
});

test("weak spots advise: a draft with every one still fits, so Convert stays open", () => {
  const worst = { ...stale, options: [stale.options[0]!, { id: "same", sentence: stale.options[0]!.sentence }, stale.options[2]!] };
  assert.equal(weakSpots(worst).length, 3);
  assert.ok("value" in parseRuleDraft(worst));
});
