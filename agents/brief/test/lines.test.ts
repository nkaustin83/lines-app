// The owner's signed lines, as the Brief loads them: whoever the owner is, and whatever their rules are.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { jobFromRule, loadLines } from "@eve-lines/lane";

import { briefLines, briefRuleFiles, rulesOwner, rulesOwners } from "../agent/lib/brief-rules.generated.ts";

const jobs = briefRuleFiles.filter((rule) => (rule as { acceptedBy: unknown }).acceptedBy !== null).map((rule) => jobFromRule(rule));
const load = (signedBy: string | readonly string[] | null, input: unknown = briefLines) => loadLines(input, jobs, { signedBy });
const lines = briefLines.lines as readonly { rule: string; model: string; signedBy: string; evidence: { model: string } }[];

test("every line the Brief is given opens, so none is silently on its floor", () => {
  assert.deepEqual(load(rulesOwners).closed, []);
  assert.deepEqual([...load(rulesOwners).open.keys()].toSorted(), lines.map((line) => line.rule).toSorted());
});

test("a line opens for the one who signed it, and for no one else", () => {
  for (const other of ["someone-else", null, [], ["someone-else", "lines:zzz999 Someone Else"]]) assert.equal(load(other).open.size, 0, JSON.stringify(other));
  // And that is how the Brief loads them: the owner in every form, break 7.
  assert.match(readFileSync(new URL("../agent/lib/lane.ts", import.meta.url), "utf8"), /loadLines\(briefLines, jobs, \{ signedBy: rulesOwners \}\)/);
  if (rulesOwner === null) assert.deepEqual(lines, [], "a copy no one owns has no line");
});

// Planning's call, Dec 17, break 7: an owner known by a GitHub handle and a Lines account, who signed by the account. With
// the handle alone, as the Brief was asked before, that line stayed shut. Made-up account.
test("a line the owner signed by their Lines account opens, when the owner is known by both forms", () => {
  assert.ok(rulesOwner === null || lines.length > 0, "the Brief's own lines, to sign again by an account");
  const ACCOUNT = "lines:abc123 Made Up Owner";
  const byAccount = { ...briefLines, lines: lines.map((line) => ({ ...line, signedBy: ACCOUNT })) };
  const both = [...rulesOwners, ACCOUNT];
  assert.deepEqual([...load(both, byAccount).open.keys()].toSorted(), lines.map((line) => line.rule).toSorted());
  assert.deepEqual(load(both, byAccount).closed, []);
  // An account is known by its id, whatever name rides with it.
  assert.equal(load(both, { ...byAccount, lines: byAccount.lines.map((line) => ({ ...line, signedBy: "lines:abc123 Another Name" })) }).open.size, lines.length);
  // The handle alone, as before, keeps the account's line shut; so does another account.
  if (lines.length > 0) {
    assert.equal(load(rulesOwner, byAccount).open.size, 0, "the handle alone");
    assert.equal(load([...rulesOwners, "lines:zzz999 Someone Else"], byAccount).open.size, 0, "another account");
  }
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
