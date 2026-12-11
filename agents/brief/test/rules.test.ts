import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { jobFromRule } from "@eve-lines/lane";
import { parseRule } from "@eve-lines/shapes";

import { jobs } from "../agent/lib/jobs.ts";

const RULES = new URL("../../../rules/", import.meta.url);

test("every folder in rules/ holds one rule.json, named for its folder, and none is made up; a draft waits and never runs", () => {
  const folders = readdirSync(RULES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const folder of folders) {
    const rule = parseRule(JSON.parse(readFileSync(new URL(`${folder}/rule.json`, RULES), "utf8")));
    assert.equal(rule.id, folder, `rules/${folder}/rule.json names itself ${rule.id}`);
    assert.equal(rule.madeUp, undefined, `rules/${folder} is made up`);
    if (rule.acceptedBy === null) {
      assert.throws(() => jobFromRule(rule), /is a draft/, `rules/${folder} is a draft, so it must not run`);
      assert.ok(!jobs.some((job) => job.id === rule.id), `the Brief runs rules/${folder}, a draft`);
    } else {
      assert.doesNotThrow(() => jobFromRule(rule));
    }
  }
});

// The two tests that pinned the words of Dec 8 are gone: rule 10 holds every accepted rule to the words his answer
// accepted, in sheets/data/acceptances.json, and fails one changed word. Planning's word, Dec 9.
