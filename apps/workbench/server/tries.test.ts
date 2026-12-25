import assert from "node:assert/strict";
import { test } from "node:test";

import { inTries } from "./tries.ts";
import { asking } from "./trouble.ts";

const SOON = { ms: 200, every: 30, pause: 5 };
const silent = () => Object.assign(new Error("made up"), { code: "ECONNRESET" });
const never = new Promise<never>(() => {});

test("it asks again while there is no answer, and gives the first one that comes", async () => {
  let n = 0;
  assert.equal(await inTries(async () => (++n < 3 ? Promise.reject(silent()) : `answer ${n}`), SOON), "answer 3");
  // Marked as the database's, it is still a silence.
  n = 0;
  assert.equal(await inTries(() => asking("the database", async () => (++n < 2 ? Promise.reject(silent()) : n)), SOON), 2);
});

test("a try that hangs does not hold up the next, and its own late answer counts", async () => {
  let n = 0;
  assert.equal(await inTries(() => (++n === 1 ? never : Promise.resolve(n)), SOON), 2);
  n = 0;
  assert.equal(await inTries(() => (++n === 1 ? new Promise((r) => setTimeout(() => r("the first"), 60)) : never), SOON), "the first");
});

test("an error that is an answer ends it at once, as it is", async () => {
  let n = 0;
  const e = Object.assign(new Error("made up"), { code: "23505" });
  await assert.rejects(inTries(() => (n++, Promise.reject(e)), SOON), (got) => got === e);
  assert.equal(n, 1);
});

test("it ends in the time it has, with what went wrong last, or with a silence of its own where nothing ever came", async () => {
  const e = silent();
  await assert.rejects(inTries(() => Promise.reject(e), { ...SOON, ms: 40 }), (got) => got === e);
  const from = performance.now();
  await assert.rejects(inTries(() => never, { ...SOON, ms: 40 }), { code: "ETIMEDOUT" });
  assert.ok(performance.now() - from >= 39);
});
