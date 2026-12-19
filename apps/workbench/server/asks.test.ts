// The record of every ask, and the one guard, Phase J, over a real Postgres made by tables.sql. Every name is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";

import { ASKS_A_MINUTE, ASKS_TABLE, type Asked, type Connection, keepAsk, mayAsk, OUTCOMES, stoppedWhy } from "./asks.ts";
import type { PeoplePool } from "./people.ts";

let db: PGlite;
const pool = { query: (sql: string, values?: unknown[]) => db.query(sql, values) } as unknown as PeoplePool;
const KEY: Connection = { way: "key", id: "k1", userId: "u1", name: "Claude Code, laptop" };
const SIGNED: Connection = { way: "signed-in", id: "https://agent.example/client.json", userId: "u1" };
const at = (s: number) => new Date(Date.UTC(2026, 11, 19, 12, 0, s));
before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
  await db.exec(`insert into "lines_user" ("id", "name", "email", "emailVerified") values ('u1', 'Mal', 'm@example.com', true);
    insert into "lines_oauth_client" ("id", "clientId", "name", "redirectUris") values ('c1', 'https://agent.example/client.json', 'Made-up Agent', '[]');`);
});
after(async () => db.close());
beforeEach(async () => {
  await db.exec(`delete from "${ASKS_TABLE}"; delete from "lines_api_key";
    insert into "lines_api_key" ("id", "configId", "referenceId", "key", "createdAt", "updatedAt") values ('k1', 'default', 'u1', 'h1', now(), now()), ('k2', 'default', 'u1', 'h2', now(), now());`);
});
const rows = async () => (await db.query(`select * from "${ASKS_TABLE}" order by "at"`)).rows as Record<string, unknown>[];
const yes: Asked = { rule: "is-bug", model: "made/up-1", outcome: "sure", costUsd: 0.000036 };

test("the guard is exact when two servers ask at once: 60 of 150 go on, and one alone is the first stop", async () => {
  const got = await Promise.all(Array.from({ length: 150 }, () => mayAsk(pool, KEY, at(5))));
  assert.equal(ASKS_A_MINUTE, 60);
  assert.equal(got.filter((g) => g.may).length, 60);
  assert.equal(got.filter((g) => g.firstStop).length, 1);
  assert.deepEqual(got.map((g) => g.n).sort((a, b) => a - b), Array.from({ length: 150 }, (_, i) => i + 1), "no two asks are the same one");
  assert.equal(got[0]!.again, 55, "to the next minute");
});

test("the next minute starts again, one key's count is not another's, and one that asks steadily is never stopped", async () => {
  for (let i = 0; i < 61; i++) await mayAsk(pool, KEY, at(59));
  assert.deepEqual(await mayAsk(pool, KEY, at(59)), { n: 62, may: false, firstStop: false, again: 1 });
  assert.equal((await mayAsk(pool, { ...KEY, id: "k2" }, at(59))).may, true);
  assert.equal((await mayAsk(pool, KEY, at(60))).may, true);
  for (let i = 0; i < 300; i++) assert.equal((await mayAsk(pool, { ...KEY, id: "k2" }, at(120 + i * 2))).may, true, `ask ${i}`);
});

test("with no time given it is the database's own minute", async () => {
  const got = await mayAsk(pool, KEY);
  assert.ok(got.may && got.n === 1 && got.again >= 1 && got.again <= 60, JSON.stringify(got));
});

test("one that signed in is not counted, so it cannot be stopped, and asks the database nothing", async () => {
  const silent = { query: async () => assert.fail("asked") } as unknown as PeoplePool;
  for (let i = 0; i < 70; i++) assert.equal((await mayAsk(silent, SIGNED)).may, true);
});

test("where the database does not answer, or the key is gone, the guard throws, so nothing is asked", async () => {
  await assert.rejects(mayAsk({ query: async () => Promise.reject(new Error("down")) } as unknown as PeoplePool, KEY));
  await assert.rejects(mayAsk({ query: async () => ({ rows: [] }) } as unknown as PeoplePool, KEY));
  await assert.rejects(mayAsk(pool, { ...KEY, id: "not-a-key" }));
});

test("a row says which application, whose, the rule, the model, how it ended and the cost, for both ways in", async () => {
  await keepAsk(pool, KEY, yes);
  await keepAsk(pool, SIGNED, { ...yes, outcome: "likely", costUsd: null });
  const [a, b] = await rows();
  assert.deepEqual([a!["way"], a!["connection"], a!["userId"], a!["name"], a!["rule"], a!["model"], a!["outcome"], a!["costUsd"]], ["key", "k1", "u1", "Claude Code, laptop", "is-bug", "made/up-1", "sure", 0.000036]);
  assert.ok(a!["at"]);
  assert.deepEqual([b!["way"], b!["name"], b!["costUsd"]], ["signed-in", "Made-up Agent", null], "its own name, as its metadata said it; and no cost said is not a cost of 0");
});

test("there is no place for a word of what was asked: not in the columns, and a name that is no rule that is on is not kept", async () => {
  const columns = (await db.query(`select column_name from information_schema.columns where table_name = '${ASKS_TABLE}' order by 1`)).rows.map((r) => (r as { column_name: string }).column_name);
  assert.deepEqual(columns, ["at", "connection", "costUsd", "id", "model", "name", "outcome", "rule", "userId", "way"]);
  await keepAsk(pool, KEY, { rule: "The export button does nothing", model: null, outcome: "not on", costUsd: 0 });
  await keepAsk(pool, KEY, { ...yes, title: "secret title", body: "secret body" } as never);
  assert.ok(!/export button|secret/.test(JSON.stringify(await rows())));
  assert.deepEqual((await rows()).map((r) => r["rule"]), [null, "is-bug"]);
});

test("rows stay when the key is ended and when its person is gone; one that ends while it is asked is still kept", async () => {
  await keepAsk(pool, KEY, yes);
  await db.query(`delete from "lines_api_key"`);
  await keepAsk(pool, KEY, yes);
  await keepAsk(pool, { ...SIGNED, id: "https://gone.example/c.json" }, yes);
  assert.deepEqual((await rows()).map((r) => r["name"]), ["Claude Code, laptop", "Claude Code, laptop", null]);
});

test("every way an ask ends is one of the list, a cost that is no cost is none, and a write that fails throws", async () => {
  for (const outcome of OUTCOMES) await keepAsk(pool, KEY, { ...yes, outcome });
  assert.equal((await rows()).length, OUTCOMES.length);
  await assert.rejects(keepAsk(pool, KEY, { ...yes, outcome: "something said" as never }));
  for (const costUsd of [Number.NaN, -1, Number.POSITIVE_INFINITY]) await keepAsk(pool, KEY, { ...yes, costUsd });
  assert.equal((await rows()).filter((r) => r["costUsd"] === null).length, 3);
  await assert.rejects(keepAsk({ query: async () => Promise.reject(new Error("down")) } as unknown as PeoplePool, KEY, yes));
});

test("what one that is stopped is told: the number, that it cost nothing, and when to ask again", () => {
  assert.equal(stoppedWhy(21), "This key has asked 60 times this minute, the most Lines allows, so no model was called and it cost nothing: ask again in 21 seconds.");
  assert.match(stoppedWhy(1), /in 1 second\.$/);
});
