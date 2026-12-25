// The made-up time that other tests stand on. A timer that is lost in it makes a test wait for ever, now and then, with nothing wrong in Lines.
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";
import { clock } from "../test/made-up-time.ts";

test("a timer of an earlier made-up time, or a real one, that is cleared in this one takes no timer of this one with it", async (t) => {
  const fired: string[] = [];
  const real = setTimeout(() => fired.push("real"), 60_000);
  await clock(t)(1);
  const before = setTimeout(() => fired.push("before"), 50);
  t.mock.timers.reset();
  const pass = clock(t);
  for (const [name, ms] of [["first", 10], ["second", 20], ["third", 30]] as const) setTimeout(() => fired.push(name), ms);
  const cleared = setTimeout(() => fired.push("cleared"), 5);
  clearTimeout(before);
  clearTimeout(real);
  clearTimeout(cleared);
  clearTimeout(undefined);
  await pass(1_000);
  assert.deepEqual(fired, ["first", "second", "third"]);
});

test("what a made-up timer does counts as done by whoever set it, as with a real one, and it is given what it was set with", async (t) => {
  const who = new AsyncLocalStorage<string>();
  const seen: unknown[] = [];
  const pass = clock(t);
  for (const name of ["one", "two"]) who.run(name, () => setTimeout((n: number) => seen.push([who.getStore(), n]), 10, 7));
  await pass(20);
  assert.deepEqual(seen, [["one", 7], ["two", 7]]);
});
