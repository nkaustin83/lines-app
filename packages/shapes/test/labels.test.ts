import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { labelsJsonSchema, listsJsonSchema, offTheLists, parseLabels, parseLists, type Labels } from "../src/index.ts";

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const example = read("../examples/labels.made-up.json") as Labels;
const lists = parseLists({ kind: "lines-lists", version: 1, about: "Made up.", projects: ["made-up-project"], workflows: ["made-up-workflow"], types: ["label", "route", "flag"] });

test("labels.json's and the lists' shapes are frozen", () => {
  const changed = "The shape changed. A frozen shape changes only on purpose: run the freeze script in the same commit, and say in the commit what changed and which lane follows.";
  assert.deepEqual(labelsJsonSchema(), read("../frozen/labels.schema.json"), changed);
  assert.deepEqual(listsJsonSchema(), read("../frozen/lists.schema.json"), changed);
});

test("the made-up labels parse, are marked made up, and are on the made-up lists; the shapes say rule, never job", () => {
  assert.equal(parseLabels(example).madeUp, true);
  assert.deepEqual(offTheLists(example, lists), []);
  assert.doesNotMatch(JSON.stringify([labelsJsonSchema(), listsJsonSchema()]), /\bjobs?\b/i);
});

test("one project and one workflow for each rule: neither may be missing, and nothing else is taken", () => {
  const { workflow: _w, ...noWorkflow } = example;
  assert.throws(() => parseLabels(noWorkflow), /workflow/);
  assert.throws(() => parseLabels({ ...example, workflow: null }), /workflow/);
  assert.throws(() => parseLabels({ ...example, projects: ["a", "b"] }));
  assert.throws(() => parseLabels({ ...example, tags: ["github", "github"] }), /named twice/);
  assert.throws(() => parseLabels({ ...example, project: "Made Up" }), /dashes/);
});

test("a label not on the lists is named, in plain words", () => {
  assert.deepEqual(offTheLists({ ...example, project: "ledger", type: "close" }, lists), [
    "its project, ledger, is not on the lists",
    "its type, close, is not on the lists",
  ]);
  assert.throws(() => parseLists({ ...lists, types: ["label", "label"] }), /named twice/);
});
