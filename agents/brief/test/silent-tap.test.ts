// A press on a card of the Brief while the database is silent, or slow: the person is told, within 20 seconds, that it may not be kept and to press
// again, and pressing again ends in the right state, wherever the first press was cut off. The pool and the store are Lines' own, as
// production has them, on a real Postgres in memory behind a gate that can fall silent, or lose an answer after the work was done. GitHub is
// a made-up one, in place of fetch, so nothing here leaves this machine. The clock is the test's own.
import assert from "node:assert/strict";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { test, type TestContext } from "node:test";

import type { LabeledCase, Ticket } from "@eve-lines/lane";

import "./agent-imports.ts";
import { seconds } from "./clock.ts";

import { gaveNoAnswer } from "../../../apps/workbench/server/no-answer.ts";
import { forgetSettings } from "../../../apps/workbench/server/settings.ts";
// @ts-expect-error A script, with no types of its own.
const { postgresHere, WHO } = await import("../scripts/postgres-here.mjs");

for (const name of Object.keys(process.env)) if (/^(LINES_(?!SPIKE)|BETTER_AUTH_|DATABASE_URL|VERCEL|GITHUB_|SLACK_)/.test(name)) delete process.env[name];
const OWNER = "slack:T0LINES:U0NATE";
const SET = { LINES_OWNER: OWNER, LINES_REPO: "made-up/sandbox", LINES_BRIEF_CHANNEL: "C0BRIEFLINES", SLACK_BOT_TOKEN: "made-up", SLACK_SIGNING_SECRET: "made-up", GITHUB_SANDBOX_TOKEN: "made-up", BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough" };
Object.assign(process.env, SET);
// The rules here are the made-up ones a spike runs, taken as the files load. The database is opened in production alone.
const { callGitHub, linesEnvFresh, settingsNow } = await import("../agent/lib/outside.ts");
const { openKeep, thePool, useKeep } = await import("../agent/lib/store.ts");
const { answerTap } = await import("../agent/lib/tap.ts");
delete process.env["LINES_SPIKE"];
process.env["VERCEL_ENV"] = "production";

const UNKEPT = "Lines could not reach its database, so your press may not be kept. Press again in a minute.";
const UNFINISHED = "That did not finish. Tap again to finish it.";
const UNDRAWN = "Your press was kept, but Lines could not reach its database to draw the card again. Press again in a minute to see it.";
const TICKETS = /INSERT INTO lines_tickets/;
const CASES = /INSERT INTO lines_cases/;

type Mood = "answers" | "silent" | "lost";
const decisionId = `dec_${"a".repeat(24)}`;
const ticket = (rank: number, pick: string, more: Partial<Ticket> = {}): Ticket => ({
  id: `tkt_${String(rank + 1).repeat(24)}`, decisionId, rule: "type", subject: "made-up/sandbox#7", modelId: "made-up/model-1", pick, rank, probability: 0.5, confidence: null, band: "likely",
  floor: false, undo: true, outsideEffect: false, createdAt: "2026-12-24T14:00:00.000Z", state: "open", ...more,
});
const ASKED = [ticket(0, "bug"), ticket(1, "enhancement")];
const FILED = [ticket(0, "bug", { band: "sure", state: "applied", appliedBy: "lines:type", appliedAt: "2026-12-24T14:00:01.000Z" }), ticket(1, "enhancement", { state: "superseded" })];

/** A database behind a gate, a made-up GitHub with one issue, and a Slack that keeps what it is told. */
async function lines(t: TestContext, { open = true, labels = [] as string[], tickets = ASKED } = {}) {
  const here = await postgresHere();
  const through = new Set<Socket>();
  /** `late` is how many seconds the answer to what was asked takes. */
  const gate = { mood: (_words: string): Mood => "answers", late: (_words: string): number => 0 };
  const server = createServer((line) => {
    through.add(line);
    let mood: Mood = "answers";
    let late = 0;
    const on = connect(Number(new URL(here.url).port), "127.0.0.1");
    on.on("error", () => {}).on("data", (data) => void (mood !== "answers" || (late ? setTimeout(() => line.destroyed || line.write(data), late * 1000) : line.write(data))));
    line.on("error", () => {}).on("close", () => { through.delete(line); on.destroy(); });
    line.on("data", (data) => {
      if (mood === "answers") mood = gate.mood(data.toString("latin1"));
      late = gate.late(data.toString("latin1"));
      if (mood !== "silent") on.write(data);
    });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  process.env["DATABASE_URL"] = `postgres://${WHO}@127.0.0.1:${(server.address() as AddressInfo).port}/postgres`;
  const pool = thePool();
  t.after(async () => {
    t.mock.timers.reset();
    void pool.end();
    for (const line of through) line.destroy();
    server.close();
    await here.close();
    Object.assign(process.env, SET);
  });

  const github = { labels, asked: [] as string[], unreached: false, late: 0 };
  t.mock.method(globalThis, "fetch", async (input: string, init?: { method?: string; body?: string }) => {
    const { pathname } = new URL(input);
    const method = init?.method ?? "GET";
    github.asked.push(`${method} ${pathname.replace("/repos/made-up/sandbox/issues/7", "")}`);
    if (github.late && method !== "GET") await new Promise((soon) => setTimeout(soon, github.late * 1000));
    if (github.unreached) throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }) });
    if (method === "POST") github.labels = [...new Set([...github.labels, ...(JSON.parse(init!.body!) as { labels: string[] }).labels])];
    if (method === "DELETE") {
      const label = pathname.split("/").at(-1)!;
      if (!github.labels.includes(label)) return new Response("{}", { status: 404 });
      github.labels = github.labels.filter((one) => one !== label);
    }
    return Response.json({ number: 7, title: "A made-up issue", body: "", labels: github.labels.map((name) => ({ name })) });
  });
  const said: string[] = [];
  for (const at of ["error", "log", "warn"] as const) t.mock.method(console, at, (...words: unknown[]) => void said.push(words.map(String).join(" ")));

  type Call = { operation: string; body: any; at: number };
  const calls: Call[] = [];
  /** What was said and drawn, each with how many seconds after its press. */
  const hearing = (of: Call[]) => of.map((c): [string, number] => [c.operation === "chat.update" ? "drawn" : c.body.text, c.at]);
  /** As the channel has it: the settings are read for the signature, then for the owner, then for the token of each call to Slack. */
  const tap = async (actionId: string, value: string, principalId = OWNER) => {
    const came = Date.now();
    const own: Call[] = [];
    await linesEnvFresh("SLACK_SIGNING_SECRET");
    const request = async (operation: string, body: Record<string, unknown>) => {
      await linesEnvFresh("SLACK_BOT_TOKEN");
      own.push({ operation, body, at: (Date.now() - came) / 1000 });
      calls.push(own.at(-1)!);
      return { ok: true };
    };
    await answerTap({ actionId, value, messageTs: "1.2", userId: "U0NATE", principalId, came }, { channelId: "C0BRIEFLINES", request });
    return hearing(own);
  };
  const press = async (actionId: string, value: string, principalId?: string) => ((calls.length = 0), await tap(actionId, value, principalId));
  const heard = () => hearing(calls);
  const told = () => calls.filter((c) => c.operation === "chat.postEphemeral").map((c) => c.body.text as string);
  const drawn = () => calls.filter((c) => c.operation === "chat.update").length;
  forgetSettings();
  if (!open) return { gate, github, press, tap, heard, told, drawn, said, store: null as never };
  const keep = await openKeep(process.env);
  useKeep(keep);
  await keep.store.put(...tickets);
  await keep.store.saveBrief({ at: "2026-12-24T14:00:02.000Z", repo: "made-up/sandbox", cards: [{ rule: "type", subject: "made-up/sandbox#7", decisionId }], waiting: 0 });
  await linesEnvFresh("LINES_OWNER");
  return { gate, github, press, tap, heard, told, drawn, said, store: keep.store };
}

