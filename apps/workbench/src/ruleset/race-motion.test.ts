import assert from "node:assert/strict";
import { test } from "node:test";

import { advance, CATCH_UP_MS, countOf, driven, FINISH_MS, type Motion, onFinish, onRead, placeOf, placesBy, rightOf } from "./race-motion.ts";

/** Frames of 16 ms for `ms`, with every shown count seen. */
const frames = (m: Motion, ms: number) => {
  const seen: number[] = [];
  for (let t = 0; t < ms; t += 16) seen.push((m = advance(m, 16)).shown);
  return { m, seen };
};

test("between two reads a car moves at the pace they measured, toward the real count, and never past it", () => {
  // The grid, then a read 500 ms later with 20 back: 0.04 calls a millisecond.
  let m = onRead(undefined, { at: 1000, back: 0, right: 0 });
  m = onRead(m, { at: 1500, back: 20, right: 0 });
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
  let m = onRead(undefined, { at: 0, back: 0, right: 0 });
  m = onRead(m, { at: 500, back: 20, right: 0 });
  m = advance(m, 250);
  const shown = m.shown;
  m = onRead(m, { at: 1000, back: 45, right: 0 });
  assert.equal(m.shown, shown);
  assert.equal(m.pace, 25 / 500);
  assert.ok(advance(m, 16).shown > shown);
});

test("the same write read twice measures nothing new; a lagging car still reaches its count, in about a second", () => {
  let m = onRead(undefined, { at: 0, back: 0, right: 0 });
  m = onRead(m, { at: 500, back: 30, right: 0 });
  assert.equal(onRead(m, { at: 500, back: 30, right: 0 }), m);
  assert.equal(onRead(m, { at: 400, back: 10, right: 0 }), m);
  // A page that slept: its last two reads were the same count, so its pace is 0, and it is far behind.
  m = onRead({ ...m, shown: 0, pace: 0 }, { at: 9000, back: 30, right: 0 });
  assert.equal(m.pace, 30 / CATCH_UP_MS);
  const { m: after } = frames(m, CATCH_UP_MS + 100);
  assert.equal(after.shown, 30);
});

test("a car first read in the middle of a race is shown where it is: a page come back to does not replay it", () => {
  const m = onRead(undefined, { at: 5000, back: 80, right: 0 });
  assert.deepEqual([m.shown, m.real], [80, 80]);
  assert.equal(advance(m, 1000).shown, 80);
});

test("the place on the track runs from 0 to 1, and the tower counts whole calls only", () => {
  assert.deepEqual([placeOf(0, 75), placeOf(37.5, 75), placeOf(75, 75), placeOf(80, 75), placeOf(3, 0)], [0, 0.5, 1, 1, 0]);
  assert.deepEqual([countOf(19.999), countOf(20), countOf(0.4)], [19, 20, 0]);
});

/** A made-up race as it really goes: each call of each car comes back, right or not, and the page reads it now and then. */
const luck = (n: number) => ((Math.sin(n * 12.9898) * 43758.5453) % 1 + 1) % 1;
const answersOf = (calls: number, good: number, salt: number) => Array.from({ length: calls }, (_, i) => luck(i * 7 + salt) < good);
const rightsIn = (all: readonly boolean[], n: number) => all.slice(0, n).filter(Boolean).length;

test("the right count goes with the count beside it: at every step of a race it is what that many calls can make, and at each read the read's own", () => {
  for (const [salt, good] of [[1, 0.9], [2, 0.55], [3, 0.1], [4, 1], [5, 0]] as const) {
    const calls = answersOf(75, good, salt);
    let m = onRead(undefined, { at: 0, back: 0, right: 0 });
    let [at, back, before] = [0, 0, { count: 0, right: 0 }];
    let steps = 0;
    const look = () => {
      const [count, right] = [countOf(m.shown), rightOf(m)];
      assert.ok(right >= 0 && right <= count, `${right} right of ${count}`);
      // One more call can make one more right at most, and never one fewer.
      assert.ok(right >= before.right && right - before.right <= count - before.count, `from ${before.right} of ${before.count} to ${right} of ${count}`);
      before = { count, right };
      steps++;
    };
    while (back < 75) {
      // Uneven reads, some of them the same count twice, and some long after the last.
      const gap = 200 + Math.floor(luck(at + salt) * 900);
      for (let t = 0; t < gap; t += 16) look(), (m = advance(m, 16));
      at += gap;
      back = Math.min(75, back + Math.floor(luck(at * 3 + salt) * 14));
      m = onRead(m, { at, back, right: rightsIn(calls, back) });
    }
    const end = onFinish(m, { at: at - 9_999, back: 75, right: rightsIn(calls, 75) });
    for (let ms = 0; ms <= FINISH_MS; ms += 16) (m = driven(end, ms / FINISH_MS)), look();
    m = driven(end, 1);
    look();
    assert.deepEqual([countOf(m.shown), rightOf(m)], [75, rightsIn(calls, 75)]);
    assert.ok(steps > 200, String(steps));
  }
  // As Nate's page said it on Dec 19: 11 counted, and 14 of 15 right by then. 11 calls cannot make 93%.
  const m = { ...onRead(onRead(undefined, { at: 0, back: 0, right: 0 }), { at: 500, back: 15, right: 14 }), shown: 11 };
  assert.equal(rightOf(m), 10);
});

