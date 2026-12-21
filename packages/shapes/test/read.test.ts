import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { parseLines, READ_ASKS_MOST, READ_VERSION, ReadAsksSchema, ReadBriefSchema, ReadRefusedSchema, ReadRulesSchema } from "../src/index.ts";

const example = (name: string) => JSON.parse(readFileSync(new URL(`../examples/${name}.made-up.json`, import.meta.url), "utf8"));
const at = "2026-12-20T14:20:38.000Z";
const ask = { id: "r1", at, application: "a script", way: "key", rule: "is-bug", model: "made-up/birch-2", outcome: "sure", costUsd: 0.00004 } as const;
const asks = { version: READ_VERSION, built: "251dc21", more: false, began: at, asks: [ask, { ...ask, id: "r2", application: null, rule: null, model: null, outcome: "not on", costUsd: null, by: "Someone" }] };
const brief = { version: READ_VERSION, built: null, at, filed: 1, asked: 1, sureNo: 0, items: [{ subject: "made-up/shop#12", rule: "kind", pick: "bug", filed: true }, { subject: "made-up/shop#13", rule: "kind", pick: null, filed: false }] };
const rules = { version: READ_VERSION, built: "251dc21", rules: [{ rule: example("rule"), runs: "brief", lines: parseLines(example("lines")).lines }] };

test("each answer reads back the same, word for word", () => {
  assert.deepEqual(ReadAsksSchema.parse(asks), asks);
  assert.deepEqual(ReadBriefSchema.parse(brief), brief);
  assert.deepEqual(ReadRulesSchema.parse(rules), rules);
  assert.deepEqual(ReadRefusedSchema.parse({ refused: "ended", why: "Connect again." }), { refused: "ended", why: "Connect again." });
});

test("a word an older app does not know is left out, and the rest is read", () => {
  assert.deepEqual(ReadAsksSchema.parse({ ...asks, newer: 1, asks: [{ ...ask, newer: 1 }] }), { ...asks, asks: [ask] });
});

test("an answer of another version is refused, and so are too many asks, an ending no ask has, and a cost under nothing", () => {
  assert.throws(() => ReadAsksSchema.parse({ ...asks, version: READ_VERSION + 1 }));
  assert.throws(() => ReadAsksSchema.parse({ ...asks, asks: Array.from({ length: READ_ASKS_MOST + 1 }, () => ask) }));
  assert.throws(() => ReadAsksSchema.parse({ ...asks, asks: [{ ...ask, outcome: "yes" }] }));
  assert.throws(() => ReadAsksSchema.parse({ ...asks, asks: [{ ...ask, costUsd: -1 }] }));
});
