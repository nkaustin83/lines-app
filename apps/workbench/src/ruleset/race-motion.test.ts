import assert from "node:assert/strict";
import { test } from "node:test";

import { advance, CATCH_UP_MS, countOf, type Motion, onRead, placeOf } from "./race-motion.ts";

/** Frames of 16 ms for `ms`, with every shown count seen. */
const frames = (m: Motion, ms: number) => {
  const seen: number[] = [];
  for (let t = 0; t < ms; t += 16) seen.push((m = advance(m, 16)).shown);
  return { m, seen };
};

test("between two reads a car moves at the pace they measured, toward the real count, and never past it", () => {
  // The grid, then a read 500 ms later with 20 back: 0.04 calls a millisecond.
  let m = onRead(undefined, { at: 1000, back: 0 });
  m = onRead(m, { at: 1500, back: 20 });
  assert.deepEqual([m.shown, m.real, m.pace], [0, 20, 0.04]);
  assert.ok(m.pace > 20 / CATCH_UP_MS, "the measured pace, when it is the faster");
  const half = frames(m, 240);
  assert.ok(half.m.shown > 8 && half.m.shown < 12, String(half.m.shown));
  // It moves on every frame, so it is seen in many places, not two.
  assert.ok(new Set(half.seen.map((s) => s.toFixed(2))).size >= 12);
  const all = frames(half.m, 2000);
  assert.equal(all.m.shown, 20);
  assert.ok(all.seen.every((s) => s <= 20), "never past the real count");
});

test("a car that is behind keeps going from where it is shown: it never jumps back, and never jumps ahead", () => {
  let m = onRead(undefined, { at: 0, back: 0 });
  m = onRead(m, { at: 500, back: 20 });
  m = advance(m, 250);
  const shown = m.shown;
  m = onRead(m, { at: 1000, back: 45 });
  assert.equal(m.shown, shown);
  assert.equal(m.pace, 25 / 500);
  assert.ok(advance(m, 16).shown > shown);
});

test("the same write read twice measures nothing new; a lagging car still reaches its count, in about a second", () => {
  let m = onRead(undefined, { at: 0, back: 0 });
  m = onRead(m, { at: 500, back: 30 });
  assert.equal(onRead(m, { at: 500, back: 30 }), m);
  assert.equal(onRead(m, { at: 400, back: 10 }), m);
  // A page that slept: its last two reads were the same count, so its pace is 0, and it is far behind.
  m = onRead({ ...m, shown: 0, pace: 0 }, { at: 9000, back: 30 });
  assert.equal(m.pace, 30 / CATCH_UP_MS);
  const { m: after } = frames(m, CATCH_UP_MS + 100);
  assert.equal(after.shown, 30);
});

test("a car first read in the middle of a race is shown where it is: a page come back to does not replay it", () => {
  const m = onRead(undefined, { at: 5000, back: 80 });
  assert.deepEqual([m.shown, m.real], [80, 80]);
  assert.equal(advance(m, 1000).shown, 80);
});

test("the place on the track runs from 0 to 1, and the tower counts whole calls only", () => {
  assert.deepEqual([placeOf(0, 75), placeOf(37.5, 75), placeOf(75, 75), placeOf(80, 75), placeOf(3, 0)], [0, 0.5, 1, 1, 0]);
  assert.deepEqual([countOf(19.999), countOf(20), countOf(0.4)], [19, 20, 0]);
});
