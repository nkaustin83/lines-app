import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { parseRule, ruleJsonSchema, type Rule } from "../src/index.ts";

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const example = read("../examples/rule.made-up.json") as Rule;
const draft = read("../examples/rule.draft.made-up.json") as Rule;

test("rule.json's shape is frozen: the schema equals frozen/rule.schema.json", () => {
  assert.deepEqual(
    ruleJsonSchema(),
    read("../frozen/rule.schema.json"),
    "The shape changed. A frozen shape changes only on purpose: run the freeze script in the same commit, and say in the commit what changed and which lane follows.",
  );
});

test("both made-up examples parse, and each is marked made up", () => {
  for (const rule of [example, draft]) {
    assert.equal(parseRule(rule).madeUp, true);
  }
  assert.equal(parseRule(draft).acceptedBy, null, "a draft has no one who accepted it yet");
});

test("the shape says rule, never job, in every field it names", () => {
  const names = JSON.stringify(ruleJsonSchema());
  assert.doesNotMatch(names, /\bjobs?\b/i);
});

test("the shape refuses what a rule must not be", () => {
  const bad = (change: Record<string, unknown>, why: RegExp) => assert.throws(() => parseRule({ ...example, ...change }), why);
  bad({ wayOut: "no-such-option" }, /The way out, no-such-option, is not one of the options/);
  bad({ askOnly: ["small", "no-such-option"] }, /no-such-option only asks, but it is not one of the options/);
  bad({ askOnly: ["small", "small"] }, /listed twice/);
  bad({ options: [...example.options, { id: "small", sentence: "Made up: again." }] }, /Two options share the id small/);
  bad({ options: [example.options[0]] }, /options/);
  bad({ acceptedAt: null }, /both, or neither/);
  bad({ acceptedBy: null }, /both, or neither/);
  bad({ floor: "file" }, /floor/);
  bad({ job: "size" }, /job/);
  bad({ question: " Made up, with a space in front." }, /no space at either end/);
  bad({ question: "Made up.\nOn two lines." }, /one line/);
  bad({ options: [{ id: "Small", sentence: "Made up." }, example.options[1]] }, /lowercase words joined by dashes/);
  bad({ options: [{ id: "small", sentence: "" }, example.options[1]] }, /sentence/);
  bad({ acceptedBy: "not a handle" }, /a GitHub handle/);
  bad({ acceptedAt: "2026-12-08" }, /acceptedAt/);
  bad({ madeUp: false }, /madeUp/);
  bad({ version: 2 }, /version/);
});
