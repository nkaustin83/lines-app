// A person's picks, kept while Lines kept its own settings, reach the mount's key, where the mount reads them.
import assert from "node:assert/strict";
import { test } from "node:test";

import { moveSettings } from "./settings-move.ts";

const storeOf = (kept: Record<string, string>) => {
  const m = new Map(Object.entries(kept));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

test("a kept pick moves to the mount's key, and the old key goes", () => {
  const s = storeOf({ "lines.settings.ana": '{"mode":"dark"}', "lines.settings.bo": '{"mode":"light"}' });
  moveSettings(s, "ana");
  assert.deepEqual(Object.fromEntries(s.m), { "wx.lines.settings.ana": '{"mode":"dark"}', "lines.settings.bo": '{"mode":"light"}' });
});

test("a pick the mount kept since is newer, and stays", () => {
  const s = storeOf({ "lines.settings.ana": '{"mode":"dark"}', "wx.lines.settings.ana": '{"mode":"system"}' });
  moveSettings(s, "ana");
  assert.deepEqual(Object.fromEntries(s.m), { "wx.lines.settings.ana": '{"mode":"system"}' });
});

test("a person with none kept keeps none, so they start at Lines' defaults", () => {
  const s = storeOf({});
  moveSettings(s, "ana");
  assert.equal(s.m.size, 0);
});
