import assert from "node:assert/strict";
import { test } from "node:test";

import type { ProgressEvent } from "@wxbase/contracts";

import { register } from "node:module";

import type { Race } from "../ruleset/race.ts";
import type { RaceProgress } from "../ruleset/race-track.tsx";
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
  const book = runBook({ races: s.races, wait: async () => {} });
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
  const book = runBook({ races: async () => [race(progress(7, 40), { why: null })] });
  await book.refresh();
  const [out] = book.outputs("race:r1");
  assert.equal(out!.title, "made-up/swift-1's proposed lines for type");
  assert.equal(out!.finish.kind, "text");
  assert.match((out!.finish as { text: string }).text, /Nothing is signed\. To sign them, open type's race in Rules and type its name\.$/);
});

test("a race no call answered failed, and says why; its output says it proposes no lines, and why", async () => {
  const book = runBook({ races: async () => [race(progress(1, 1, 1), { why: "No call answered.", line: false })] });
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
  const book = runBook({ races: async () => (reads++, s.races()), wait: async () => void seen.push(book.going().map((r) => r.id)) });
  await book.refresh();
  assert.deepEqual(seen, [["race:r1"], ["race:r1"]]);
  assert.deepEqual(book.going(), []);
  const after = reads;
  await book.refresh();
  assert.equal(reads, after + 1, "one read when nothing goes, then it stops");
});

test("a read that fails changes nothing kept", async () => {
  let fail = false;
  const book = runBook({ races: async () => (fail ? null : [race(progress(7, 40), { why: null })]) });
  await book.refresh();
  fail = true;
  await book.refresh();
  assert.equal(book.run("race:r1")!.stage, "done");
});

test("the morning Brief is a run that is done: what it filed and asked, and each card; with no time, it is no run", async () => {
  const b: BriefToday = { at: "2026-12-17T14:00:00.000Z", filed: 2, asked: 1, items: [{ subject: "vercel/eve#12", rule: "type", pick: "bug", filed: true }, { subject: "vercel/eve#13", rule: "type", pick: "enhancement", filed: false }, { subject: "vercel/eve#14", rule: "area", pick: null, filed: false }] };
  const book = runBook({ brief: async () => b });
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
  const none = runBook({ brief: async () => ({ ...b, at: null }) });
  await none.refresh();
  assert.deepEqual(none.runs(), []);
});

test("an eve draft is a run of this page: the rule as eve wrote it, a draft until the owner converts it", () => {
  const book = runBook({});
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
  const book = runBook({});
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
  const book = runBook({ races: async () => [race(progress(7, 40), { why: null })], asked: () => asked });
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
