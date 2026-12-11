// The undo guard, as the Brief acts on it.
import assert from "node:assert/strict";
import { test } from "node:test";

import "./agent-imports.ts";
import { band, type Line, type Ticket } from "@eve-lines/lane";

import { asActed, shutRules, UNDO_GUARD_BUILT } from "../agent/lib/act.ts";
import { jobs } from "../agent/lib/jobs.ts";

test("the undo guard shuts a rule's file line at 3 undos in the app's last 20: the pick is marked likely, and nothing files", () => {
  assert.equal(UNDO_GUARD_BUILT, true);
  const type = jobs.find((job) => job.id === "type")!;
  const line = { job: "type", model: "typesafe-ai/jev-1.14.0", file: 0.91, call: 0.5, zeroDataRetention: true, signedBy: "made-up-person", signedAt: "2026-12-09T00:00:00.000Z" } as unknown as Line;
  const reading = { pick: "bug", probability: 0.99, modelId: "typesafe-ai/jev-1.14.0" } as Parameters<typeof band>[0];
  const filings = (undone: number, by = "lines:morning-brief") => Array.from({ length: 20 }, (_, i) => ({ rule: "type", state: i < undone ? "undone" : "applied", appliedBy: by, appliedAt: new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString() })) as unknown as Ticket[];
  const acted = (tickets: Ticket[]) => asActed(line, shutRules(tickets));

  assert.equal(band(reading, type, acted([])).band, "sure", "a signed file line files");
  assert.equal(band(reading, type, acted(filings(2))).band, "sure", "2 undos leave it open");
  assert.equal(band(reading, type, acted(filings(3))).band, "likely", "3 undos shut it");
  const reopened = (at: string) => asActed(line, shutRules(filings(3), { type: at })).file;
  assert.equal(reopened("2026-12-11T00:00:00.000Z"), 0.91, "Nate's reopen starts the count again");
  assert.equal(reopened("2026-12-09T00:00:00.000Z"), null, "one from before the undos does not");
  assert.equal(acted(filings(3)).call, 0.5, "the call line stands");
  assert.equal(acted(filings(3, "slack:T:U")).file, 0.91, "a person's own yes, taken back, never counts");
  assert.equal(asActed({ ...line, job: "priority" }, shutRules(filings(3))).file, 0.91, "another rule's line stands");
});
