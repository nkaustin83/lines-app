import assert from "node:assert/strict";
import { test } from "node:test";

import type { ProgressEvent } from "@wxbase/contracts";

import { raceEvent, raceRunOf } from "./race-feed.ts";
import type { RaceProgress } from "./race-track.tsx";

const at = Date.parse("2026-12-17T21:00:00.000Z");
const write = (seq: number, back: number, failed = 0): RaceProgress => ({ calls: 150, back, spentUsd: 0, capUsd: 0.05, seq, at: at + seq * 250, from: at, models: [{ id: "made-up/swift-1", calls: 150, back, right: back - failed, failed, spentUsd: 0, dropped: false }] });

// The base's contract is a type here: node's test runner cannot load its source. The type check holds the shape; this holds the
// stream's own rules, as contracts/src/work.ts says them: one run, numbered from 0 with no gap, a time with its offset, and words.
test("each write of a race is one progress event of its run, numbered from 0 with no gap", () => {
  const events: (ProgressEvent | null)[] = [write(0, 0), write(1, 30), write(2, 90)].map((p) => raceEvent("r1", "type", p));
  assert.deepEqual(events.map((e) => [e?.run, e?.seq]), [[raceRunOf("r1"), 0], [raceRunOf("r1"), 1], [raceRunOf("r1"), 2]]);
  for (const e of events) assert.ok(e && /Z$/.test(e.at) && !Number.isNaN(Date.parse(e.at)) && typeof e.says === "string" && e.says.trim() !== "");
  assert.deepEqual(events[1], { run: raceRunOf("r1"), seq: 1, at: "2026-12-17T21:00:00.250Z", stage: "working", says: "Racing models on type: 30 of 150 calls back.", partial: { done: 30, total: 150, failed: 0 } });
});

test("the last write is done, or failed when no call came back, and says why it ended", () => {
  assert.equal(raceEvent("r1", "type", write(16, 150), { why: null })?.stage, "done");
  const refused = raceEvent("r1", "type", write(1, 1, 1), { why: "No call answered." });
  assert.deepEqual([refused?.stage, refused?.says], ["failed", "The race of type ended: 1 of 150 calls came back. No call answered."]);
});

test("a write kept before writes were numbered is no event", () => {
  const { seq: _s, at: _a, ...old } = write(0, 10);
  assert.equal(raceEvent("r1", "type", old), null);
});
