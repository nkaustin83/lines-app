// What a browser keeps goes by the account's id: a change of how a name is written loses no draft, and no one sees another's. From the
// orchestrator's question of Dec 20 on a person whose name was an address, and was in every key.
import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyRule } from "./drafts/rule-draft.ts";
import { followingStore, keyOf, type Kind } from "./hosted/kept-store.ts";
import { carryOver, forgetOlder } from "./own-keys.ts";
import { pageOwner } from "./owner-forms.ts";
import { keptDrafts } from "./ruleset/drafts.ts";
import { noLabels } from "./ruleset/ruleset.ts";

const OLD = "lines:Xk3v9Qm bo at-google.example";
const NOW = "lines:Xk3v9Qm Lines account";
const browser = (start: Record<string, string> = {}, room = Infinity) => {
  const m = new Map(Object.entries(start));
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (m.size >= room && !m.has(k)) throw new Error("QuotaExceededError"); m.set(k, v); },
    removeItem: (k: string) => void m.delete(k),
  };
};
const at = (who: string) => `wx.lines.ruleset-drafts.${who}`;
const draft = (key: string, id = key) => ({ key, rule: { ...emptyRule("By hand"), id }, labels: noLabels(), savedAt: "2026-12-19T10:00:00Z" });
const idsOf = (store: ReturnType<typeof browser>, who: string) => keptDrafts(store, at(who), "By hand").list().map((d) => d.rule.id);
/** Who the page says is here, as admin.tsx asks it, and what it does first. */
const opens = (store: ReturnType<typeof browser>, handle: string, role = "member", owners: string[] = ["ana"]) => {
  const { me } = pageOwner({ owners, handle, role });
  carryOver(store, me);
  return me;
};

test("a draft not yet sent is there after the name's form changed, whole, for a member, an admin, and an owner; and the older copy stays", () => {
  for (const [role, owners] of [["member", ["ana"]], ["admin", ["ana"]], ["owner", [OLD]], ["owner", []]] as const) {
    const store = browser({ [at(OLD)]: JSON.stringify([draft("k1", "stale"), draft("k2", "has-steps")]), [`wx.lines.settings.${OLD}`]: '{"mode":"dark"}' });
    const me = opens(store, NOW, role, [...owners]);
    assert.deepEqual(idsOf(store, me), ["stale", "has-steps"], role);
    assert.equal(store.getItem(`wx.lines.settings.${me}`), '{"mode":"dark"}');
    assert.equal(JSON.parse(store.getItem(at(OLD))!).length, 2);
  }
});

test("the key goes by the id alone: whatever name an account has, the page knows it as one", () => {
  assert.equal(new Set(["Dana Reyes", "Dana R.", "Lines account", "bo at-google.example"].map((n) => pageOwner({ owners: ["ana"], handle: `lines:Xk3v9Qm ${n}`, role: "member" }).me)).size, 1);
  // A GitHub handle is its own key, as before.
  assert.equal(pageOwner({ owners: ["ana"], handle: "bo", role: "member" }).me, "bo");
  const store = browser({ [at("bo")]: JSON.stringify([draft("k1")]) });
  carryOver(store, "bo");
  assert.deepEqual([...store.m.keys()], [at("bo")]);
});

test("two accounts on one browser never see each other's, whatever their ids and names are", () => {
  // An id that begins with the other's, the same name, and a name that reads as the other's key.
  const trick = "lines:evil1 x.lines:Xk3v9Qm bo at-google.example";
  const others = ["lines:Xk3v9Qm2 bo at-google.example", "lines:Xk3v9 bo at-google.example", "lines:xk3v9qm bo at-google.example", trick, "bo"];
  const store = browser(Object.fromEntries(others.map((o, i) => [at(o), JSON.stringify([draft(`o${i}`)])])));
  const me = opens(store, NOW);
  assert.deepEqual(idsOf(store, me), []);
  store.setItem(at(OLD), JSON.stringify([draft("mine")]));
  opens(store, NOW);
  assert.deepEqual(idsOf(store, me), ["mine"]);
  for (const [i, o] of others.entries()) {
    const them = opens(store, o);
    assert.notEqual(them, me);
    assert.deepEqual(idsOf(store, them), [`o${i}`], o);
  }
  assert.deepEqual(idsOf(store, me), ["mine"]);
});