// First in this file, while no store was ever opened here.
test("a fresh copy, and a database that is silent: the person is told within 20 seconds, once, and nothing is done", async (t) => {
  const { gate, github, press, told, drawn } = await lines(t, { open: false });
  gate.mood = () => "silent";
  const waited = await seconds(t, () => press("lines:apply:0", ASKED[0]!.id));
  assert.deepEqual([told(), drawn(), github.asked], [[UNKEPT], 0, []]);
  // The keys are set on Vercel here, so the press goes on after 5 seconds of the settings, and the tables' own 10 are over 5 later.
  assert.equal(waited, 10);
});

test("a fresh copy that could not read who its owner is says that, and not that none is set", async (t) => {
  const { gate, press, told } = await lines(t, { open: false });
  delete process.env["LINES_OWNER"];
  gate.mood = () => "silent";
  const waited = await seconds(t, () => press("lines:apply:0", ASKED[0]!.id));
  assert.deepEqual(told(), [UNKEPT]);
  assert.ok(waited <= 20, `${waited} seconds`);
});

// Read a moment ago, the silence is met at the press's own question. Read 25 seconds ago, they are old by the time the person is told.
for (const [when, later, takes] of [["a moment ago", 0, 10], ["25 seconds ago", 25, 10], ["a minute ago", 60, 15]] as const) {
  test(`a copy that read its settings ${when}: the person is told after ${takes} seconds, and nothing is done`, async (t) => {
    const { gate, github, press, told, drawn, said, store } = await lines(t);
    gate.mood = () => "silent";
    const waited = await seconds(t, () => press("lines:apply:0", ASKED[0]!.id), later);
    assert.deepEqual([told(), drawn(), github.asked], [[UNKEPT], 0, []]);
    assert.equal(waited, takes);
    assert.deepEqual(said.filter((line) => /tap|press/i.test(line)), ["A press was not kept: the database gave no answer."]);
    gate.mood = () => "answers";
    assert.deepEqual(await store.list(), ASKED);
  });
}