test("the last stretch is driven from where each car is, in under a second, and no car passes one it did not beat", () => {
  assert.ok(FINISH_MS < 1000);
  const at = (shown: number, back: number) => onFinish({ ...onRead(onRead(undefined, { at: 0, back: 0, right: 0 }), { at: 500, back: 40, right: 30 }), shown }, { at: 0, back, right: Math.min(back, 35) });
  // Two that finish, one that stopped at 41 of 50, and one that was dropped at its first call.
  const cars = { ahead: at(38, 50), behind: at(31.5, 50), stopped: at(39, 41), dropped: onFinish(onRead(undefined, { at: 0, back: 1, right: 0 }), { at: 1, back: 1, right: 0 }) };
  let last = { ahead: 38, behind: 31.5, stopped: 39, dropped: 1 };
  let biggest = 0;
  for (let ms = 16; ms <= FINISH_MS; ms += 16) {
    const now = Object.fromEntries(Object.entries(cars).map(([id, m]) => [id, driven(m, ms / FINISH_MS).shown])) as typeof last;
    for (const id of ["ahead", "behind", "stopped", "dropped"] as const) {
      assert.ok(now[id] >= last[id], `${id} never goes back`);
      biggest = Math.max(biggest, now[id] - last[id]);
    }
    assert.ok(ms === FINISH_MS || now.ahead > now.behind, "the one ahead is ahead to the flag");
    last = now;
  }
  assert.deepEqual(last, { ahead: 50, behind: 50, stopped: 41, dropped: 1 });
  assert.ok(biggest < 1, `no step is a jump: the biggest is ${biggest} of 50`);
  assert.equal(placeOf(last.stopped, 50), 0.82, "one that stopped is not at the flag");
});

test("the last count is taken whatever the clocks say, and a car already there has nowhere to go", () => {
  const m = onRead(undefined, { at: 9_000, back: 50, right: 45 });
  const end = onFinish(m, { at: 1, back: 50, right: 45 });
  assert.deepEqual([end.shown, end.real, driven(end, 0).shown, rightOf(driven(end, 1))], [50, 50, 50, 45]);
  // A race so short that no read came before its end: it is driven whole, from the grid.
  const whole = onFinish(onRead(undefined, { at: 0, back: 0, right: 0 }), { at: 5, back: 40, right: 30 });
  assert.deepEqual([0, 0.5, 1].map((p) => [driven(whole, p).shown, rightOf(driven(whole, p))]), [[0, 0], [20, 15], [40, 30]]);
});

test("the places are by the same right counts the tower shows; a tie changes none, and one out of the race is last", () => {
  const by = (was: readonly string[], right: Record<string, number>, out: readonly string[] = []) => placesBy(was, (id) => ({ right: right[id]!, out: out.includes(id) }));
  assert.deepEqual(by(["a", "b", "c"], { a: 7, b: 8, c: 8 }), ["b", "c", "a"]);
  assert.deepEqual(by(["b", "a"], { a: 8, b: 8 }), ["b", "a"]);
  assert.deepEqual(by(["a", "b", "c"], { a: 0, b: 3, c: 5 }, ["c"]), ["b", "a", "c"]);
  // Two side by side, each a call ahead in turn: the one in front stays in front, all the way.
  let places: readonly string[] = ["a", "b"];
  let changes = 0;
  for (let n = 1; n < 100; n++) {
    const next = by(places, { a: Math.ceil(n / 2), b: Math.floor(n / 2) });
    if (next.join() !== places.join()) changes++;
    places = next;
  }
  assert.equal(changes, 0);
});
