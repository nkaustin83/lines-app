// A question to the database is given up after 10 seconds, and what gave no answer is asked nothing more: whoever asks next has a new
// connection. The pool is Lines' own, as production has it, and the database is a real Postgres in memory, behind a gate that can fall silent:
// a connection stands, takes what it is sent, and never answers. The clock is the test's own, so nothing here waits those seconds.
import assert from "node:assert/strict";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { test, type TestContext } from "node:test";

import type { BriefRecord, CallLogEntry, LabeledCase, Ticket } from "@eve-lines/lane";

import "./agent-imports.ts";
import { settled } from "./clock.ts";
import { neonHere, type Mood } from "./neon-here.ts";

import { gaveNoAnswer } from "../../../apps/workbench/server/no-answer.ts";
// @ts-expect-error A script, with no types of its own.
const { postgresHere, WHO } = await import("../scripts/postgres-here.mjs");
const { connectTo, openKeep, thePool } = await import("../agent/lib/store.ts");

const LIMIT = "Query read timeout";

/** A pool, and a gate before its database. A connection that sends any of these words is silent from then on. */
async function gated(t: TestContext) {
  const here = await postgresHere();
  const lines = new Set<Socket>();
  const gate = { url: "", opened: 0, stands: () => lines.size, silentAt: null as string | null, heard: async (words: string) => { while (!sent.some((one) => one.includes(words))) await new Promise((soon) => setImmediate(soon)); } };
  const sent: string[] = [];
  const server = createServer((line) => {
    gate.opened += 1;
    lines.add(line);
    let silent = false;
    const on = connect(Number(new URL(here.url).port), "127.0.0.1");
    on.on("error", () => {}).on("data", (data) => void (silent || line.write(data)));
    line.on("error", () => {}).on("close", () => { lines.delete(line); on.destroy(); });
    line.on("data", (data) => {
      sent.push(data.toString("latin1"));
      silent ||= gate.silentAt !== null && data.includes(gate.silentAt);
      if (!silent) on.write(data);
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  gate.url = `postgres://${WHO}@127.0.0.1:${(server.address() as AddressInfo).port}/postgres`;
  const pool = thePool({ VERCEL_ENV: "production", DATABASE_URL: gate.url });
  t.after(async () => {
    t.mock.timers.reset();
    void pool.end();
    for (const line of lines) line.destroy();
    server.close();
    await here.close();
  });
  return { gate, pool };
}
/** What became of a question, as it stands now. */
function watched(asked: Promise<unknown>) {
  const it = { is: "waiting" };
  const over = asked.then(() => void (it.is = "answered"), (error: Error) => void (it.is = gaveNoAnswer(error) ? error.message : `not known as a silence: ${error.message}`));
  return { it, over };
}

test("a question that gets no answer is given up after 10 seconds, and the next has a new connection and an answer", async (t) => {
  const { gate, pool } = await gated(t);
  await pool.query("select 1");
  assert.equal(gate.opened, 1);
  gate.silentAt = "the silent one";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { it, over } = watched(pool.query("select 'the silent one'"));
  await gate.heard("the silent one");
  t.mock.timers.tick(9_999);
  await settled();
  assert.equal(it.is, "waiting");
  t.mock.timers.tick(1);
  await settled();
  assert.equal(it.is, LIMIT);
  await over;
  assert.deepEqual((await pool.query("select 2 as two")).rows, [{ two: 2 }]);
  assert.equal(gate.opened, 2);
});

test("as Better Auth asks, on a connection it holds: what comes after the silence is refused at once with the same words, and the connection is not given to anyone else", async (t) => {
  const { gate, pool } = await gated(t);
  // As its driver, kysely, does it: BEGIN, a question, ROLLBACK once that fails, and a release that says nothing of the failure.
  const client = await pool.connect();
  await client.query("BEGIN");
  gate.silentAt = "the silent one";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const question = watched(client.query("select 'the silent one'"));
  await gate.heard("the silent one");
  t.mock.timers.tick(10_000);
  await settled();
  assert.equal(question.it.is, LIMIT);
  // The clock stands still from here: nothing more is waited for.
  const rollback = watched(client.query("ROLLBACK"));
  await settled();
  assert.equal(rollback.it.is, LIMIT, "its own driver throws this one in place of the first");
  client.release();
  assert.deepEqual((await pool.query("select 2 as two")).rows, [{ two: 2 }]);
  assert.deepEqual([gate.opened, gate.stands()], [2, 1], "a new connection, and the silent one is let go");
});

test("a question that fails is no silence: its connection is kept, and asked again", async (t) => {
  const { gate, pool } = await gated(t);
  const client = await pool.connect();
  await assert.rejects(client.query("select * from not_there"), /not_there/);
  assert.deepEqual((await client.query("select 1 as one")).rows, [{ one: 1 }]);
  client.release();
  assert.deepEqual((await pool.query("select 2 as two")).rows, [{ two: 2 }]);
  assert.equal(gate.opened, 1);
});

test("making the tables may take longer: the lock a second fresh copy waits on is given 60 seconds, and what waited on it then fails with that same error", async (t) => {
  t.mock.method(console, "error", () => {});
  const { gate, pool } = await gated(t);
  gate.silentAt = "pg_advisory_xact_lock";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { it } = watched(pool.query("select 1"));
  await gate.heard("pg_advisory_xact_lock");
  t.mock.timers.tick(59_999);
  await settled();
  assert.equal(it.is, "waiting");
  t.mock.timers.tick(1);
  await settled();
  assert.equal(it.is, LIMIT);
  assert.equal(gate.opened, 1);
  gate.silentAt = null;
  assert.deepEqual((await pool.query("select 2 as two")).rows, [{ two: 2 }]);
  assert.deepEqual([gate.opened, gate.stands()], [2, 1], "a new connection, and the silent one is let go");
});

/** Neon, asked over HTTP, with its tables made. */
async function neon(t: TestContext) {
  const here = await neonHere(t);
  const sql = await connectTo(here.url);
  here.sent.length = 0;
  t.after(() => t.mock.timers.reset());
  return { here, sql };
}

test("Neon, over HTTP: a question that gets no answer is given up after 10 seconds, its call is let go, and the next is asked", async (t) => {
  const { here, sql } = await neon(t);
  for (const mood of ["silent", "lost", "begun"] as const) {
    here.mood = () => mood;
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { it } = watched(sql.query("select 1"));
    await settled();
    t.mock.timers.tick(9_999);
    await settled();
    assert.equal(it.is, "waiting", mood);
    t.mock.timers.tick(1);
    await settled();
    assert.equal(it.is, "The database gave no answer.", mood);
    t.mock.timers.reset();
  }
  here.mood = () => "answers";
  assert.deepEqual((await sql.query("select 2 as two")).rows, [{ two: 2 }]);
});

test("Neon, over HTTP: one that could not be reached, or whose front door fails, gave no answer; one that says what is wrong did", async (t) => {
  const { here, sql } = await neon(t);
  for (const mood of ["unreached", "down"] as const) {
    here.mood = () => mood;
    await assert.rejects(sql.query("select 1"), (error: Error) => gaveNoAnswer(error) && error.message === "The database gave no answer.", mood);
  }
  here.mood = () => "answers";
  await assert.rejects(sql.query("select * from not_there"), (error: Error) => !gaveNoAnswer(error) && /not_there/.test(error.message));
});

test("Neon, over HTTP: the tables' one call may take 60 seconds, and what waited on it fails with it, and asks nothing more", async (t) => {
  t.mock.method(console, "error", () => {});
  const here = await neonHere(t);
  here.mood = (text) => (text.includes("pg_advisory_xact_lock") ? "silent" : "answers");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => t.mock.timers.reset());
  const url = here.url.replace("made-up.us", "made-up-2.us");
  const { it } = watched(connectTo(url));
  await settled();
  t.mock.timers.tick(59_999);
  await settled();
  assert.equal(it.is, "waiting");
  t.mock.timers.tick(1);
  await settled();
  assert.equal(it.is, "The database gave no answer.");
  assert.equal(here.sent.length, 2, "whether they are there, and the one call that makes them");
});

const HERE = { VERCEL_ENV: "production" };
const a = { decisionId: `dec_${"0".repeat(24)}`, rule: "type", subject: "made-up/sandbox#1", modelId: "made-up/model-1" };
const TICKET: Ticket = { ...a, id: `tkt_${"0".repeat(24)}`, pick: "bug", rank: 0, probability: 0.93, confidence: null, band: "sure", floor: false, undo: true, outsideEffect: false, createdAt: "2026-12-24T00:00:00.000Z", state: "open" };
const CALL: CallLogEntry = { at: "2026-12-24T00:00:00.000Z", rule: "type", requestedModel: a.modelId, answeredModel: null, inputTokens: 1, outputTokens: 0, costUsd: 0.0001, ms: 1, zeroDataRetention: true, outcome: "missing" };
const BRIEF: BriefRecord = { at: "2026-12-24T14:00:00.000Z", repo: "made-up/sandbox", cards: [{ rule: "type", subject: a.subject, decisionId: a.decisionId }], waiting: 0 };
const CASE: LabeledCase = { ...a, at: "2026-12-24T15:00:00.000Z", how: "undo", label: null, not: "bug", by: "slack:T0:U0" };

test("Neon, over HTTP: every write the Brief, a tap and a visitor's try make, sent again after its answer was lost: which come out the same, and which are then there twice", async (t) => {
  const here = await neonHere(t);
  const { store, tries } = await openKeep({ ...HERE, DATABASE_URL: here.url.replace("made-up.us", "made-up-3.us") });
  t.after(() => t.mock.timers.reset());
  /** The same write twice: the first is done, and no one hears of it. */
  async function twice(write: () => unknown): Promise<void> {
    let first = true;
    here.mood = (): Mood => (first ? ((first = false), "lost") : "answers");
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { it } = watched(Promise.resolve(write()));
    while (it.is === "waiting") { await settled(); t.mock.timers.tick(10_000); }
    t.mock.timers.reset();
    assert.equal(it.is, "The database gave no answer.");
    await write();
  }
  const applied: Ticket = { ...TICKET, state: "applied", appliedBy: "slack:T0:U0", appliedAt: "2026-12-24T15:00:00.000Z" };
  await store.put(TICKET);
  // Safe: a ticket is written whole, by its id.
  await twice(() => store.put(applied));
  assert.deepEqual(await store.list(), [applied]);
  // Safe: a person's answer on a card is written where it is not there yet.
  await twice(() => store.saveCase(CASE));
  assert.deepEqual(await store.labeledCases(), [CASE]);
  // Not safe: each is a new row, or one more in a count. So nothing here ever sends one again by itself.
  await twice(() => store.logCall(CALL));
  assert.equal((await store.calls()).length, 2, "a call would be counted twice against the day's cap");
  let hour = 0;
  await twice(async () => void (hour = await tries.count("a-visitor", "2026-12-24T15")));
  assert.equal(hour, 2, "one try would be counted as two");
  await twice(() => store.saveBrief(BRIEF));
  assert.equal((await store.briefs()).length, 2, "so a Brief is looked for before it is sent again: post.ts");
});
