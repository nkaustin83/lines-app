// Rules comes back as it was left.
import assert from "node:assert/strict";
import { test } from "node:test";

import { asOpened, leftIn, parseLeft } from "./left.ts";

const storeOf = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test("how Rules was left is there after a reload", () => {
  const store = storeOf();
  leftIn(store, "left").keep({ writing: "draft-1" });
  const at = leftIn(store, "left");
  at.keep({ shut: ["eve", ""], filtering: true, scroll: { list: 120 } });
  assert.deepEqual(leftIn(store, "left").read(), { writing: "draft-1", filtering: true, shut: ["eve", ""], scroll: { list: 120 } });
});

test("what cannot be read is Rules as it opens", () => {
  const store = storeOf();
  store.setItem("left", "{no");
  assert.deepEqual(leftIn(store, "left").read(), asOpened());
  assert.deepEqual(parseLeft({ writing: 3, filtering: "yes", shut: [1, "eve"], scroll: { list: "far", form: 4 } }), { writing: null, filtering: false, shut: ["eve"], scroll: { form: 4 } });
});