test("what stands there already stays as it is, and a draft kept only under an older name is added to it, from every older name", () => {
  const store = browser({
    [at(NOW)]: JSON.stringify([draft("k1", "newer")]),
    [at(OLD)]: JSON.stringify([draft("k1", "older"), draft("k2", "only-there")]),
    [at("lines:Xk3v9Qm Bo")]: JSON.stringify([draft("k3", "and-there")]),
    [`wx.lines.settings.${NOW}`]: "new",
    [`wx.lines.settings.${OLD}`]: "old",
  });
  const me = opens(store, NOW);
  assert.deepEqual(idsOf(store, me).sort(), ["and-there", "newer", "only-there"]);
  assert.equal(store.getItem(`wx.lines.settings.${me}`), "new");
});

test("a draft deleted since does not come back, and neither does what was forgotten, here or under the older name", () => {
  const store = browser({ [at(OLD)]: JSON.stringify([draft("k1")]), [keyOf("notes", OLD)]: '[{"id":"n"}]' });
  const me = opens(store, NOW);
  keptDrafts(store, at(me), "By hand").remove("k1");
  store.removeItem(keyOf("notes", me));
  opens(store, NOW);
  assert.deepEqual(idsOf(store, me), []);
  assert.equal(store.getItem(keyOf("notes", me)), null);
  store.setItem(keyOf("notes", "lines:other1 Bo"), "[1]");
  forgetOlder(store, me, ["wx.lines.notes"]);
  assert.equal(store.getItem(keyOf("notes", OLD)), null);
  assert.equal(store.getItem(keyOf("notes", "lines:other1 Bo")), "[1]");
  assert.notEqual(store.getItem(at(OLD)), null, "Forget is for pins, notes and what was opened, and never for a draft");
});

test("a draft that a tab from before the update saves after it is found the next time, and the ones carried before are not doubled", () => {
  const store = browser({ [at(OLD)]: JSON.stringify([draft("k1")]) });
  const me = opens(store, NOW);
  keptDrafts(store, at(me), "By hand").remove("k1");
  store.setItem(at(OLD), JSON.stringify([draft("k2"), draft("k1")]));
  opens(store, NOW);
  opens(store, NOW);
  assert.deepEqual(idsOf(store, me), ["k2"]);
});

test("a note that had not reached the server goes to it after the change, once", async () => {
  const store = browser({ [keyOf("notes", OLD)]: '[{"id":"new"}]', [`lines.kept-dirty.${OLD}`]: '["notes"]', [`lines.kept-synced.${OLD}`]: "1" });
  const server: Partial<Record<Kind, unknown>> = { notes: [{ id: "before" }] };
  let sent = 0;
  const door = { read: async () => ({ ...server }), keep: async (kind: Kind, value: unknown[] | null) => (sent++, (server[kind] = value), true), forget: async () => null };
  const me = opens(store, NOW);
  await followingStore(store, me, door).start();
  assert.deepEqual([server.notes, sent], [[{ id: "new" }], 1]);
  // Changed on another device since: this browser does not send its older copy over it.
  server.notes = [{ id: "from-elsewhere" }];
  await followingStore(store, opens(store, NOW), door).start();
  assert.deepEqual([sent, store.getItem(keyOf("notes", me))], [1, '[{"id":"from-elsewhere"}]']);
});

test("a browser with no room opens all the same, and tries again when there is some", () => {
  const start = { [at(OLD)]: JSON.stringify([draft("k1")]) };
  const full = browser(start, 1);
  const me = opens(full, NOW);
  assert.deepEqual([...full.m.keys()], [at(OLD)]);
  const roomy = browser(Object.fromEntries(full.m));
  opens(roomy, NOW);
  assert.deepEqual(idsOf(roomy, me), ["k1"]);
});
