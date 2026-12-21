import assert from "node:assert/strict";
import { test } from "node:test";

import { backBy, clock, PLAY_MS, replayOf } from "../src/replay.ts";
import { HOLD_MS, LIGHT_MS, OUT_MS, ROLL_MS, sceneAt, WAVE_MS } from "../src/scene.ts";
import { planOf, READ_MS, readingAt } from "../src/staging.ts";
import { made, type Form } from "./races.ts";

const at = (run = made("sort")) => { const replay = replayOf(run); const plan = planOf(replay); return { run, replay, plan, scene: (ms: number, still = false) => sceneAt(replay, plan, ms, { still }) }; };

test("six calls are out at a time, each as long as its row says", () => {
  assert.deepEqual(clock([{ ms: 5 }, { ms: 1 }, { ms: 4 }], 2), [5, 1, 5]);
  assert.deepEqual(clock(Array.from({ length: 12 }, () => ({ ms: 10 }))), [10, 10, 10, 10, 10, 10, 20, 20, 20, 20, 20, 20]);
});

test("a race is played over about 20 seconds, whatever it took, and one whose calls took no time is spread evenly", () => {
  for (const ms of [() => 3, () => 9000, (i: number) => 50 + i, () => 0]) {
    const { replay } = at(made("sort", { ms }));
    assert.ok(replay.lasts > PLAY_MS * 0.8 && replay.lasts <= PLAY_MS, String(replay.lasts));
    assert.equal(Math.min(...replay.lanes.flatMap((l) => l.at)), 0);
  }
});

test("the lights come on one by one, hold at five, and go out as the first call comes back", () => {
  const { replay, scene } = at();
  for (let i = 0; i <= 5; i++) assert.equal(scene(i * LIGHT_MS).lights, i);
  assert.equal(scene(5 * LIGHT_MS + HOLD_MS - 1).lights, 5);
  for (let ms = 0; ms < OUT_MS; ms += 50) assert.ok(scene(ms).cars.every((c) => c.back === 0));
  assert.deepEqual([scene(OUT_MS).lights, scene(OUT_MS).racing], [0, true]);
  assert.equal(Math.min(...replay.lanes.map((l) => l.at[0]!)), 0, "and the first call is back at that very moment");
});

for (const form of ["sort", "flag", "rate"] as Form[])
  test(`every number on the board is the race's own at every moment, and at the flag to the digit: a ${form}`, () => {
    const { run, replay, plan, scene } = at(made(form));
    for (const still of [false, true]) {
      for (let ms = 0; ms < OUT_MS + PLAY_MS + 4000; ms += 97) {
        const s = scene(ms, still);
        for (const car of s.cars) {
          const lane = replay.lanes[car.car]!;
          // The board is read four times a second, and at each line: each reading is one real moment, and none is older than that.
          const read = readingAt(plan, s.at);
          if (s.at >= 0 && s.at < replay.lasts) assert.ok(s.at - read >= 0 && s.at - read < READ_MS, `${s.at} shows ${read}`);
          const back = s.at < 0 ? 0 : backBy(lane, read);
          const rows = lane.rows.slice(0, back);
          assert.deepEqual([car.back, car.right, car.failed], [back, rows.filter((r) => r.error === null && r.pick === r.truth).length, rows.filter((r) => r.error !== null).length]);
        }
      }
      const end = scene(OUT_MS + PLAY_MS + ROLL_MS + 1000, still);
      assert.deepEqual([end.flag, end.moving, end.spentUsd, end.answered + end.failed], [true, false, run.spentUsd, run.rows.length]);
      for (const car of end.cars) { const own = run.models.find((m) => m.id === car.model)!; assert.deepEqual([car.right, car.back, car.failed], [own.right, own.asked, own.failed]); }
      assert.deepEqual(end.cars.map((c) => c.right), [...end.cars.map((c) => c.right)].sort((a, b) => b - a));
    }
  });

test("a sector lights as a third of the calls are back, and stays lit. The flag waves once", () => {
  const { replay, scene } = at();
  const seen = new Set<string>();
  const waves: boolean[] = [];
  for (let ms = OUT_MS; ms < OUT_MS + PLAY_MS + 8000; ms += 33) {
    const s = scene(ms);
    const back = s.cars.reduce((n, c) => n + c.back, 0);
    assert.deepEqual(s.sectors, [1, 2, 3].map((k) => back >= Math.ceil((replay.calls * k) / 3)), `${ms}: the sector and the counts are of one reading`);
    seen.add(s.sectors.map(Number).join(""));
    waves.push(s.wave !== null);
  }
  assert.deepEqual([...seen], ["000", "100", "110", "111"]);
  assert.equal(waves.filter((w, i) => w && !waves[i - 1]).length, 1);
  assert.ok(Math.abs(waves.filter(Boolean).length * 33 - WAVE_MS) < 100);
});

test("less motion: no lights, and no wave", () => {
  const { scene } = at();
  for (let ms = 0; ms < PLAY_MS + 3000; ms += 111) assert.deepEqual([scene(ms, true).lights, scene(ms, true).wave], [0, null]);
});

test("a race that stopped part way ends where it stopped", () => {
  const run = made("sort");
  const cut = { ...run, rows: run.rows.filter((r) => !(r.model === "x/two" && Number(r.case.split("#")[1]) > 30)) };
  assert.deepEqual(at(cut).scene(60_000).cars.map((c) => c.back).sort(), [30, 40]);
});
