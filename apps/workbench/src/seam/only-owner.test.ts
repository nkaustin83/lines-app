import assert from "node:assert/strict";
import { test } from "node:test";

import { mayAccept } from "./only-owner.ts";

const owner = "made-up-owner";

test("only the owner, as a person, may accept", () => {
  assert.deepEqual(mayAccept({ kind: "person", id: owner }, owner), { ok: true });
});

test("anyone else's Accept is refused, in words, and changes nothing", () => {
  for (const who of [
    { kind: "person", id: "someone-else" },
    { kind: "agent", id: owner },
    { kind: "model" },
    { kind: "rule" },
    { kind: "system" },
  ]) {
    const v = mayAccept(who, owner);
    assert.equal(v.ok, false, JSON.stringify(who));
    if (!v.ok) assert.match(v.why, /Nothing changed\.$/);
  }
});

test("with no owner set, nobody may accept: it fails closed", () => {
  assert.equal(mayAccept({ kind: "person", id: owner }, undefined).ok, false);
  assert.equal(mayAccept({ kind: "person", id: "" }, "").ok, false);
});
