import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import type { EntityView } from "@wxbase/contracts";

import { readRules } from "./read-rules.ts";
import { RULES_LIST, ruleViews } from "./rule-views.ts";

const AT = "2026-12-09T01:00:00-06:00";

/**
 * What the base's EntityView asks beyond its type, which tsc holds: words a person reads are never empty, a section has a
 * row, and a view shows its evidence. The base's contracts do not load in plain Node, so the test holds them here.
 */
const holds = (v: EntityView) => {
  const words = (s: string, what: string) => assert.ok(s.trim().length > 0, `${v.ref.id}: ${what} is empty`);
  words(v.title, "the title");
  words(v.ref.label, "the label");
  for (const c of v.crumb) words(c.label, "a crumb");
  for (const b of v.badges) words(b.label, "a badge");
  for (const s of v.sections) {
    assert.ok(s.rows.length > 0, `${v.ref.id}: a section has no row`);
    for (const r of s.rows) {
      words(r.label, "a row's label");
      words(r.opens.label, "what a row opens");
    }
  }
  assert.ok(v.evidence.length > 0, `${v.ref.id}: no evidence`);
};
const ROOT = new URL("../../../../", import.meta.url);

/** The real rule files, read from disk by the same path the page's build reads them by: each rule's folder, and no file beside them, like lists.json. */
const realFiles = () =>
  Object.fromEntries(
    readdirSync(new URL("rules/", ROOT), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map(({ name }) => [`rules/${name}/rule.json`, readFileSync(new URL(`rules/${name}/rule.json`, ROOT), "utf8")]),
  );

const madeUp = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    kind: "lines-rule",
    version: 1,
    id: "made-up-size",
    question: "Made up: how big is it?",
    options: [
      { id: "small", sentence: "It is small." },
      { id: "large", sentence: "It is large." },
    ],
    wayOut: null,
    floor: "ask",
    undo: true,
    outsideEffect: false,
    askOnly: [],
    draftedBy: "A test",
    acceptedBy: null,
    acceptedAt: null,
    madeUp: true,
    ...over,
  });

test("every rule in rules/ fits rule.json's shape, read through the package's parser", () => {
  const read = readRules(realFiles());
  assert.ok(read.length >= 4, "the four rules at least");
  for (const r of read) assert.ok("rule" in r, `${r.file}: ${"problem" in r ? r.problem : ""}`);
});

test("only rules/<folder>/rule.json is read; anything else in rules/ is not", () => {
  const read = readRules({ "rules/made-up-size/rule.json": madeUp(), "rules/made-up-size/lines.json": "{}", "rules/rule.json": madeUp(), "rules/lists.json": madeUp(), "rules/made-up-size/labels.json": madeUp(), "../../../../rules/made-up-size/SKILL.md": "x" });
  assert.deepEqual(
    read.map((r) => r.file),
    ["rules/made-up-size/rule.json"],
  );
});

test("a rule that fails says its problem in words, and the rest still read", () => {
  const read = readRules({
    "../../../../rules/a-bad-json/rule.json": "{ not json",
    "../../../../rules/b-no-question/rule.json": madeUp({ id: "b-no-question", question: "" }),
    "../../../../rules/c-twice/rule.json": madeUp({ id: "c-twice", options: [{ id: "small", sentence: "One." }, { id: "small", sentence: "Two." }] }),
    "../../../../rules/d-way-out/rule.json": madeUp({ id: "d-way-out", wayOut: "medium" }),
    "../../../../rules/e-ask-only/rule.json": madeUp({ id: "e-ask-only", askOnly: ["medium"] }),
    "../../../../rules/f-half-accepted/rule.json": madeUp({ id: "f-half-accepted", acceptedBy: "someone" }),
    "../../../../rules/g-wrong-folder/rule.json": madeUp(),
    "../../../../rules/made-up-size/rule.json": madeUp(),
  });
  const said = Object.fromEntries(read.map((r) => [r.folder, "problem" in r ? r.problem : "fits"]));
  assert.deepEqual(said, {
    "a-bad-json": "It is not JSON that can be read.",
    "b-no-question": "It does not fit rule.json's shape: the question is empty.",
    "c-twice": "It does not fit rule.json's shape: two options share the id small.",
    "d-way-out": "It does not fit rule.json's shape: the way out, medium, is not one of the options.",
    "e-ask-only": "It does not fit rule.json's shape: medium only asks, but it is not one of the options.",
    "f-half-accepted": "It does not fit rule.json's shape: who accepted the rule and when go together: both, or neither for a draft.",
    "g-wrong-folder": "Its id, made-up-size, is not its folder's name, g-wrong-folder.",
    "made-up-size": "fits",
  });
});