test("the database is back a moment after a silence: a press is done at once, and the morning asks for its settings again", async (t) => {
  const { gate, press, told, drawn, github } = await lines(t);
  gate.mood = () => "silent";
  await seconds(t, async () => {
    await press("lines:apply:0", ASKED[0]!.id);
    assert.deepEqual(told(), [UNKEPT]);
    gate.mood = () => "answers";
    const from = Date.now();
    await press("lines:apply:0", ASKED[0]!.id);
    assert.equal(Date.now(), from);
    assert.equal((await settingsNow()).read, true);
  }, 60);
  assert.deepEqual([told(), drawn(), github.labels], [[], 1, ["bug"]]);
});

const none = `none:${decisionId}`;
const kept = (how: LabeledCase["how"], label: string | null, not: string | null) => ({ how, rule: "type", subject: "made-up/sandbox#7", label, not, decisionId, modelId: "made-up/model-1", by: OWNER });
const PRESSES = [
  { what: "Undo", action: "lines:undo", value: FILED[0]!.id, tickets: FILED, labels: ["bug"], after: [], states: ["undone", "superseded"], cases: kept("undo", null, "bug"), third: "This ticket is undone." },
  { what: "another option", action: "lines:pick", value: ASKED[1]!.id, tickets: ASKED, labels: [], after: ["enhancement"], states: ["superseded", "applied"], cases: kept("not-this", "enhancement", "bug"), third: "This ticket is applied." },
  { what: "a pick on a card that asked", action: "lines:apply:0", value: ASKED[0]!.id, tickets: ASKED.map((one) => ({ ...one, band: "unsure" as const })), labels: [], after: ["bug"], states: ["applied", "superseded"], cases: kept("short-list", "bug", null), third: "This ticket is applied." },
  { what: "Leave it as it is", action: "lines:pick", value: none, tickets: ASKED, labels: [], after: [], states: ["superseded", "superseded"], cases: kept("not-this", null, "bug"), third: "This card is already answered." },
];
const CUTS = [
  { where: "before its ticket was saved", at: TICKETS, mood: "silent" },
  { where: "as its ticket was saved, and the answer was lost", at: TICKETS, mood: "lost" },
  { where: "after its ticket was saved, and before its case was", at: CASES, mood: "silent" },
  { where: "as its case was saved, and the answer was lost", at: CASES, mood: "lost" },
] as const;
for (const { what, action, value, tickets, labels, after, states, cases, third } of PRESSES) {
  for (const { where, at, mood } of CUTS) {
    test(`${what}, cut off ${where}: the person is told, and pressing again ends in the right state, with one case`, async (t) => {
      const { gate, github, press, told, drawn, store } = await lines(t, { tickets, labels: [...labels] });
      let silent = false;
      gate.mood = (words) => (silent ? "silent" : at.test(words) ? ((silent = true), mood) : "answers");
      const waited = await seconds(t, () => press(action, value));
      assert.deepEqual([told(), drawn()], [[UNKEPT], 0]);
      assert.ok(waited <= 20, `${waited} seconds`);

      gate.mood = () => "answers";
      const stands = async () => ({ labels: github.labels, states: (await store.list()).toSorted((a, b) => a.rank - b.rank).map((one) => one.state), cases: (await store.labeledCases()).map(({ at: _at, ...one }) => one) });
      await press(action, value);
      assert.deepEqual(await stands(), { labels: after, states, cases: [cases] });
      assert.equal(drawn(), 1);
      await press(action, value);
      assert.deepEqual([told(), await stands()], [[third], { labels: after, states, cases: [cases] }], "one more press changes nothing");
    });
  }
}

