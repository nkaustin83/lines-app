// What is staged, and what never is: the race on the road against the race's own numbers, on every circuit.
import assert from "node:assert/strict";
import { test } from "node:test";

import { TRACKS } from "../src/copied/lap-tracks.ts";
import { backBy, PLAY_MS, replayOf } from "../src/replay.ts";
import { LAP, roadOf } from "../src/road.ts";
import { OUT_MS, sceneAt } from "../src/scene.ts";
import { orderAt, planOf, type Pose, posesAt } from "../src/staging.ts";
import { made } from "./races.ts";

/** Two that take the lead from each other every 19 cases, and the last time a moment before each sector line, at 100, 200 and 300. */
const duel = () => {
  const run = made("sort", { cases: 300, failed: 0, ms: () => 100 });
  return { ...run, rows: run.rows.map((r) => ({ ...r, error: null, pick: (Math.floor((Number(r.case.split("#")[1]) + 9) / 19) % 2 === 0) === (r.model === "x/one") ? r.truth : "none" })) };
};
const RACES = { duel: planOf(replayOf(duel())), three: planOf(replayOf(made("sort", { cases: 150, models: ["x/one", "x/two", "x/three"] }))), alone: planOf(replayOf(made("flag", { models: ["x/one"] }))) };

test("at each sector line and at the flag, the road, the board, and the race's own numbers have one order", () => {
  for (const plan of Object.values(RACES))
    for (const track of TRACKS)
      for (const line of plan.lines) {
        const poses = posesAt(plan, roadOf(track), line);
        const road = [...poses].sort((a, b) => b.lap - a.lap).map((p) => p.car);
        assert.deepEqual(road, [...orderAt(plan, line)], `${track.place} at ${line}`);
        const right = road.map((car) => { const lane = plan.replay.lanes[car]!; return lane.right[backBy(lane, line)]!; });
        assert.deepEqual(right, [...right].sort((a, b) => b - a));
        // The car in front is at the line itself.
        assert.ok(Math.abs(poses.find((p) => p.car === road[0])!.lap - (plan.lines.indexOf(line) + 1) / 3) < 0.002);
      }
});

test("what the board shows is true at every moment: no row has fewer right than the one under it, on a tie each stays, and at the flag it is the end itself", () => {
  for (const plan of Object.values(RACES)) {
    let was = sceneAt(plan.replay, plan, OUT_MS).cars;
    let turned = 0;
    for (let ms = OUT_MS; ms < OUT_MS + PLAY_MS + 500; ms += 4) {
      const { cars, at } = sceneAt(plan.replay, plan, ms);
      cars.slice(1).forEach((row, i) => assert.ok(cars[i]!.right >= row.right, `${at}: ${cars.map((c) => c.right)}`));
      const order = (rows: typeof cars) => rows.map((c) => c.car).join();
      if (order(cars) !== order(was)) {
        turned++;
        const right = new Map(cars.map((c) => [c.car, c.right]));
        assert.ok(was.slice(1).some((c, i) => right.get(c.car)! > right.get(was[i]!.car)!), `${at}: it changed, and no one had passed`);
      }
      if (at >= plan.lines[2]) for (const c of cars) assert.equal(c.back, plan.replay.lanes[c.car]!.rows.length);
      was = cars;
    }
    assert.ok(turned <= (PLAY_MS / 1_000) * 4);
  }
  assert.ok(RACES.duel.board.length >= 8, "and this race is a close one");
});

test("the road follows the board: where the two differ, the cars that differ are side by side", () => {
  let [moments, clear] = [0, 0];
  for (const track of TRACKS) {
    const [plan, road] = [RACES.duel, roadOf(track)];
    for (let at = 0; at < plan.lines[2]; at += 25) {
      moments++;
      const board = orderAt(plan, at);
      const poses = posesAt(plan, road, at);
      const ahead = (p: (typeof poses)[number], q: (typeof poses)[number]) => (p.lap - q.lap) * LAP;
      if (poses.some((p) => poses.some((q) => board.indexOf(p.car) > board.indexOf(q.car) && ahead(p, q) >= 6.8))) clear++;
    }
  }
  assert.ok(clear / moments < 0.03, `${((100 * clear) / moments).toFixed(1)}% of the time one is clearly ahead that the board has behind`);
});

test("no car goes back, and none jumps", () => {
  for (const plan of Object.values(RACES))
    for (const track of TRACKS) {
      const road = roadOf(track);
      let was = posesAt(plan, road, -50);
      for (let at = -50; at < PLAY_MS + 3500; at += 16) {
        const now = posesAt(plan, road, at);
        now.forEach((p, i) => {
          const moved = (p.lap - was[i]!.lap) * LAP;
          // Less than a tenth of the smallest square it is drawn with is no move at all.
          assert.ok(moved > -0.03 && moved < 2.5, `${track.place}, ${at}: ${moved}`);
          assert.ok(Math.abs(p.side - was[i]!.side) < 1, `${track.place}, ${at}: aside ${p.side - was[i]!.side}`);
        });
        was = now;
      }
    }
});

test("cars do fight: in a close race first place changes on the road, with a while between, and two run side by side", () => {
  const { turns } = RACES.duel;
  assert.ok(turns.length >= 3, String(turns.length));
  turns.slice(1).forEach((t, i) => assert.ok(t.at - turns[i]!.at >= 700, `${turns[i]!.at} and ${t.at}`));
  const road = roadOf(TRACKS[6]!);
  let beside = 0;
  for (let at = 0; at < PLAY_MS; at += 20) { const [a, b] = posesAt(RACES.duel, road, at) as [Pose, Pose]; if (Math.abs(a.lap - b.lap) * LAP < 5 && Math.abs(a.side - b.side) > 3) beside += 20; }
  assert.ok(beside > 2_000, `${beside} ms side by side`);
});

test("a car brakes into a corner and pulls away after it", () => {
  for (const track of TRACKS) {
    const road = roadOf(track);
    const laps = Array.from({ length: 900 }, (_, i) => i / 900);
    const slow = laps.filter((l) => l > 0.1 && l < 0.97).reduce((a, b) => (road.pace(b) < road.pace(a) ? b : a));
    assert.ok(road.pace(slow - 12 / LAP) > road.pace(slow) * 1.1, `${track.place} before`);
    assert.ok(road.pace(slow + 25 / LAP) > road.pace(slow) * 1.1, `${track.place} after`);
    // Neither takes no road at all: between two places half a unit apart the pace hardly changes.
    for (let u = 2; u < LAP - 2; u += 0.5) assert.ok(Math.abs(road.pace((u + 0.5) / LAP) - road.pace(u / LAP)) < 0.12, `${track.place} at ${u}`);
    for (const l of laps) assert.ok(road.after(l + 1 / 900) > road.after(l));
    for (const k of [1 / 3, 2 / 3, 1]) assert.ok(Math.abs(road.after(k) - k) < 1e-6);
  }
});
