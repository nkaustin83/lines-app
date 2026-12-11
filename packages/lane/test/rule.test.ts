import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { jobFromRule } from "../src/index.ts";

const example = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../../shapes/examples/${name}`, import.meta.url), "utf8"));

test("jobFromRule is the edge: a rule's words become the job the lane runs, in the rule's own order", () => {
  const rule = { ...example("rule.made-up.json") };
  delete rule.madeUp;
  const job = jobFromRule(rule);
  assert.equal(job.id, "made-up-size");
  assert.equal(job.instructions, rule.question);
  assert.deepEqual(Object.keys(job.options), ["small", "large", "other-size"]);
  assert.equal(job.options["other-size"], "Made up: none of the sizes above fits.");
  assert.deepEqual([job.floor, job.undo, job.outsideEffect, job.askOnly], ["ask", true, false, ["other-size"]]);
});

test("a made-up rule never runs, and neither does a draft no person accepted", () => {
  assert.throws(() => jobFromRule(example("rule.made-up.json")), /The rule made-up-size is made up/);
  const draft = { ...example("rule.draft.made-up.json") };
  delete draft.madeUp;
  assert.throws(() => jobFromRule(draft), /The rule made-up-draft is a draft/);
  assert.throws(() => jobFromRule({ ...draft, job: "x" }), /job/, "a file that breaks the frozen shape never runs");
});

test("the measuring-only path takes a draft's words for the race, says it is a draft, and refuses a made-up rule", async () => {
  const { measureFromRule } = await import("../src/measure.ts");
  const draft = { ...example("rule.draft.made-up.json") };
  delete draft.madeUp;
  const measured = measureFromRule(draft);
  assert.equal(measured.draft, true);
  assert.equal(measured.job.instructions, draft.question);
  assert.throws(() => measureFromRule(example("rule.draft.made-up.json")), /made up\. A made-up rule is never measured/);
  const accepted = { ...example("rule.made-up.json") };
  delete accepted.madeUp;
  assert.equal(measureFromRule(accepted).draft, false);
  assert.deepEqual(measureFromRule(accepted).job, jobFromRule(accepted), "the same words make the same job either way");
});