test("a plain yes whose answer was lost: pressing again draws the card as it stands, and keeps no case", async (t) => {
  const { gate, github, press, told, drawn, store } = await lines(t);
  let silent = false;
  gate.mood = (words) => (silent ? "silent" : TICKETS.test(words) ? ((silent = true), "lost") : "answers");
  await seconds(t, () => press("lines:apply:0", ASKED[0]!.id));
  assert.deepEqual(told(), [UNKEPT]);
  gate.mood = () => "answers";
  await press("lines:apply:0", ASKED[0]!.id);
  assert.deepEqual([told(), drawn(), github.labels, (await store.labeledCases()).length], [["This ticket is applied."], 1, ["bug"], 0]);
});

test("a press that was kept, and then the silence: the person is told that it was kept, and that the card could not be drawn", async (t) => {
  const { gate, press, told, drawn, store } = await lines(t);
  let silent = false;
  gate.mood = (words) => ((silent ||= /FROM lines_briefs/.test(words)) ? "silent" : "answers");
  const waited = await seconds(t, () => press("lines:apply:0", ASKED[0]!.id));
  assert.deepEqual([told(), drawn()], [[UNDRAWN], 0]);
  assert.ok(waited <= 20, `${waited} seconds`);
  gate.mood = () => "answers";
  assert.equal((await store.get(ASKED[0]!.id))?.state, "applied");
});

// Slow, and never silent: each question is answered in its 10 seconds, so no limit but the press's own holds it.
const BY_ID = "FROM lines_tickets WHERE id";
const SAVED = "INSERT INTO lines_tickets";
const BRIEF = "FROM lines_briefs";
const SETTINGS = "lines_settings";
/** Later than any silence of a test before it, with settings read `old` seconds ago, and each question that holds these words taking so long. */
async function slowly(t: TestContext, gate: { late: (words: string) => number }, late: Record<string, number>, asked: () => Promise<unknown>, old = 0) {
  await seconds(t, async () => {
    await settingsNow();
    await new Promise((soon) => setTimeout(soon, old * 1000));
    gate.late = (words) => Object.entries(late).find(([some]) => words.includes(some))?.[1] ?? 0;
    await asked();
    gate.late = () => 0;
  }, 300);
}
for (const { when, late, hears } of [
  { when: "done and drawn a second before its time ends: the card is all that is said", late: { [SAVED]: 9, [BRIEF]: 8, [BY_ID]: 1 }, hears: [["drawn", 19]] },
  { when: "kept before its time ends, and drawn a second after it: the person is told that it was kept, and then the card is drawn", late: { [SAVED]: 9, [BRIEF]: 8, [BY_ID]: 2 }, hears: [[UNDRAWN, 20], ["drawn", 21]] },
  { when: "still at work as its time ends: the person is told that it may not be kept, and then the card is drawn", late: { [SAVED]: 9, [BRIEF]: 0, [BY_ID]: 6 }, hears: [[UNKEPT, 20], ["drawn", 21]] },
]) {
  test(`a slow database, and a press that is ${when}`, async (t) => {
    const { gate, press, heard, github, store } = await lines(t);
    await slowly(t, gate, late, () => press("lines:apply:0", ASKED[0]!.id));
    assert.deepEqual(heard(), hears);
    assert.deepEqual([github.labels, (await store.list()).map((one) => one.state)], [["bug"], ["applied", "superseded"]]);
  });
}

test("a slow database, and a press that comes to nothing: what it says late is not said over the first words", async (t) => {
  const { gate, github, press, heard, said } = await lines(t);
  github.unreached = true;
  await slowly(t, gate, { [BY_ID]: 9, "FROM lines_tickets ORDER BY": 9 }, () => press("lines:apply:0", ASKED[0]!.id));
  assert.deepEqual(heard().map(([what]) => what), [UNKEPT, "drawn"]);
  assert.equal(heard()[0]![1], 20);
  assert.deepEqual(said.filter((line) => /tap|press/i.test(line)), ["A press took longer than a person waits. It goes on.", "A tap failed: GitHubError: GitHub could not be reached."]);
});

// At 29 seconds they are old by the time the person is told, and Slack's token is one of them. At 31 they are read again first.
for (const [when, old] of [["just before the press", 0], ["29 seconds before it", 29], ["31 seconds before it", 31]] as const) {
  test(`a slow database, and settings that were read ${when}: the person is told 20 seconds after the press reached Lines`, async (t) => {
    const { gate, press, heard } = await lines(t);
    await slowly(t, gate, { [SETTINGS]: 9, lines_tickets: 9 }, () => press("lines:apply:0", ASKED[0]!.id), old);
    assert.deepEqual(heard()[0], [UNKEPT, 20]);
  });
}

