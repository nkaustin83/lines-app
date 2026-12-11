import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { briefOfJsonSchema, caseLabelsJsonSchema, inOrder, isOff, ownerJsonSchema, parseBriefOf, parseCaseLabels, parseOwner, parseYeses, reopenedTimes, YES_KINDS, yesesJsonSchema, type Yeses } from "../src/index.ts";

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const example = read("../examples/yeses.made-up.json") as Yeses;
const changed = "The shape changed. A frozen shape changes only on purpose: run the freeze script in the same commit, and say in the commit what changed and which lane follows.";

test("the yeses' shape, and the three small files', are frozen", () => {
  assert.deepEqual(yesesJsonSchema(), read("../frozen/yeses.schema.json"), changed);
  assert.deepEqual(ownerJsonSchema(), read("../frozen/owner.schema.json"), changed);
  assert.deepEqual(briefOfJsonSchema(), read("../frozen/brief.schema.json"), changed);
  assert.deepEqual(caseLabelsJsonSchema(), read("../frozen/cases.schema.json"), changed);
});

test("the made-up yeses hold one of every kind, and the shape says rule, never job", () => {
  assert.deepEqual(new Set(parseYeses(example).yeses.map((y) => y.kind)), new Set(YES_KINDS));
  assert.doesNotMatch(JSON.stringify([yesesJsonSchema(), caseLabelsJsonSchema()]), /\bjobs?\b/i);
});

test("a yes with no words, no lines, no time, or a word of its own is refused", () => {
  const one = (kind: string) => example.yeses.find((y) => y.kind === kind) as Record<string, unknown>;
  const file = (y: unknown) => ({ ...example, yeses: [y] });
  for (const kind of ["accept", "undo", "delete"]) {
    const { words: _w, ...none } = one(kind);
    assert.throws(() => parseYeses(file(none)), /words/, kind);
  }
  const { line: _l, ...noLine } = one("sign");
  assert.throws(() => parseYeses(file(noLine)), /line/);
  assert.throws(() => parseYeses(file({ ...one("off"), at: "today" })), /at/);
  assert.throws(() => parseYeses(file({ ...one("off"), notes: "something the owner typed" })), /notes/);
  assert.throws(() => parseYeses(file({ ...one("off"), kind: "maybe" })));
  assert.equal(parseYeses(file({ ...one("off"), via: "hosted" })).yeses[0]?.via, "hosted");
  assert.throws(() => parseYeses(file({ ...one("off"), via: "elsewhere" })), /via/);
});

test("off lasts through an undo and a new accept, only on resumes, and a tie in time goes to the later in the list", () => {
  const at = "2026-12-10T12:00:00-08:00";
  const by = "made-up-person";
  const words = `sha256:${"a".repeat(64)}`;
  const of = (...yeses: unknown[]) => parseYeses({ kind: "lines-yeses", version: 1, yeses });
  const y = (kind: string, when = at) => ({ kind, rule: "x", by, at: when, ...(["accept", "undo", "delete"].includes(kind) ? { words } : {}) });
  assert.equal(isOff(of(), "x"), false);
  assert.equal(isOff(of(y("off"), y("undo"), y("accept")), "x"), true);
  assert.equal(isOff(of(y("off"), y("on")), "x"), false);
  assert.equal(isOff(of(y("on"), y("off")), "x"), true, "the same time: the later in the list");
  assert.equal(isOff(of(y("on", "2026-12-10T21:00:00Z"), y("off", "2026-12-10T12:30:00-08:00")), "x"), false, "by time, whatever the offset");
  assert.equal(isOff(of(y("off")), "y"), false, "another rule");
  assert.deepEqual(reopenedTimes(of(y("reopen", "2026-12-10T21:00:00Z"), y("reopen", "2026-12-10T12:30:00-08:00"))), { x: "2026-12-10T21:00:00Z" });
  assert.deepEqual(inOrder([{ at: "2026-12-10T21:00:00Z" }, { at: "2026-12-10T12:30:00-08:00" }]).map((e) => e.at)[0], "2026-12-10T12:30:00-08:00");
});

test("the owner may be nobody yet, and the Brief's project and a rule's folded labels are read", () => {
  assert.equal(parseOwner({ github: null }).github, null);
  assert.throws(() => parseOwner({ github: "not a handle" }));
  assert.equal(parseBriefOf({ kind: "lines-brief", version: 1, project: "a", workflow: "b" }).project, "a");
  assert.deepEqual(parseCaseLabels({ kind: "lines-case-labels", version: 1, fold: { "Area: CLI": "another-area" } }).fold, { "Area: CLI": "another-area" });
  assert.throws(() => parseCaseLabels({ kind: "lines-case-labels", version: 1, fold: { cli: "Not A Slug" } }));
});
