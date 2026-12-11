// The owner's signed lines, as the Brief loads them: whoever the owner is, and whatever their rules are.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { jobFromRule, loadLines } from "@eve-lines/lane";

import { briefLines, briefRuleFiles, rulesOwner } from "../agent/lib/brief-rules.generated.ts";

const jobs = briefRuleFiles.filter((rule) => (rule as { acceptedBy: unknown }).acceptedBy !== null).map((rule) => jobFromRule(rule));
const load = (signedBy: string | null) => loadLines(briefLines, jobs, { signedBy });
const lines = briefLines.lines as readonly { rule: string; model: string; signedBy: string; evidence: { model: string } }[];

test("every line the Brief is given opens, so none is silently on its floor", () => {
  assert.deepEqual(load(rulesOwner).closed, []);
  assert.deepEqual([...load(rulesOwner).open.keys()].toSorted(), lines.map((line) => line.rule).toSorted());
});

test("a line opens for the one who signed it, and for no one else", () => {
  for (const other of ["someone-else", null]) assert.equal(load(other).open.size, 0, String(other));
  // And that is how the Brief loads them.
  assert.match(readFileSync(new URL("../agent/lib/lane.ts", import.meta.url), "utf8"), /loadLines\(briefLines, jobs, \{ signedBy: rulesOwner \}\)/);
  if (rulesOwner === null) assert.deepEqual(lines, [], "a copy no one owns has no line");
});

test("every line names the model it was measured on", () => {
  for (const line of lines) assert.equal(line.evidence.model, line.model, line.rule);
});

test("every rule has a floor, and a sentence for each option", () => {
  for (const job of jobs) {
    assert.ok(job.floor === "ask" || job.floor === "skip", job.id);
    for (const [option, sentence] of Object.entries(job.options)) assert.ok(sentence.trim().length > 0, `${job.id}.${option}`);
    for (const option of job.askOnly ?? []) assert.ok(option in job.options, `${job.id}.${option}`);
  }
});