test("settings that take longer to read than a person waits: the press goes on after 5 seconds with those known, and the morning's own reading is waited for", async (t) => {
  const { gate, github, press, heard, store } = await lines(t);
  // With no secret on Vercel, it is four questions, one after another, and 36 seconds.
  delete process.env["BETTER_AUTH_SECRET"];
  let after: unknown;
  await slowly(t, gate, { [SETTINGS]: 9 }, async () => {
    const from = Date.now();
    await press("lines:apply:0", ASKED[0]!.id);
    assert.deepEqual(heard(), [["drawn", 5]]);
    after = [(await settingsNow()).read, (Date.now() - from) / 1000];
  }, 31);
  assert.deepEqual([github.labels, (await store.get(ASKED[0]!.id))?.state], [["bug"], "applied"]);
  assert.deepEqual(after, [true, 5 + 36]);
});

test("a press by another person, and one that is refused, are told so once, however slow the database is after it", async (t) => {
  const { gate, press, heard } = await lines(t, { tickets: FILED });
  const late = { [BY_ID]: 4, [BRIEF]: 9, [SETTINGS]: 9 };
  await slowly(t, gate, late, () => press("lines:apply:0", FILED[0]!.id, "slack:T0LINES:U0OTHER"));
  assert.deepEqual(heard(), [["Only the owner of this Brief can apply its cards. Your tap changed nothing.", 0]]);
  await slowly(t, gate, late, () => press("lines:apply:1", FILED[1]!.id));
  assert.deepEqual(heard(), [["This ticket is superseded.", 8], ["drawn", 21]]);
});

test("a GitHub that takes longer than a person waits is not said as a silent database, and the card is drawn when it is done", async (t) => {
  const { gate, github, press, heard } = await lines(t);
  github.late = 30;
  await slowly(t, gate, {}, () => press("lines:apply:0", ASKED[0]!.id));
  assert.deepEqual(heard(), [[UNFINISHED, 20], ["drawn", 30]]);
});

for (const { what, action, value, tickets, labels, after, states, cases } of PRESSES) {
  for (const apart of [0, 7, 21]) {
    test(`${what}, pressed again ${apart} seconds later, while a slow database still has the first: nothing is done twice`, async (t) => {
      const { gate, github, tap, store } = await lines(t, { tickets, labels: [...labels] });
      let still = true;
      let both: [string, number][][] = [];
      await slowly(t, gate, { "": 5 }, async () => (both = await Promise.all([
        tap(action, value).finally(() => void (still = false)),
        new Promise((soon) => setTimeout(soon, apart * 1000)).then(() => (assert.ok(still, "the first is still at work"), tap(action, value))),
      ])));
      const stands = { labels: github.labels, states: (await store.list()).toSorted((a, b) => a.rank - b.rank).map((one) => one.state), cases: (await store.labeledCases()).map(({ at: _at, ...one }) => one) };
      assert.deepEqual(stands, { labels: after, states, cases: [cases] });
      for (const heard of both) {
        assert.deepEqual(heard.map(([what]) => what === "drawn"), [false, true], "told once, and then the card");
        assert.ok(heard[0]![1] <= 20, JSON.stringify(heard));
      }
    });
  }
}

test("a GitHub that cannot be reached is not said as a silent database", async (t) => {
  const { github, press, told, drawn } = await lines(t);
  github.unreached = true;
  await press("lines:apply:0", ASKED[0]!.id);
  assert.deepEqual([told(), drawn()], [["That did not finish. Tap again to finish it."], 1]);
  await assert.rejects(callGitHub("GET", "/repos/made-up/sandbox/issues/7"), (error: Error) => error.name === "GitHubError" && error.message === "GitHub could not be reached." && !gaveNoAnswer(error));
});

test("the key of Lines' own GitHub App, which the database keeps: a silent one is said as that, and never as a key that is not there", async (t) => {
  const { gate } = await lines(t);
  delete process.env["GITHUB_SANDBOX_TOKEN"];
  process.env["LINES_GITHUB_CLIENT_ID"] = "Iv23made";
  t.after(() => void delete process.env["LINES_GITHUB_CLIENT_ID"]);
  await assert.rejects(callGitHub("GET", "/repos/made-up/sandbox/issues/7"), { name: "OutsideRefusedError", message: /its key is not kept/ });
  gate.mood = () => "silent";
  let failed: unknown;
  assert.equal(await seconds(t, () => callGitHub("GET", "/repos/made-up/sandbox/issues/7").catch((error: unknown) => void (failed = error))), 10);
  assert.ok(gaveNoAnswer(failed), String(failed));
});
