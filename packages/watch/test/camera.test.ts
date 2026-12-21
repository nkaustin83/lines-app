// The director over the road, on races that were really run and on the one that ships: the fight at the front is in view, the road is never
// empty, and within one shot the lens glides. A cut moves the lens and never a car.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { parseRaceRun } from "@eve-lines/race/run";

import { TRACKS } from "../src/copied/lap-tracks.ts";
import { illustration } from "../src/demo.ts";
import { LOOKS } from "../src/looks.ts";
import { replayOf } from "../src/replay.ts";
import { createStage } from "../src/stage.ts";
import { planOf } from "../src/staging.ts";
import { made } from "./races.ts";

/** Circuits of every kind, the one with the quickest finish among them. All sixteen were looked at once, on Dec 20, 2026. */
const SOME = TRACKS.filter((t) => ["Monaco", "Silverstone", "Austin", "Baku", "Zandvoort"].includes(t.place));
const ships = illustration(parseRaceRun(JSON.parse(readFileSync(new URL("../../shapes/examples/race.made-up.json", import.meta.url), "utf8"))));
const STAGES = {
  ships: createStage(planOf(replayOf(ships)), true),
  two: createStage(planOf(replayOf(made("flag", { cases: 150 }))), false),
  three: createStage(planOf(replayOf(made("sort", { cases: 150, models: ["x/one", "x/two", "x/three"] }))), false),
};

test("the first two are in view most of the race, and the road is never empty, in both layouts", () => {
  for (const [name, stage] of Object.entries(STAGES))
    for (const [columns, rows] of [[120, 32], [80, 17], [44, 20]] as const) {
      let [n, both] = [0, 0];
      for (const track of SOME)
        for (let at = 0; at <= stage.duration; at += 250) {
          const { screen, grid, state } = stage.frame({ columns, rows, look: LOOKS.night, track, at, camera: "director" });
          const seen = new Set((screen as { id: number; x: number; y: number }[]).filter((c) => c.x > 0 && c.y > 0 && c.x < grid.w && c.y < grid.h).map((c) => c.id));
          const front = [...state.cars].sort((a, b) => b.d - a.d).slice(0, 2);
          assert.ok(seen.size > 0, `${name}, ${track.place} at ${at}: an empty road`);
          n++;
          if (front.every((c) => seen.has(c.id))) both++;
        }
      assert.ok(both / n > 0.8, `${name}, ${columns} by ${rows}: ${((100 * both) / n).toFixed(0)}%`);
    }
});

test("within a shot the lens glides, from one frame to the next, and the shots are long enough to be seen", () => {
  for (const [name, stage] of Object.entries(STAGES)) {
    stage.cuts.forEach(([from], i) => assert.ok((stage.cuts[i + 1]?.[0] ?? stage.duration) - from > 600, `${name}: the cut at ${from}`));
    for (const track of SOME) {
      let was = { cut: -1, x: 0, y: 0, angle: 0 };
      for (let at = 0; at <= stage.duration; at += 50 / 3) {
        const { view } = stage.frame({ columns: 48, rows: 13, look: LOOKS.night, track, at, camera: "director" });
        const cut = stage.cuts.findLastIndex(([from]) => from <= at);
        if (view.map) { was = { ...was, cut: -1 }; continue; }
        const { x, y } = view.center;
        if (was.cut === cut) {
          assert.ok(Math.hypot(x - was.x, y - was.y) < 0.14 * view.across, `${name}, ${track.place} at ${at.toFixed(0)}: ${view.shot} jumps`);
          assert.ok(Math.abs(Math.atan2(Math.sin(view.angle - was.angle), Math.cos(view.angle - was.angle))) < 0.12, `${name}, ${track.place} at ${at.toFixed(0)}: ${view.shot} turns at once`);
        }
        was = { cut, x, y, angle: view.angle };
      }
    }
  }
});

test("the last picture has the winner's whole car in it, however many race, and the lens closes in on it without a jump", () => {
  let mended = 0;
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    const stage = createStage(planOf(replayOf(made("flag", { models: Array.from({ length: n }, (_, i) => `x/m${i + 1}`), cases: 60 }))), false);
    for (const track of TRACKS)
      for (const [columns, rows] of [[120, 32], [100, 26], [80, 17], [44, 20]] as const) {
        const { screen, grid, state } = stage.frame({ columns, rows, look: LOOKS.night, track, at: stage.duration, camera: "director" });
        const car = (screen as { id: number; x: number; y: number; hx: number; hy: number }[]).find((c) => c.id === state.scene.cars[0]!.car)!;
        assert.ok(car.x - car.hx >= 0 && car.x + car.hx <= grid.w && car.y - car.hy >= 0 && car.y + car.hy <= grid.h, `${n} models, ${track.place}, ${columns} by ${rows}: ${car.x.toFixed(0)}, ${car.y.toFixed(0)} of ${grid.w} by ${grid.h}`);
      }
    
    for (const track of TRACKS) {
      let was = 0;
      for (let at = stage.duration - 2_900; at <= stage.duration; at += 50 / 3) {
        const { view } = stage.frame({ columns: 48, rows: 13, look: LOOKS.night, track, at, camera: "director" });
        if (view.map || view.shot !== "Finish" || !("mended" in view && view.mended)) continue;
        mended++;
        // The approved shot changes its width by up to 7% a frame as it fits the field, and then cuts, by two thirds. This one never cuts.
        if (was) assert.ok(Math.abs(view.across / was - 1) < 0.09, `${n} models, ${track.place} at ${at.toFixed(0)}: from ${was.toFixed(0)} to ${view.across.toFixed(0)}`);
        was = view.across;
      }
    }
  }
  assert.ok(mended > 100, "and the mended finish was seen, and held to it");
});
