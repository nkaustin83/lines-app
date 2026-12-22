// A half-written rule is kept as typed. The base kept only one that fits its shape until 0.7.5, door 15.
import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyRule, parseRuleDraft } from "../drafts/rule-draft.ts";
import { keptDrafts } from "./drafts.ts";
import { noLabels } from "./ruleset.ts";

const storeOf = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test("a half-filled rule comes back after a reload, every word of it", () => {
  const store = storeOf();
  const half = { ...emptyRule("Nate, by hand"), question: "Pick wheth", options: [{ id: "a b", sentence: " half" }, { id: "", sentence: "" }] };
  // It does not fit a rule, which is the point.
  assert.ok("problem" in parseRuleDraft(half));
  const d = { key: "k", rule: half, labels: { ...noLabels(), tags: ["x"] }, savedAt: "2026-12-09T20:00:00Z" };
  keptDrafts(store, "drafts", "Nate, by hand").save(d);
  assert.deepEqual(keptDrafts(store, "drafts", "Nate, by hand").list(), [d]);
});

test("a kept draft never comes back accepted", () => {
  const store = storeOf();
  store.setItem("drafts", JSON.stringify([{ key: "k", rule: { ...emptyRule("a"), id: "x", acceptedBy: "someone", acceptedAt: "2026-12-09T20:00:00Z" }, labels: null, savedAt: "" }]));
  const [d] = keptDrafts(store, "drafts", "a").list();
  assert.deepEqual([d?.rule.id, d?.rule.acceptedBy, d?.rule.acceptedAt], ["x", null, null]);
});

test("a kept draft whose drafter's name may be an address names no one", () => {
  const store = storeOf();
  store.setItem("drafts", JSON.stringify([{ key: "k", rule: { ...emptyRule("a"), draftedBy: "bo@at-google.example, by hand" }, labels: null, savedAt: "" }]));
  assert.equal(keptDrafts(store, "drafts", "Ana, by hand").list()[0]?.rule.draftedBy, "Lines account, by hand");
});

test("a store that cannot be read is no drafts, and saving again keeps the draft's place", () => {
  const store = storeOf();
  store.setItem("drafts", "{not json");
  const drafts = keptDrafts(store, "drafts", "a");
  assert.deepEqual(drafts.list(), []);
  const one = { key: "1", rule: emptyRule("a"), labels: noLabels(), savedAt: "" };
  let heard = 0;
  drafts.listen(() => heard++);
  drafts.save(one);
  drafts.save({ ...one, key: "2" });
  drafts.save({ ...one, savedAt: "later" });
  assert.deepEqual(drafts.list().map((d) => [d.key, d.savedAt]), [["2", ""], ["1", "later"]]);
  drafts.remove("2");
  assert.equal(heard, 4);
});

test("what eve said of a draft stays with it as it is changed, and through a reload, and is never in its rule", () => {
  const store = storeOf();
  const drafts = keptDrafts(store, "drafts", "a");
  drafts.save({ key: "1", rule: emptyRule("a"), labels: noLabels(), savedAt: "", advice: ["Most issues are."] });
  drafts.save({ key: "1", rule: { ...emptyRule("a"), id: "x" }, labels: noLabels(), savedAt: "" });
  const [d] = keptDrafts(store, "drafts", "a").list();
  assert.deepEqual([d?.rule.id, d?.advice], ["x", ["Most issues are."]]);
  assert.ok(!JSON.stringify(d?.rule).includes("Most"));
});