test("Rules lists every rule, and every view holds what the base's EntityView asks", () => {
  const read = readRules({ ...realFiles(), "rules/zz-bad/rule.json": "{" });
  const view = ruleViews(read, AT);
  const list = view(RULES_LIST);
  assert.ok(list);
  holds(list);
  const rows = list.sections[0]?.rows ?? [];
  assert.equal(rows.length, read.length);
  assert.equal(rows.at(-1)?.value, "It is not JSON that can be read.", "a rule that fails says so in its row");
  assert.deepEqual(list.actions, [], "read only");
});

test("no dead ends: every row, crumb, and option opens a view, and none names an action", () => {
  const view = ruleViews(readRules({ ...realFiles(), "rules/zz-bad/rule.json": "{" }), AT);
  const seen = new Set<string>();
  const walk = (p: { app: string; type: string; id: string }) => {
    const key = `${p.type}/${p.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    const v = view(p);
    assert.ok(v, `${key} opens`);
    holds(v);
    assert.deepEqual(v.actions, [], `${key} is read only`);
    for (const c of v.crumb) walk(c);
    for (const s of v.sections) for (const r of s.rows) walk(r.opens);
  };
  walk(RULES_LIST);
  assert.ok([...seen].some((k) => k.startsWith("rule-option/")), "options open too");
});

test("a rule's float shows its question, its options, and its fields in words", () => {
  const view = ruleViews(readRules({ "rules/made-up-size/rule.json": madeUp({ wayOut: "large", askOnly: ["large"] }) }), AT);
  const v = view({ app: "lines", type: "rule", id: "made-up-size" });
  assert.ok(v);
  assert.equal(v.title, "Made up: how big is it?");
  assert.deepEqual(
    v.badges.map((b) => b.label),
    ["A draft", "Made up"],
  );
  assert.deepEqual(
    v.sections[0]?.rows.map((r) => [r.label, r.value]),
    [
      ["small", "It is small."],
      ["large", "It is large."],
    ],
  );
  const about = Object.fromEntries(v.sections[1]?.rows.map((r) => [r.label, r.value]) ?? []);
  assert.equal(about["With no signed line"], "It asks about every case.");
  assert.equal(about["The way out"], "large");
  assert.equal(about["Accepted by"], "No one yet");
  assert.equal(v.evidence[0]?.source, "rules/made-up-size/rule.json, as the page was built");
  // As old as the page, it says so first among its facts; read from where it is kept, it has no such row.
  const facts = (how?: string) => ruleViews(readRules({ "rules/made-up-size/rule.json": madeUp({}) }), new Date(2026, 11, 23, 17, 23).toISOString(), undefined, how)({ app: "lines", type: "rule", id: "made-up-size" })!.sections.find((s) => s.label === "About the rule")!.rows;
  assert.deepEqual([facts()[0]!.label, facts()[0]!.value.replace(/\s/g, " ")], ["Last read", "When this page was built, Dec 23 at 5:23 PM"]);
  assert.equal(facts("on GitHub")[0]!.label, "Type");
  assert.ok(!JSON.stringify(facts("on GitHub")).includes("Last read"));
  const o = view({ app: "lines", type: "rule-option", id: "made-up-size/large" });
  assert.deepEqual(
    o?.badges.map((b) => b.label),
    ["The way out", "Only asks"],
  );
  assert.equal(view({ app: "lines", type: "rule-option", id: "made-up-size/medium" }), null);
  assert.equal(view({ app: "lines", type: "rule", id: "nope" }), null);
  assert.equal(view({ app: "other", type: "rules", id: "all" }), null);
});
