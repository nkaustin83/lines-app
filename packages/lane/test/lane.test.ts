import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { Experimental_DecisionMockModelV4 } from "ai/test";

import {
  apply,
  band,
  decide,
  NotATicketError,
  questionFingerprint,
  readChoice,
  readCost,
  TicketRefusedError,
  TicketStore,
  type Job,
  type Line,
  type Reading,
} from "../src/index.ts";

const job: Job = {
  id: "type",
  instructions: "Pick the one label.",
  options: { bug: "Broken.", enhancement: "New.", docs: "Docs." },
  undo: true,
  outsideEffect: false,
  floor: "ask",
};
const signed: Line = {
  job: "type",
  model: "m/1",
  file: 0.85,
  call: 0.6,
  zeroDataRetention: true,
  signedBy: "test",
  signedAt: "2026-12-07T00:00:00.000Z",
  evidence: {
    model: "m/1",
    questionFingerprint: questionFingerprint(job),
    cases: 400,
    rightRate: 0.9,
    aboveCall: { cases: 300, right: 285 },
    aboveFile: { cases: 120, right: 117 },
    askedWith: [],
    report: "test",
    measuredAt: "2026-12-07T00:00:00.000Z",
  },
};
const reading = (p: number | null, modelId = "m/1"): Reading => ({
  pick: "bug",
  probability: p,
  confidence: null,
  ranked: ["bug"],
  probabilities: p === null ? {} : { bug: p },
  modelId,
});
const store = () => new TicketStore(mkdtempSync(join(tmpdir(), "lines-")));
const modelThat = (doDecide: Experimental_DecisionMockModelV4["doDecide"]) =>
  new Experimental_DecisionMockModelV4({ modelId: "m/1", doDecide });

// The shape typesafe-ai/jev-1.14.0 returned through the gateway on Dec 7.
const jevMetadata = {
  typesafe: { confidence: { pick: 1 }, legend: {} },
  gateway: { cost: "0.000017346", routing: { finalProvider: "typesafe-ai" } },
};

test("the adapter reads Jev's pick, probability, and confidence", () => {
  const r = readChoice(
    { type: "choice", choice: "bug", probabilities: { bug: 1, enhancement: 0, docs: 0 } },
    jevMetadata,
    "typesafe-ai/jev-1.14.0",
    "pick",
  );
  assert.equal(r.pick, "bug");
  assert.equal(r.probability, 1);
  assert.equal(r.confidence, 1);
  assert.equal(r.modelId, "typesafe-ai/jev-1.14.0");
  assert.equal(readCost(jevMetadata), 0.000017346);
});

test("no distribution means a missing probability, never 1", () => {
  const r = readChoice({ type: "choice", choice: "bug" }, {}, "m/1", "pick");
  assert.equal(r.probability, null);
  assert.equal(band(r, job, signed).floor, true);
});

test("a language-model fallback's zero confidence reads as missing", () => {
  const r = readChoice({ type: "choice", choice: "bug" }, { typesafe: { confidence: { pick: 0 } } }, "m/1", "pick");
  assert.equal(r.confidence, null);
});

test("a refusal reads as missing", () => {
  const r = readChoice({ type: "refusal" }, jevMetadata, "m/1", "pick");
  assert.equal(r.pick, null);
  assert.equal(band(r, job, signed).reason, "missing-number");
});

test("bands follow the two lines", () => {
  assert.equal(band(reading(0.9), job, signed).band, "sure");
  assert.equal(band(reading(0.7), job, signed).band, "likely");
  assert.equal(band(reading(0.3), job, signed).band, "unsure");
});

test("no open line returns the floor", () => {
  const r = band(reading(0.99), job, null);
  assert.deepEqual([r.floor, r.reason], [true, "line-closed"]);
});

test("a model that is not the pinned one returns the floor", () => {
  assert.equal(band(reading(0.99, "m/2"), job, signed).reason, "model-mismatch");
});

test("an ask-only option never files, at any score", () => {
  const r = band(reading(0.99), { ...job, askOnly: ["bug"] }, signed);
  assert.deepEqual([r.band, r.reason], ["likely", "ask-only-option"]);
  assert.equal(band(reading(0.99), { ...job, askOnly: ["docs"] }, signed).band, "sure");
});

test("an outside effect or no Undo never files", () => {
  assert.equal(band(reading(0.99), { ...job, outsideEffect: true }, signed).band, "likely");
  assert.equal(band(reading(0.99), { ...job, undo: false }, signed).band, "likely");
});

