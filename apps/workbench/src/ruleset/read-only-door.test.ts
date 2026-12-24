// A visitor's Rules: to read, and nothing else.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { emptyRule } from "../drafts/rule-draft.ts";
import { yesesFor } from "./made-up-folder.ts";
import { readOnlyDoor } from "./read-only-door.ts";
import { readRuleset } from "./read.ts";

const TYPE = readFileSync(new URL("../../../../rules/type/rule.json", import.meta.url), "utf8");
const accepted = JSON.stringify({ ...JSON.parse(TYPE), acceptedBy: "nate", acceptedAt: "2026-12-08T10:00:00-06:00" });
const draft = JSON.stringify({ ...JSON.parse(TYPE), id: "half-done", acceptedBy: null, acceptedAt: null });
const setUp = async () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  const built = await readRuleset({ "rules/type/rule.json": accepted, "rules/half-done/rule.json": draft, ...(await yesesFor(accepted)) }, null, "nate");
  return { door: readOnlyDoor({ built, owner: "nate", store, person: "-visitor-" }), kept };
};

test("a visitor sees accepted rules, and no draft, no folder, and no problem in a file", async () => {
  const { door } = await setUp();
  assert.deepEqual([door.readOnly, door.now().items.map((i) => i.rule.id), door.now().folder, door.now().problems], [true, ["type"], null, []]);
  assert.deepEqual(door.rulesNow()?.rules.map((r) => r.folder), ["type"]);
});

test("a press that reaches it all the same is refused in words, and keeps nothing", async () => {
  const { door, kept } = await setUp();
  const no = { outcome: "refused", why: "This page only reads. Nothing changed." };
  for (const what of ["off", "on", "undo", "delete"] as const) for (const yes of [false, true]) assert.deepEqual(await door.change("rule:type", what, yes), no);
  const key = door.start(emptyRule("x"));
  door.save(key, emptyRule("x"), { project: "eve", workflow: "new-issues", type: "label", tags: [] });
  door.add("project", "shop");
  assert.deepEqual(await door.convert(key), no);
  await door.openFolder();
  assert.deepEqual([door.now().items.length, door.now().lists.project, [...kept.keys()]], [1, [], []]);
});
