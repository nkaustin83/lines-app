// The store's tests: one suite, run on the files and on Postgres, so the lane never knows which it has. The Postgres is
// PGlite, the real engine run inside Node: on this machine, with no account, no server, and no network. Planning's
// word, Dec 10. Everything here is made up.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { Experimental_DecisionMockModelV4 } from "ai/test";

import {
  apply,
  decide,
  makeTables,
  newDecisionId,
  newTicketId,
  PostgresStore,
  questionFingerprint,
  shutFileLines,
  TicketRefusedError,
  TicketStore,
  type BriefRecord,
  type CallLogEntry,
  type Job,
  type LabeledCase,
  type Line,
  type Sql,
  type Store,
  type Ticket,
} from "../src/index.ts";

/** A fresh store; the same one opened again, as another process would; and everything it holds, as text. */
interface Opened {
  readonly store: Store;
  readonly again: () => Store;
  readonly dump: () => Promise<string>;
}

const temp = () => mkdtempSync(join(tmpdir(), "lines-store-"));
const pg = await PGlite.create();
after(() => pg.close());
const TABLES = ["lines_tickets", "lines_calls", "lines_briefs", "lines_cases"];

const STORES: Record<string, () => Promise<Opened>> = {
  files: async () => {
    const dir = temp();
    return { store: new TicketStore(dir), again: () => new TicketStore(dir), dump: async () => readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n") };
  },
  Postgres: async () => {
    for (const table of TABLES) await pg.query(`DROP TABLE IF EXISTS ${table}`);
    await makeTables(pg);
    const dump = async () => JSON.stringify(await Promise.all(TABLES.map(async (table) => (await pg.query(`SELECT * FROM ${table}`)).rows)));
    return { store: new PostgresStore(pg), again: () => new PostgresStore(pg), dump };
  },
};

const ticket = (over: Partial<Ticket> = {}): Ticket => ({
  id: newTicketId(), decisionId: newDecisionId(), rule: "type", subject: "made-up/sandbox#1", pick: "bug", rank: 0, probability: 0.97, confidence: null, band: "sure", floor: false, undo: true, outsideEffect: false, modelId: "m/1",
  createdAt: "2026-12-10T08:00:00.000Z", state: "open", ...over,
});
const call = (over: Partial<CallLogEntry> = {}): CallLogEntry => ({ at: "2026-12-10T08:00:00.000Z", rule: "type", requestedModel: "m/1", answeredModel: "m/1", inputTokens: 598, outputTokens: null, costUsd: 0.000025116, ms: 406, zeroDataRetention: true, outcome: "answered", ...over });
const brief = (at: string, ...decisions: (string | null)[]): BriefRecord => ({ at, repo: "made-up/sandbox", cards: decisions.map((decisionId, i) => ({ rule: "type", subject: `made-up/sandbox#${i + 1}`, decisionId })), waiting: 0 });
const labeled = (over: Partial<LabeledCase> = {}): LabeledCase => ({ at: "2026-12-10T08:05:00.000Z", how: "undo", rule: "type", subject: "made-up/sandbox#1", label: null, not: "bug", decisionId: "dec_made_up", modelId: "m/1", by: "slack:T0MADEUP:U0MADEUP", ...over });

const job: Job = { id: "type", instructions: "Pick the one label.", options: { bug: "Broken.", enhancement: "New.", docs: "Docs." }, undo: true, outsideEffect: false, floor: "ask" };
const line: Line = {
  job: "type", model: "m/1", file: 0.9, call: 0.6, zeroDataRetention: true, signedBy: "test", signedAt: "2026-12-10T00:00:00.000Z",
  evidence: { model: "m/1", questionFingerprint: questionFingerprint(job), cases: 400, rightRate: 0.9, aboveCall: { cases: 300, right: 285 }, aboveFile: { cases: 120, right: 117 }, askedWith: [], report: "test", measuredAt: "2026-12-10T00:00:00.000Z" },
};
const model = () =>
  new Experimental_DecisionMockModelV4({
    provider: "m", modelId: "m/1", supportedQuestionTypes: ["choice"],
    doDecide: async () => ({ answers: { pick: { type: "choice", choice: "bug", probabilities: { bug: 0.95, enhancement: 0.03, docs: 0.02 } } }, usage: { inputTokens: 1, outputTokens: 0 }, warnings: [], response: { modelId: "m/1" } }),
  });

for (const [name, open] of Object.entries(STORES)) {
  test(`${name}: a ticket comes back as it was put, and another opening of the store reads it`, async () => {
    const { store, again } = await open();
    const t = ticket();
    await store.put(t);
    assert.deepEqual(await store.get(t.id), t);
    assert.deepEqual(await again().get(t.id), t);
    assert.equal(await store.get(newTicketId()), undefined, "one it never held");
  });

  test(`${name}: an id that is not a ticket's finds nothing, whatever it says`, async () => {
    const { store } = await open();
    const t = ticket();
    await store.put(t);
    for (const id of ["", "bug", "tkt_x", `${t.id}'`, "' OR '1'='1", `x'; DROP TABLE lines_tickets; --`]) assert.equal(await store.get(id), undefined, id);
    assert.equal((await store.list()).length, 1);
  });

  test(`${name}: tickets list in the order each was first written, and one put again keeps its place`, async () => {
    const { store } = await open();
    const [a, b, c] = [ticket({ pick: "a" }), ticket({ pick: "b" }), ticket({ pick: "c" })];
    await store.put(b!, a!);
    await store.put(c!);
    await store.put({ ...b!, state: "superseded" });
    assert.deepEqual((await store.list()).map((t) => [t.pick, t.state]), [["b", "superseded"], ["a", "open"], ["c", "open"]]);
  });

  test(`${name}: tickets go in all or none: one out of its shape, and nothing is written`, async () => {
    const { store } = await open();
    const bad = { ...ticket(), state: "gone" } as unknown as Ticket;
    await assert.rejects(async () => store.put(ticket(), bad));
    assert.deepEqual(await store.list(), []);
    await store.put();
    assert.deepEqual(await store.list(), [], "none is fine too");
  });

  test(`${name}: a ticket named twice in one put is written once, as it last reads`, async () => {
    const { store } = await open();
    const t = ticket();
    await store.put(t, { ...t, state: "superseded" });
    assert.deepEqual((await store.list()).map((x) => x.state), ["superseded"]);
  });

  test(`${name}: quotes, accents, and an emoji come back whole`, async () => {
    const { store } = await open();
    const odd = `o'brien "répo" \\ 東京 👍 $1 %s`;
    await store.saveCase(labeled({ label: odd, by: odd }));
    await store.logCall(call({ error: odd }));
    assert.deepEqual([(await store.labeledCases())[0]?.label, (await store.calls())[0]?.error], [odd, odd]);
  });

  test(`${name}: calls come back in order, with a cost too small to round`, async () => {
    const { store, again } = await open();
    await store.logCall(call());
    await store.logCall(call({ outcome: "error", costUsd: null, error: "GatewayError 401" }));
    assert.deepEqual(await again().calls(), [call(), call({ outcome: "error", costUsd: null, error: "GatewayError 401" })]);
  });

  test(`${name}: the calls since a time are those at it or after, in the order logged, whatever offset the time is in`, async () => {
    const { store, again } = await open();
    const ats = ["2026-12-10T05:59:59.999Z", "2026-12-10T06:00:00.000Z", "2026-12-10T18:30:00.000Z", "2026-12-09T23:00:00.000Z", "2026-12-11T06:00:00.000Z"];
    for (const at of ats) await store.logCall(call({ at }));
    const since = async (at: string) => (await again().callsSince(at)).map((c) => c.at);
    assert.deepEqual(await since("2026-12-10T06:00:00.000Z"), [ats[1], ats[2], ats[4]]);
    assert.deepEqual(await since("2026-12-10T00:00:00-06:00"), [ats[1], ats[2], ats[4]], "midnight in Chicago is the same time");
    assert.deepEqual(await since("2027-01-01T00:00:00Z"), []);
    assert.deepEqual(await since("2020-01-01T00:00:00Z"), ats);
    await assert.rejects(async () => store.callsSince("not a time"), /Invalid time/);
  });

  test(`${name}: a visitor's call is marked, and any other is not`, async () => {
    const { store } = await open();
    await store.logCall(call({ visitor: true }));
    await store.logCall(call());
    assert.deepEqual((await store.calls()).map((c) => c.visitor === true), [true, false]);
  });

  test(`${name}: every Brief lists, oldest first, and another opening of the store lists them too`, async () => {
    const { store, again } = await open();
    assert.deepEqual(await store.briefs(), []);
    const two = [brief("2026-12-10T08:00:00.000Z", "dec_a", null), brief("2026-12-11T08:00:00.000Z", "dec_b")];
    for (const b of two) await store.saveBrief(b);
    assert.deepEqual(await store.briefs(), two);
    assert.deepEqual(await again().briefs(), two);
  });

  test(`${name}: a tap finds the newest Brief that holds its card, and none that does not`, async () => {
    const { store } = await open();
    await store.saveBrief(brief("2026-12-10T08:00:00.000Z", "dec_a", null));
    await store.saveBrief(brief("2026-12-11T08:00:00.000Z", "dec_a", "dec_b"));
    await store.saveBrief(brief("2026-12-12T08:00:00.000Z", "dec_c"));
    assert.equal((await store.briefWith("dec_a"))?.at, "2026-12-11T08:00:00.000Z");
    assert.deepEqual(await store.briefWith("dec_c"), brief("2026-12-12T08:00:00.000Z", "dec_c"));
    for (const id of ["dec_z", "", "' OR '1'='1", "x'; DROP TABLE lines_briefs; --"]) assert.equal(await store.briefWith(id), undefined, id);
    assert.equal((await store.briefWith("dec_b"))?.cards.length, 2, "and it is all still there");
  });

  test(`${name}: labeled cases come back in order, with what was right or wrong`, async () => {
    const { store } = await open();
    assert.deepEqual(await store.labeledCases(), []);
    await store.saveCase(labeled());
    await store.saveCase(labeled({ how: "short-list", label: "docs", not: "bug" }));
    assert.deepEqual(await store.labeledCases(), [labeled(), labeled({ how: "short-list", label: "docs", not: "bug" })]);
  });

  test(`${name}: a decision is kept whole, then applied once, and its other options step aside`, async () => {
    const { store, again } = await open();
    const { tickets } = await decide({ job, subject: "made-up/sandbox#7", state: { title: "zebra crossing", body: "a heliotrope umbrella" }, model: model(), line, store });
    assert.deepEqual((await store.list()).map((t) => t.pick), ["bug", "enhancement", "docs"]);
    let effects = 0;
    const applied = await apply(again(), tickets[0]!.id, { kind: "app", id: "lines:morning-brief" }, () => void effects++);
    assert.equal(applied.state, "applied");
    assert.deepEqual((await store.list()).map((t) => t.state), ["applied", "superseded", "superseded"]);
    await assert.rejects(apply(store, tickets[0]!.id, { kind: "person", id: "p" }, () => void effects++), TicketRefusedError);
    await assert.rejects(apply(store, tickets[1]!.id, { kind: "person", id: "p" }, () => void effects++), TicketRefusedError);
    assert.equal(effects, 1);
  });

  test(`${name}: it holds no word of an issue, and no word a person wrote`, async () => {
    const { store, dump } = await open();
    await decide({ job, subject: "made-up/sandbox#7", state: { title: "zebra crossing", body: "a heliotrope umbrella" }, model: model(), line, store });
    const held = await dump();
    assert.match(held, /made-up\/sandbox#7/);
    assert.doesNotMatch(held, /zebra|crossing|heliotrope|umbrella|Pick the one label/);
  });

  test(`${name}: the undo guard reads it: 3 undos in the app's last 20 filings shut a file line`, async () => {
    const { store } = await open();
    const filed = Array.from({ length: 20 }, (_, i) => {
      const at = new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString();
      return ticket({ appliedBy: "lines:morning-brief", appliedAt: at, ...(i < 3 ? { state: "undone", undoneBy: "slack:T0MADEUP:U0MADEUP", undoneAt: at } : { state: "applied" }) });
    });
    await store.put(...filed.slice(0, 2), ...filed.slice(3));
    assert.deepEqual(shutFileLines(await store.list()), []);
    await store.put(filed[2]!);
    assert.deepEqual(shutFileLines(await store.list()), ["type"]);
  });

  test(`${name}: one rule's last filings say what every ticket says of the undo guard, on each history that could tell them apart`, async () => {
    // One letter a filing, oldest first, a minute apart: a the app's, kept; u the app's, undone; n a Flag's sure no; p a person's own, undone;
    // x another rule's, undone; o still open; s superseded.
    const minute = (i: number) => new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString();
    const told = (story: string, form?: "flag"): Ticket[] => [...story].map((is, i) => {
      const [at, done] = [minute(i), is === "u" || is === "p" || is === "x"];
      const who = is === "o" || is === "s" ? {} : { appliedBy: is === "p" ? "slack:T0MADEUP:U0MADEUP" : "lines:morning-brief", appliedAt: at };
      return ticket({ ...(form ? { form, pick: is === "n" ? "no" : "yes" } : {}), rule: is === "x" ? "area" : "type", ...who, ...(done ? { undoneBy: "slack:T0MADEUP:U0MADEUP", undoneAt: at } : {}), state: is === "o" ? "open" : is === "s" ? "superseded" : done ? "undone" : "applied" });
    });
    const a = (n: number) => "a".repeat(n);
    const stories: [string, Ticket[], string | undefined, number, boolean][] = [
      ["none", [], undefined, 0, false],
      ["fewer than 20, two undone", told("auaua"), undefined, 5, false],
      ["fewer than 20, three undone", told("uauau"), undefined, 5, true],
      ["more than 20, three undone among the last", told(`${a(15)}uuu${a(10)}`), undefined, 20, true],
      ["three undone, the oldest the 20th from the end", told(`${a(5)}u${a(17)}uu`), undefined, 20, true],
      ["three undone, the oldest the 21st from the end", told(`${a(5)}u${a(18)}uu`), undefined, 20, false],
      ["three undone, all before the last 20", told(`uuu${a(20)}`), undefined, 20, false],
      ["reopened in the middle, two undone since", told(`uuuaaauu${a(3)}`), minute(5), 5, false],
      ["reopened in the middle, three undone since", told(`uuuaaauuu${a(3)}`), minute(5), 6, true],
      ["reopened at the very time of an undone filing, which does not count", told("aaauuu"), minute(3), 2, false],
      ["reopened, in another zone's words", told("aaauuu"), "2026-12-09T18:02:00-06:00", 3, true],
      ["a reopen that is no time counts everything, as it does today", told("uuua"), "not a time", 4, true],
      ["thirty people's taps, other rules' filings and open cards after three undos", told(`uuu${"pxos".repeat(8)}`), undefined, 3, true],
      ["a Flag, thirty sure noes after three undone yeses", told(`uuu${"n".repeat(30)}`, "flag"), undefined, 3, true],
      ["a Flag, noes among them, three undone, the oldest the 21st yes from the end", told(`u${"an".repeat(18)}unun`, "flag"), undefined, 20, false],
      ["a Sort whose option is called no counts", told("uuu").map((t) => ({ ...t, pick: "no" })), undefined, 3, true],
      ["three undone and then 20 more, all at one time: the later written are the newer", told(`uuu${a(20)}`).map((t) => ({ ...t, appliedAt: minute(0) })), undefined, 20, false],
      ["written out of order", told(`uuu${a(20)}`).reverse(), undefined, 20, false],
      ["times as text would misplace: 00:00Z is before 00:00.500Z", [...told("uuu").map((t) => ({ ...t, appliedAt: "2026-12-10T00:00:00Z" })), ...told(a(20)).map((t) => ({ ...t, appliedAt: "2026-12-10T00:00:00.500Z" }))], undefined, 20, false],
    ];
    for (const [what, tickets, since, counted, shut] of stories) {
      const { store } = await open();
      await store.put(...tickets);
      const reopened: Record<string, string> = since === undefined ? {} : { type: since };
      const some = await store.lastFilings("type", { since });
      assert.equal(some.length, counted, what);
      assert.deepEqual([shutFileLines(some, reopened), shutFileLines(await store.list(), reopened).filter((r) => r === "type")], shut ? [["type"], ["type"]] : [[], []], what);
    }
  });

  test(`${name}: and on 300 made-up histories of three rules, whatever is in them`, async () => {
    // The same histories each run, so one that fails can be found again.
    let seed = 20261219;
    const to = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);
    let shut = 0;
    const { store } = await open();
    for (let round = 0; round < 300; round += 1) {
      const rule = `rule-${round}`;
      const often = 2 + to(12);
      const tickets = Array.from({ length: to(60) }, () => {
        const at = new Date(Date.UTC(2026, 11, 10, 0, 0, to(90))).toISOString();
        const state = (["applied", "undone", "open", "superseded"] as const)[to(often) === 0 ? 1 : to(8) === 0 ? 2 + to(2) : 0]!;
        const flag = round % 3 === 0;
        return ticket({ rule: to(5) === 0 ? `${rule}-other` : rule, pick: to(3) === 0 ? "no" : "yes", ...(flag ? { form: "flag" as const } : {}), state, ...(state === "applied" || state === "undone" ? { appliedBy: to(6) === 0 ? "slack:T0MADEUP:U0MADEUP" : "lines:morning-brief", appliedAt: at } : {}), ...(state === "undone" ? { undoneBy: "slack:T0MADEUP:U0MADEUP", undoneAt: at } : {}) });
      });
      await store.put(...tickets);
      const reopened: Record<string, string> = to(3) === 0 ? { [rule]: new Date(Date.UTC(2026, 11, 10, 0, 0, to(90))).toISOString() } : {};
      const [every, some] = [shutFileLines(tickets, reopened).filter((r) => r === rule), await store.lastFilings(rule, { since: reopened[rule] })];
      assert.ok(some.length <= 20);
      assert.deepEqual(shutFileLines(some, reopened), every, `round ${round}`);
      shut += every.length;
    }
    assert.ok(shut > 60 && shut < 240, `both answers come up often: shut in ${shut} of 300`);
  });
}

test("Postgres: making the tables twice changes nothing they hold", async () => {
  const { store } = await STORES.Postgres!();
  const t = ticket();
  await store.put(t);
  await makeTables(pg);
  assert.deepEqual(await store.list(), [t]);
});

test("Postgres: one day's calls are found by the index, not by reading every call, and come back the same without it", async () => {
  const { store } = await STORES.Postgres!();
  await pg.query(`INSERT INTO lines_calls (body) SELECT jsonb_build_object('at', to_char(timestamp '2026-01-01' + n * interval '10 minutes', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'rule', 'type') FROM generate_series(1, 20000) AS n`);
  await pg.query("ANALYZE lines_calls");
  const day = "2026-05-15T00:00:00.000Z";
  const found = await store.callsSince(day);
  assert.equal(found.length, 20000 - 134 * 144 + 1);
  let sent = "";
  const watching: Sql = { query: async (text, params) => ((sent = text), pg.query(text, params)) };
  await new PostgresStore(watching).callsSince(day);
  const plan = JSON.stringify((await pg.query(`EXPLAIN ${sent}`, [day])).rows);
  assert.match(plan, /lines_calls_at/, "the query reads the index");
  await pg.query("DROP INDEX lines_calls_at");
  assert.deepEqual(await store.callsSince(day), found, "and without it, the same calls");
});

test("Postgres: what it holds is there after the database stops and starts", async () => {
  const dir = join(temp(), "db");
  const t = ticket();
  const first = await PGlite.create(dir);
  await makeTables(first);
  await new PostgresStore(first).put(t);
  await first.close();
  assert.ok(existsSync(dir));
  const second = await PGlite.create(dir);
  assert.deepEqual(await new PostgresStore(second).get(t.id), t);
  await second.close();
});

test("planted: each write is one statement, so it lands whole on a client with no transactions", async () => {
  const sent: string[] = [];
  const counting: Sql = { query: async (text) => (sent.push(text), { rows: [] }) };
  const store = new PostgresStore(counting);
  await store.put(ticket(), ticket(), ticket());
  await store.logCall(call());
  await store.saveBrief(brief("2026-12-10T08:00:00.000Z", "dec_a"));
  await store.saveCase(labeled());
  assert.equal(sent.length, 4);
  for (const text of sent) assert.doesNotMatch(text, /made-up|tkt_|dec_/, "what is kept is sent beside the statement, never inside it");
});

test("planted: with the database down, nothing is applied and nothing looks done", async () => {
  const down: Sql = { query: async () => Promise.reject(new Error("the database is down")) };
  let effects = 0;
  await assert.rejects(apply(new PostgresStore(down), newTicketId(), { kind: "person", id: "p" }, () => void effects++), /down/);
  assert.equal(effects, 0, "a label goes on nothing it cannot read");
  await assert.rejects(decide({ job, subject: "made-up/sandbox#7", state: "x", model: null, line, store: new PostgresStore(down) }), /down/);
});

test("planted, Dec 16: a step Windows calls busy is done again, and one that stays busy still throws", async () => {
  const { whenFree } = await import("../src/tickets.ts");
  const busy = (code: string) => Object.assign(new Error(code), { code });
  let n = 0;
  assert.equal(whenFree(() => (++n <= 2 ? (() => { throw busy("EPERM"); })() : "done"), { waitMs: 1 }), "done", "it fails twice, then works");
  assert.equal(n, 3);
  let m = 0;
  assert.throws(() => whenFree(() => { m++; throw busy("EBUSY"); }, { tries: 4, waitMs: 1 }), /EBUSY/, "always busy: it throws as before");
  assert.equal(m, 4, "and only after every try");
  let k = 0;
  assert.throws(() => whenFree(() => { k++; throw busy("ENOENT"); }, { waitMs: 1 }), /ENOENT/);
  assert.equal(k, 1, "a missing file is not busy: it throws at once");
});