test("with the model off, an ask floor offers every option and files nothing", async () => {
  const s = store();
  const off = modelThat(async () => {
    throw new Error("model off");
  });
  const d = await decide({ job, subject: "o/r#1", state: "x", model: off, line: signed, store: s });
  assert.equal(d.result.floor, true);
  assert.deepEqual(
    d.tickets.map((t) => t.pick),
    Object.keys(job.options),
  );
  await assert.rejects(apply(s, d.tickets[0]!.id, { kind: "app", id: "app" }, () => {}), TicketRefusedError);
  assert.equal(s.calls().at(-1)?.outcome, "error");
});

test("with the model off, a skip floor adds nothing", async () => {
  const off = modelThat(async () => {
    throw new Error("model off");
  });
  const d = await decide({ job: { ...job, floor: "skip" }, subject: "o/r#1", state: "x", model: off, line: signed, store: store() });
  assert.equal(d.tickets.length, 0);
});

test("a sure answer from the pinned model files, and the ticket records who answered", async () => {
  const s = store();
  const model = modelThat(async () => ({
    answers: { pick: { type: "choice", choice: "bug", probabilities: { bug: 0.95, enhancement: 0.03, docs: 0.02 } } },
    warnings: [],
    response: { modelId: "m/1" },
  }));
  const d = await decide({ job, subject: "o/r#7", state: "x", model, line: signed, store: s });
  assert.equal(d.result.band, "sure");
  const [top] = d.tickets;
  assert.equal(top?.modelId, "m/1");
  const applied = await apply(s, top!.id, { kind: "app", id: "app" }, () => {});
  assert.equal(applied.state, "applied");
  assert.ok(s.list().filter((t) => t.id !== top!.id).every((t) => t.state === "superseded"));
});

test("each short-list ticket carries its own probability, as the model gave it", async () => {
  const model = modelThat(async () => ({
    answers: { pick: { type: "choice", choice: "bug", probabilities: { bug: 0.6, enhancement: 0.3, docs: 0.1 } } },
    warnings: [],
    response: { modelId: "m/1" },
  }));
  const d = await decide({ job, subject: "o/r#8", state: "x", model, line: signed, store: store() });
  assert.deepEqual(
    d.tickets.map((t) => [t.rank, t.pick, t.probability]),
    [
      [0, "bug", 0.6],
      [1, "enhancement", 0.3],
      [2, "docs", 0.1],
    ],
  );
});

test("an option the model gave no number gets none: a short-list probability is never filled in", () => {
  // The AI SDK refuses a partial or broken distribution before the lane sees it. The adapter holds the line anyway.
  const read = readChoice({ type: "choice", choice: "bug", probabilities: { bug: 0.7, enhancement: Number.NaN } }, {}, "m/1", "pick");
  assert.equal(read.probabilities.docs, undefined, "an option with no number gets none");
  assert.deepEqual(read.ranked, ["bug"], "so it is not ranked, and not on the short list");
  assert.deepEqual(read.probabilities, { bug: 0.7 }, "a number that is not finite is left out, not kept");
});

test("a ticket keeps its own subject, so it cannot be applied to another issue", async () => {
  const s = store();
  const off = modelThat(async () => {
    throw new Error("off");
  });
  const d = await decide({ job, subject: "o/r#1", state: "x", model: off, line: null, store: s });
  const touched: string[] = [];
  await apply(s, d.tickets[0]!.id, { kind: "person", id: "p" }, (t) => {
    touched.push(t.subject);
  });
  assert.deepEqual(touched, ["o/r#1"]);
});

test("apply takes a ticket id and nothing else", async () => {
  await assert.rejects(apply(store(), "bug", { kind: "person", id: "p" }, () => {}), NotATicketError);
  await assert.rejects(apply(store(), { id: "tkt_x" }, { kind: "person", id: "p" }, () => {}), NotATicketError);
});

test("the store holds only tickets in the frozen shape, and a made-up ticket never applies", async () => {
  const s = store();
  const made = JSON.parse(readFileSync(new URL("../../shapes/examples/ticket.made-up.json", import.meta.url), "utf8"));
  s.put(made);
  await assert.rejects(apply(s, made.id, { kind: "person", id: "nate" }, () => {}), /made up/);
  const { rule, ...rest } = made;
  assert.throws(() => s.put({ ...rest, job: rule }), /job/, "a ticket that says job breaks the shape");
  assert.throws(() => s.put({ ...made, id: "tkt_000000000000000000000002", subject: "not a subject" }), /owner\/repo#number/);
});
