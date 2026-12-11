import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { linesJsonSchema, parseLines, type LinesFile } from "../src/index.ts";

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const example = read("../examples/lines.made-up.json") as LinesFile;
const line = example.lines[0]!;
const withLine = (change: Record<string, unknown>, evidence: Record<string, unknown> = {}) => ({
  ...example,
  lines: [{ ...line, ...change, evidence: { ...line.evidence, ...evidence } }],
});

test("lines.json's shape is frozen: the schema equals frozen/lines.schema.json", () => {
  assert.deepEqual(
    linesJsonSchema(),
    read("../frozen/lines.schema.json"),
    "The shape changed. A frozen shape changes only on purpose: run the freeze script in the same commit, and say in the commit what changed and which lane follows.",
  );
});

test("the made-up example parses and is marked made up; the shape says rule, never job", () => {
  assert.equal(parseLines(example).madeUp, true);
  assert.doesNotMatch(JSON.stringify(linesJsonSchema()), /\bjobs?\b/i);
  assert.doesNotThrow(() => parseLines({ version: 1, lines: [] }), "an empty file, with no lines signed, is a lines file");
});

test("the shape refuses what a line must not be", () => {
  const bad = (input: unknown, why: RegExp) => assert.throws(() => parseLines(input), why);
  bad(withLine({ file: 0.8 }), /The file line must sit at or above the call line/);
  bad(withLine({ zeroDataRetention: false }), /needs a signed exemption/);
  bad(withLine({ file: null }), /A file line needs its cases above the line/);
  bad(withLine({}, { aboveFile: null }), /A file line needs its cases above the line/);
  bad(withLine({}, { aboveCall: { cases: 10, right: 11 } }), /More right than cases/);
  bad(withLine({}, { askedWith: ["area", "area"] }), /named twice/);
  bad(withLine({ signedBy: "Nate Austin" }), /GitHub handle/);
  bad(withLine({ job: "made-up-size" }), /job|rule/);
  bad({ ...example, madeUp: false }, /madeUp/);
  bad({ ...example, version: 2 }, /version/);
});
