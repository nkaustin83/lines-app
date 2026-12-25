// What is noted of a question that went wrong, and for whom. What the sign-in library does with each is silent-sign-in.test.ts's.
import assert from "node:assert/strict";
import { test } from "node:test";

import { answered, hearing, hears, noted, notedPool, silentIn } from "./heard.ts";
import { asking, thrown } from "./trouble.ts";

const SILENCE = new Error("Query read timeout");
const FAULT = Object.assign(new Error("made up"), { code: "42703" });
/** Each of these goes wrong in turn, and the work goes on, as the library's does. */
const goes = async (...errors: Error[]) => {
  for (const e of errors) await noted("the database", () => Promise.reject(e)).catch(() => {});
};

test("a silence is noted before any other fault, whichever came first, and the first of two alike stays", async () => {
  for (const [errors, was] of [[[FAULT, SILENCE], SILENCE], [[SILENCE, FAULT], SILENCE], [[FAULT, new Error("another")], FAULT], [[SILENCE, new Error("timeout exceeded when trying to connect")], SILENCE]] as const) {
    const heard = hears();
    await hearing(heard, () => goes(...errors));
    assert.equal(thrown(heard.was), was);
    assert.equal(silentIn(heard), was === SILENCE);
  }
});

test("whoever asks is thrown the error as it was, and the note says who was asked", async () => {
  const heard = hears();
  await hearing(heard, async () => {
    await assert.rejects(noted("GitHub", () => Promise.reject(FAULT)), (e) => e === FAULT);
    assert.equal(heard.of, "the database", "and once it is over, the database is who is asked");
  });
  await assert.rejects(asking("the database", () => Promise.reject(heard.was)), (e) => e === heard.was && thrown(e) === FAULT, "marked as GitHub's, so no one marks it again");
  // With no one to hear it, it goes as before.
  await assert.rejects(noted("GitHub", () => Promise.reject(FAULT)), (e) => e === FAULT);
});

test("an answer is thrown as a silence only where the library did not do it and a question got no answer", async () => {
  const says = (status: number, ...errors: Error[]) => answered(async () => (await goes(...errors), new Response(null, { status })));
  for (const status of [200, 302]) assert.equal((await says(status, SILENCE)).status, status);
  for (const status of [401, 500]) {
    assert.equal((await says(status)).status, status);
    assert.equal((await says(status, FAULT)).status, status);
    await assert.rejects(says(status, SILENCE), (e) => thrown(e) === SILENCE);
  }
});

test("a pool's own questions, a connection's, and one that is not had are each noted; a connection is the same one each time, and all else of it goes as before", async () => {
  let [down, line] = [false, 0];
  const client = { released: 0, query: async (sql: string) => (sql === "bad" ? Promise.reject(SILENCE) : { rows: [sql] }), release() { this.released += 1; } };
  const own = { ...client, options: { max: 3 }, connect: async () => (down ? Promise.reject(SILENCE) : (line++, client)) };
  const pool = notedPool(own);
  const wrong: Record<string, () => Promise<unknown>> = { "a question of the pool's": () => pool.query("bad"), "one of a connection's": async () => (await pool.connect()).query("bad"), "a connection": () => ((down = true), pool.connect()) };
  for (const [what, ask] of Object.entries(wrong)) {
    const heard = hears();
    await assert.rejects(hearing(heard, ask), (e) => e === SILENCE, what);
    assert.equal(silentIn(heard), true, what);
  }
  down = false;
  const [a, b] = [await pool.connect(), await pool.connect()];
  a.release();
  assert.deepEqual([a === b, await a.query("one"), client.released, pool.options.max, line], [true, { rows: ["one"] }, 1, 3, 3]);
  // Not a pool, as the library's own store in memory is not.
  const other = { db: 1 };
  assert.equal(notedPool(other), other);
});
