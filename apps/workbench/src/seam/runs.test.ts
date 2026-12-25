import assert from "node:assert/strict";
import { test } from "node:test";

import type { ProgressEvent } from "@wxbase/contracts";

import { register } from "node:module";

import type { Race } from "../ruleset/race.ts";
import type { RaceProgress } from "../ruleset/race-track.tsx";
import { linesSeam } from "./lines-seam.ts";
import { type BriefToday, draftStep, runBook, yesStep } from "./runs.ts";

// The base's own contracts, as written: its source imports without extensions, so a resolve hook in this test alone tries ".ts".
register("data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.')&&!/\\.[a-z]+$/.test(s))return n(s+'.ts',c);throw e}}", import.meta.url);
const { isAddress, Output } = (await import(new URL("../../wxbase/packages/contracts/src/index.ts", import.meta.url).href)) as typeof import("@wxbase/contracts");

const T0 = Date.parse("2026-12-17T21:00:00.000Z");
const progress = (seq: number, back: number, failed = 0): RaceProgress => ({ calls: 40, back, spentUsd: 0, capUsd: 0.05, seq, at: T0 + seq * 250, from: T0, models: [{ id: "made-up/swift-1", calls: 40, back, right: back - failed, failed, spentUsd: 0, dropped: false }] });
const race = (p: RaceProgress, end: { why?: string | null; line?: boolean } | null = null): Race => ({
  id: "r1",
  rule: "type",
  by: "ana",
  startedAt: new Date(T0).toISOString(),
  endedAt: end ? new Date(T0 + 5000).toISOString() : null,
  why: end?.why ?? null,
  progress: p,
  run: end ? { models: [{ id: "made-up/swift-1", asked: p.back, failed: p.models[0]!.failed, right: p.models[0]!.right, rightRate: 0.9, lowestRate: 0.8, spentUsd: 0, line: end.line === false ? null : { call: 0.8, file: null }, why: end.line === false ? "No call answered." : null }], spentUsd: 0, capUsd: 0.05, stopped: null, cases: {} } : null,
});
/** A server that answers each read with the next state, then the last one again. */
const scripted = (states: readonly (readonly Race[])[]) => {
  let n = 0;
  return { races: async () => states[Math.min(n++, states.length - 1)]!, reads: () => n };
};

test("a race is a run: each new count back is one event, numbered from 0 with no gap, live, to its end; a late listener hears it all", async () => {
  const s = scripted([[race(progress(0, 0))], [race(progress(2, 10))], [race(progress(3, 10))], [race(progress(5, 30))], [race(progress(7, 40), { why: null })]]);
  const book = runBook({ mine: true, races: s.races, wait: async () => {} });
  const heard: ProgressEvent[] = [];
  await book.refresh();
  const stop = book.events("race:r1", (e) => heard.push(e));
  await book.refresh();
  stop();
  // The grid, 10, 30, the end: a read with no new count is no event.
  assert.deepEqual(heard.map((e) => [e.seq, e.stage, e.partial?.done]), [[0, "working", 0], [1, "working", 10], [2, "working", 30], [3, "done", 40]]);
  assert.equal(heard[3]!.says, "The race of type finished: 40 of 40 calls came back.");
  assert.deepEqual(book.run("race:r1"), { id: "race:r1", title: "Racing models on type.", stage: "done", trouble: { trouble: "none" } });
  const late: ProgressEvent[] = [];
  book.events("race:r1", (e) => late.push(e))();
  assert.deepEqual(late, heard);
  assert.deepEqual(book.going(), []);
});

