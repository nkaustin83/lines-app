// The runs lane's three seams, by planning's answers, Dec 10: the model off, a ticket for every option, and the undo
// guard. Each planted. Everything here is made up.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { Experimental_DecisionMockModelV4 } from "ai/test";

import { decide, questionFingerprint, shutFileLines, TicketStore, UNDO_GUARD, type Job, type Line, type Ticket } from "../src/index.ts";

const job: Job = { id: "type", instructions: "Pick the one label.", options: { bug: "Broken.", enhancement: "New.", docs: "Docs.", question: "Asks." }, undo: true, outsideEffect: false, floor: "ask" };
const line: Line = {
  job: "type", model: "m/1", file: 0.95, call: 0.6, zeroDataRetention: true, signedBy: "test", signedAt: "2026-12-10T00:00:00.000Z",
  evidence: { model: "m/1", questionFingerprint: questionFingerprint(job), cases: 400, rightRate: 0.9, aboveCall: { cases: 300, right: 285 }, aboveFile: { cases: 120, right: 117 }, askedWith: [], report: "test", measuredAt: "2026-12-10T00:00:00.000Z" },
};
const dir = () => mkdtempSync(join(tmpdir(), "lines-seams-"));
let calls = 0;
const model = () =>
  new Experimental_DecisionMockModelV4({
    provider: "m",
    modelId: "m/1",
    supportedQuestionTypes: ["choice"],
    doDecide: async () => {
      calls++;
      return { answers: { pick: { type: "choice", choice: "enhancement", probabilities: { bug: 0.1, enhancement: 0.7, docs: 0.15, question: 0.05 } } }, usage: { inputTokens: 1, outputTokens: 0 }, warnings: [], response: { modelId: "m/1" } };
    },
  });
const callLog = (d: string) => (existsSync(join(d, "calls.jsonl")) ? readFileSync(join(d, "calls.jsonl"), "utf8") : "");

test("planted: with the model off, decide calls nothing and returns the floor, a ticket for every option", async () => {
  const d = dir();
  const r = await decide({ job, subject: "made-up/sandbox#1", state: { title: "x" }, model: null, line, store: new TicketStore(d) });
  assert.deepEqual(r.result, { band: "unsure", floor: true, reason: "model-off" });
  assert.deepEqual(r.tickets.map((t) => t.pick), ["bug", "enhancement", "docs", "question"], "every option, in the rule's order");
  assert.equal(callLog(d), "", "no call is logged, since none was made");
});

test("planted: with no line open, decide calls nothing, so no answer is thrown away", async () => {
  calls = 0;
  const d = dir();
  const r = await decide({ job, subject: "made-up/sandbox#1", state: { title: "x" }, model: model(), line: null, store: new TicketStore(d) });
  assert.equal(calls, 0, "the model was not asked");
  assert.equal(r.result.reason, "line-closed");
  assert.equal(r.tickets.length, 4);
  const skip = await decide({ job: { ...job, floor: "skip" }, subject: "made-up/sandbox#1", state: { title: "x" }, model: model(), line: null, store: new TicketStore(d) });
  assert.deepEqual(skip.tickets, [], "a rule that adds nothing at its floor makes no tickets");
});

test("planted: past the floor, a ticket for every option, the short list first, then the rest in the rule's order", async () => {
  calls = 0;
  const r = await decide({ job, subject: "made-up/sandbox#1", state: { title: "x" }, model: model(), line, store: new TicketStore(dir()) });
  assert.equal(calls, 1);
  assert.equal(r.result.floor, false);
  assert.deepEqual(r.tickets.map((t) => t.pick), ["enhancement", "docs", "bug", "question"]);
  assert.deepEqual(r.tickets.map((t) => t.rank), [0, 1, 2, 3]);
  assert.equal(r.tickets[3]!.probability, 0.05, "each ticket keeps its own probability");
});

const filed = (rule: string, i: number, undone: boolean, by = "lines:morning-brief"): Ticket =>
  ({
    id: `t_${rule}_${i}`, decisionId: `d_${rule}_${i}`, rule, subject: `made-up/sandbox#${i}`, pick: "bug", rank: 0, probability: 0.97, confidence: null, band: "sure", floor: false, undo: true, outsideEffect: false, modelId: "m/1",
    createdAt: new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString(),
    state: undone ? "undone" : "applied", appliedBy: by, appliedAt: new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString(),
    ...(undone ? { undoneBy: "slack:T0MADEUP:U0MADEUP", undoneAt: new Date(Date.UTC(2026, 11, 10, 1, i)).toISOString() } : {}),
  }) as Ticket;

test("planted: the undo guard shuts a file line at 3 undos in the app's last 20 filings, and not at 2", () => {
  assert.deepEqual(UNDO_GUARD, { last: 20, undos: 3 });
  const two = Array.from({ length: 20 }, (_, i) => filed("type", i, i < 2));
  assert.deepEqual(shutFileLines(two), []);
  const three = Array.from({ length: 20 }, (_, i) => filed("type", i, i < 3));
  assert.deepEqual(shutFileLines(three), ["type"]);
});

test("planted: only the last 20 of the app's filings count, a person's never does, and Nate's reopen starts the count again", () => {
  const old = [...Array.from({ length: 3 }, (_, i) => filed("type", i, true)), ...Array.from({ length: 20 }, (_, i) => filed("type", i + 10, false))];
  assert.deepEqual(shutFileLines(old), [], "three undos, but older than the last 20");
  const byPerson = Array.from({ length: 5 }, (_, i) => filed("type", i, true, "slack:T0MADEUP:U0MADEUP"));
  assert.deepEqual(shutFileLines(byPerson), [], "a person's filing is not the app's");
  const three = Array.from({ length: 5 }, (_, i) => filed("area", i, i < 3));
  assert.deepEqual(shutFileLines(three, { area: new Date(Date.UTC(2026, 11, 10, 0, 4)).toISOString() }), [], "reopened after them");
});
