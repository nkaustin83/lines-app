// The address that opens a rule at its sign box: it carries a rule's name and nothing else, and is given once.
import assert from "node:assert/strict";
import { test } from "node:test";

import { signAsked, signAt } from "./sign-at.ts";

test("an address asks for one rule by its name, and one that carries anything more asks for nothing", () => {
  assert.equal(signAsked("?sign=type"), "type");
  assert.equal(signAsked("?sign=is-bug"), "is-bug");
  for (const more of ["", "?", "?layout=brief", "?sign=type&typed=type", "?typed=type&sign=type", "?sign=type&sign=area", "?sign=type&race=1"]) assert.equal(signAsked(more), null, more);
  for (const no of ["?sign=", "?sign=Type", "?sign=../x", "?sign=%3Cb%3E", "?sign=a b", `?sign=${"a".repeat(65)}`]) assert.equal(signAsked(no), "", no);
});

test("what was asked for is kept across a sign-in, given once, and gone when another errand takes its place", () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  signAt(store).keep("type");
  assert.deepEqual([signAt(store).take(), signAt(store).take()], ["type", null]);
  signAt(store).keep("type");
  signAt(store).drop();
  assert.equal(signAt(store).take(), null);
});