test("a race's proposed lines are its output, and signing stays the typed press in Rules: no proposal, nothing signed", async () => {
  const book = runBook({ mine: true, races: async () => [race(progress(7, 40), { why: null })] });
  await book.refresh();
  const [out] = book.outputs("race:r1");
  assert.equal(out!.title, "made-up/swift-1's proposed lines for type");
  assert.equal(out!.finish.kind, "text");
  assert.match((out!.finish as { text: string }).text, /Nothing is signed\. To sign them, open type's race in Rules and type its name\.$/);
});

test("a race no call answered failed, and says why; its output says it proposes no lines, and why", async () => {
  const book = runBook({ mine: true, races: async () => [race(progress(1, 1, 1), { why: "No call answered.", line: false })] });
  await book.refresh();
  assert.equal(book.run("race:r1")!.stage, "failed");
  const events: ProgressEvent[] = [];
  book.events("race:r1", (e) => events.push(e))();
  assert.equal(events.at(-1)!.says, "The race of type ended: 1 of 40 calls came back. No call answered.");
  assert.deepEqual(book.outputs("race:r1").map((o) => [o.title, o.finish]), [["made-up/swift-1 proposes no lines for type", { kind: "empty", says: "No call answered." }]]);
});

test("a race going is in Current work until it ends, and the book reads the server only while one goes", async () => {
  const s = scripted([[race(progress(1, 5))], [race(progress(3, 20))], [race(progress(5, 40), { why: null })]]);
  let reads = 0;
  const seen: string[][] = [];
  const book = runBook({ mine: true, races: async () => (reads++, s.races()), wait: async () => void seen.push(book.going().map((r) => r.id)) });
  await book.refresh();
  assert.deepEqual(seen, [["race:r1"], ["race:r1"]]);
  assert.deepEqual(book.going(), []);
  const after = reads;
  await book.refresh();
  assert.equal(reads, after + 1, "one read when nothing goes, then it stops");
});

test("a read that fails changes nothing kept", async () => {
  let fail = false;
  const book = runBook({ mine: true, races: async () => (fail ? null : [race(progress(7, 40), { why: null })]) });
  await book.refresh();
  fail = true;
  await book.refresh();
  assert.equal(book.run("race:r1")!.stage, "done");
});

test("the morning Brief is a run that is done: what it filed and asked, and each card; with no time, it is no run", async () => {
  const b: BriefToday = { at: "2026-12-17T14:00:00.000Z", filed: 2, asked: 1, items: [{ subject: "vercel/eve#12", rule: "type", pick: "bug", filed: true }, { subject: "vercel/eve#13", rule: "type", pick: "enhancement", filed: false }, { subject: "vercel/eve#14", rule: "area", pick: null, filed: false }] };
  const book = runBook({ mine: true, brief: async () => b });
  await book.refresh();
  const [run] = book.runs();
  assert.deepEqual(run, { id: "brief:2026-12-17T14:00:00.000Z", title: "The morning Brief.", stage: "done", trouble: { trouble: "none" } });
  const events: ProgressEvent[] = [];
  book.events(run!.id, (e) => events.push(e))();
  assert.equal(events[0]!.says, "The morning Brief filed 2 cards and asked 1 question.");
  assert.deepEqual(
    book.outputs(run!.id).map((o) => [o.title, (o.finish as { text: string }).text]),
    [
      ["vercel/eve#12", "Filed by type: labeled bug."],
      ["vercel/eve#13", "type suggested enhancement, and asked you."],
      ["vercel/eve#14", "area asked you."],
    ],
  );
  const none = runBook({ mine: true, brief: async () => ({ ...b, at: null }) });
  await none.refresh();
  assert.deepEqual(none.runs(), []);
});

test("an eve draft is a run of this page: the rule as eve wrote it, a draft until the owner converts it", () => {
  const book = runBook({ mine: true });
  const heard: string[] = [];
  book.watch(() => heard.push("changed"));
  book.note(draftStep(1, { id: "stale", question: "Is this issue stale?", options: [{ id: "stale", sentence: "It is stale." }, { id: "fresh", sentence: "It is not." }] }, false, false, "2026-12-17T22:00:00.000Z"));
  const [run] = book.runs();
  assert.deepEqual([run!.title, run!.stage, heard], ["eve drafted stale.", "done", ["changed"]]);
  const events: ProgressEvent[] = [];
  book.events(run!.id, (e) => events.push(e))();
  assert.equal(events[0]!.says, "eve drafted stale. It is in Rules, a draft, and nothing changes until the owner presses Convert.");
  assert.equal((book.outputs(run!.id)[0]!.finish as { text: string }).text, "A Sort.\nIs this issue stale?\nstale: It is stale.\nfresh: It is not.");
});

test("a yes that becomes a pull request: its output links the pull request; a yes by commit links the commit, and one with no web address says so", () => {
  const book = runBook({ mine: true });
  const pull = ["https://github.com", "ana", "rules", "pull", "7"].join("/");
  book.note(yesStep(1, "stale", "Your press for stale is in a pull request.", { url: pull, via: "pr" }, "2026-12-17T22:00:00.000Z"));
  const [run] = book.runs();
  assert.equal(run!.title, "Your yes on stale, as a pull request.");
  const [out] = book.outputs(run!.id);
  assert.deepEqual([out!.title, Output.parse(out).finish], ["The pull request", { kind: "link", label: "The pull request on GitHub", address: pull }]);
  assert.ok(isAddress(pull), "the base draws it as a link");
  book.note(yesStep(2, "stale", "stale is in Rules, accepted.", { url: null, via: "commit" }));
  assert.deepEqual(book.outputs("yes:2"), []);
  const commit = ["https://github.com", "ana", "rules", "commit", "0a1b2c3"].join("/");
  book.note(yesStep(3, "stale", "stale is in Rules, accepted.", { url: commit, via: "commit" }));
  assert.deepEqual(Output.parse(book.outputs("yes:3")[0]).finish, { kind: "link", label: "The commit on GitHub", address: commit });
  // No address, or one no page should open, is never a link.
  for (const url of [null, "javascript:alert(1)", "not an address"]) {
    const [none] = yesStep(4, "stale", "In a pull request.", { url, via: "pr" }).outputs!;
    assert.deepEqual(Output.parse(none).finish, { kind: "empty", says: "GitHub gave no address for it." });
  }
});

test("what a race's lines would do is not said before the rules have been read, since a rule that runs only when asked files nothing", async () => {
  let asked: boolean | null = null;
  const book = runBook({ mine: true, races: async () => [race(progress(7, 40), { why: null })], asked: () => asked });
  const says = async () => {
    await book.refresh();
    const [o] = book.outputs("race:r1");
    return o?.finish.kind === "text" ? String(o.finish.text) : null;
  };
  assert.match((await says()) ?? "", /^What they would do shows here once your rules have been read\. Nothing is signed\./);
  asked = true;
  assert.match((await says()) ?? "", /as likely\./);
  asked = false;
  assert.match((await says()) ?? "", /^Below 0\.8, it asks you\./);
});

/** One answer that comes when it is let go. */
const later = <T>() => {
  let give = (_: T) => {};
  const it = new Promise<T>((done) => (give = done));
  return { it, give };
};
const soon = () => new Promise<string>((done) => setTimeout(() => done("still waits"), 20));
const DONE = race(progress(7, 40), { why: null });
const NO_BRIEF: BriefToday = { at: null, filed: 0, asked: 0, items: [] };

test("Runs is told that there are none only once the server has said so: the races, and the last Brief", async () => {
  const [races, brief] = [later<readonly Race[]>(), later<BriefToday>()];
  const book = runBook({ mine: true, races: () => races.it, brief: () => brief.it });
  const seam = linesSeam({ owner: "made-up-owner", runs: book });
  const said = seam.runs().then((all) => all.map((r) => r.id));
  assert.equal(await Promise.race([said, soon()]), "still waits", "before anything was asked");
  void book.refresh();
  assert.equal(await Promise.race([said, soon()]), "still waits", "while both are asked");
  races.give([]);
  assert.equal(await Promise.race([said, soon()]), "still waits", "no race, and the last Brief not said yet");
  brief.give(NO_BRIEF);
  assert.deepEqual(await said, []);
  assert.equal(book.waits(), null);
});

test("a book that reads nothing of a server knows its runs at once", async () => {
  const book = runBook({ mine: true });
  assert.equal(book.waits(), null);
  assert.deepEqual(await linesSeam({ owner: "made-up-owner", runs: book }).runs(), []);
});

test("a first read that fails says why, one press reads both again, and a later one that fails takes nothing back", async () => {
  let [races, brief]: [() => Promise<readonly Race[] | { why: string } | null>, () => Promise<BriefToday | { why: string } | null>] = [async () => ({ why: "Made up: no database" }), async () => ({ why: "Lines could not read the last Brief." })];
  const book = runBook({ mine: true, races: () => races(), brief: () => brief() });
  const heard: unknown[] = [];
  book.watch(() => heard.push(book.waits()));
  assert.equal(book.waits(), "reading", "before the first read, it is about to be");
  await book.refresh();
  assert.deepEqual([book.waits(), book.why()], ["unread", "Made up: no database. Lines could not read its runs. None of them shows here yet."]);
  // The races come, and the last Brief does not: what is missing is not left out in silence.
  races = async () => [DONE];
  heard.length = 0;
  await book.refresh();
  assert.deepEqual([book.waits(), book.why()], ["unread", "Lines could not read the last Brief. Lines could not read its runs. None of them shows here yet."]);
  assert.equal(heard[0], "reading", "a press says at once that they are being read");
  // One that failed with no words, and one that threw.
  for (const how of [async () => null, async () => Promise.reject(new Error("x"))]) {
    brief = how;
    await book.refresh();
    assert.equal(book.why(), "Lines could not read its runs. None of them shows here yet.");
  }
  const all = linesSeam({ owner: "made-up-owner", runs: book }).runs();
  brief = async () => NO_BRIEF;
  await book.refresh();
  assert.equal(book.waits(), null);
  assert.deepEqual((await all).map((r) => r.id), ["race:r1"], "a page that waited is given them");
  races = async () => ({ why: "Made up: no database" });
  await book.refresh();
  assert.deepEqual([book.waits(), book.runs().length], [null, 1]);
});

test("while a race goes and the last Brief could not be read, the page says so, and does not turn with each look at the race", async () => {
  const going = race(progress(1, 3));
  let looks = 0;
  const heard: unknown[] = [];
  const book = runBook({ mine: true, races: async () => (++looks < 5 ? [going] : [DONE]), brief: async () => ({ why: "Made up" }), wait: async () => {} });
  book.watch(() => heard.push(book.waits()));
  await book.refresh();
  assert.equal(looks, 5);
  assert.deepEqual([...new Set(heard.slice(1))], ["unread"], JSON.stringify(heard));
});

test("the book knows which rules have a race to read: one that found something, or one going; and none before the races are read", async () => {
  const of = (rule: string, more: object) => ({ ...DONE, id: rule, rule, ...more });
  let races: () => Promise<readonly Race[] | { why: string }> = async () => ({ why: "Made up: no database" });
  const book = runBook({ mine: true, races: () => races(), wait: async () => {} });
  await book.refresh();
  assert.deepEqual(book.raced(), []);
  let looks = 0;
  const all = [of("type", {}), of("area", {}), of("type", { id: "older" }), of("stopped", { run: null })] as readonly Race[];
  races = async () => (++looks === 1 ? [{ ...race(progress(1, 3)), rule: "priority" }, ...all] : all);
  const heard: string[] = [];
  book.watch(() => heard.push(book.raced().join()));
  await book.refresh();
  assert.ok(heard.includes("area,priority,type"), JSON.stringify(heard));
  assert.deepEqual(book.raced(), ["area", "type"], "one that ended with nothing found has nothing to read");
});

test("the runs are in the order they began, whichever read ends first", async () => {
  const brief = later<BriefToday>();
  const book = runBook({ mine: true, races: async () => [DONE], brief: () => brief.it });
  const read = book.refresh();
  book.note(yesStep(1, "type", "Saved.", { url: null, via: "commit" }, "2026-12-18T09:00:00.000Z"));
  brief.give({ ...NO_BRIEF, at: "2026-12-17T14:00:00.000Z" });
  await read;
  assert.deepEqual(book.runs().map((r) => r.id), ["brief:2026-12-17T14:00:00.000Z", "race:r1", "yes:1"]);
});
