import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseRaceRun } from "@eve-lines/race/run";
import { watchTest } from "../src/app.ts";
import { bits, Braille, carPaint, carbonAt } from "../src/carbon.ts";
import { carbon } from "../src/carbon-data.ts";
import { TRACKS } from "../src/copied/lap-tracks.ts";
import { illustration } from "../src/demo.ts";
import { LOOKS } from "../src/looks.ts";
import { replayOf } from "../src/replay.ts";
import { sceneAt, OUT_MS } from "../src/scene.ts";
import { planOf } from "../src/staging.ts";
import { createStage } from "../src/stage.ts";

const kept = "packages/shapes/examples/race.made-up.json";
const run = parseRaceRun(JSON.parse(readFileSync(new URL("../../../" + kept, import.meta.url), "utf8")));
const sample = illustration(run);
const plan = planOf(replayOf(sample));
const stage = createStage(plan, true);
const size = { columns: 120, rows: 28, look: LOOKS.night, track: TRACKS[0]! };
test("only the fictional illustration has a new case order, keeping every row, total, winner and failure", () => {
  const recorded = { ...run, from: "public" as const };
  assert.equal(illustration(recorded), recorded);
  assert.notEqual(sample, run);
  assert.equal(sample.rows.length, run.rows.length);
  assert.deepEqual(new Set(sample.rows), new Set(run.rows));
  const original = planOf(replayOf(run));
  const result = (p: typeof plan) => {
    const s = sceneAt(p.replay, p, p.replay.lasts, { still: true });
    return [s.cars, s.spentUsd, s.answered, s.failed];
  };
  assert.deepEqual(result(plan), result(original));
  assert.equal(stage.moves.length, 5);
  for (const part of [original, plan]) {
    const replay = createStage(part, part === plan);
    for (const at of part.readings) {
      const frame = replay.frame({ ...size, at: replay.filmTime(at) });
      const expected = sceneAt(part.replay, part, at, { still: true });
      assert.deepEqual(frame.state.scene.cars, expected.cars);
      assert.equal(frame.state.scene.spentUsd, expected.spentUsd);
      assert.deepEqual(frame.state.scene.sectors, expected.sectors);
    }
  }
});

test("all tracks keep the two cars in the duel in shot, on different lines, through all five passes", () => {
  for (const track of TRACKS)
    for (const move of stage.moves) {
      const frame = (delta: number) => stage.frame({ ...size, track, at: move.time + delta });
      const { view, state, screen } = frame(0);
      assert.equal(view.shot, "Duel");
      const a = state.cars[move.attacker],
        b = state.cars[move.defender];
      assert(Math.abs(a.d - b.d) < 0.001);
      assert(Math.hypot(a.x - b.x, a.y - b.y) > 3);
      for (const id of [a.id, b.id]) {
        const car = screen[id];
        assert(car.x >= car.hx && car.x <= 240 - car.hx && car.y >= car.hy && car.y <= 112 - car.hy);
      }
      const before = frame(-900).state.cars,
        after = frame(900).state.cars;
      assert(before[a.id].d < before[b.id].d && after[a.id].d > after[b.id].d);
    }
});
test("Follow preserves the original 120-column Carbon dots and each model's accent in both looks", () => {
  for (const look of Object.values(LOOKS))
    for (let selected = 0; selected < 3; selected++) {
      const { grid } = stage.frame({ ...size, look, selected, camera: "focus", at: 5600 });
      for (let i = 0; i < 120 * 22; i++) {
        const mask = carbon.data.charCodeAt(i * 2) - 0x2800;
        if (mask <= 0) continue;
        const j = i + 120 * 3;
        assert.equal(grid.mask[j], mask);
        if (carbon.data[i * 2 + 1] === "1") assert.equal(grid.fg[j], look.cars[selected]);
      }
    }
});
test("the broadcast can pause, seek a pass, change tracks, cameras, motion and resume even after the flag", () => {
  const { app } = watchTest({ run, kept, madeUp: true, look: "night", date: "Dec 19, 2026" }, { columns: 120, rows: 38 });
  const key = (k: string) => {
    app.press(k);
    app.advance(1);
  };
  const screen = () => app.screen().join("\n");
  app.advance(1);
  key("x");
  app.advance(OUT_MS);
  key("p");
  app.advance(1730);
  assert.match(screen(), /BIRCH takes the lead/);
  assert.match(screen(), /73 \/ 450/);
  key("space");
  const still = screen();
  app.advance(60000);
  assert.equal(still, screen());
  key("right");
  assert.match(screen(), /Silverstone/);
  key("left");
  assert.match(screen(), /Monaco/);
  for (const expected of ["CIRCUIT", "CHASE", "FOLLOW", "DIRECTOR"]) {
    key("c");
    assert(screen().includes(expected));
  }
  key("down");
  assert.match(screen(), /FOLLOW \/ BIRCH-2/);
  key("up");
  key("d");
  key("m");
  key("p");
  assert.match(screen(), /PAUSED/);
  key("m");
  app.resize(170, 42);
  app.advance(1);
  assert.match(screen(), /STANDINGS/);
  key("t");
  assert(!screen().includes("STANDINGS"));
  key("t");
  key("r");
  key("shift+=");
  key("=");
  assert.match(screen(), / 2×/);
  app.advance(25000);
  for (const s of ["447 / 450", "1.34¢", "193 ms", "138 of 150", "FINISH"]) assert(screen().includes(s), s);
  app.advance(60000);
  key("space");
  assert.match(screen(), /START/);
});

test("T moves standings at every size and a resize never changes the viewer's choice or the paused replay", () => {
  const { app } = watchTest({ run, kept, madeUp: true, look: "night", date: "Dec 19, 2026" }, { columns: 80, rows: 24 });
  app.press("x");
  app.advance(OUT_MS + 5600);
  app.press("space");
  app.advance(1);
  const clock = () => app.screen().join("\n").match(/▷ (\d\d:\d\d\.\d{3})/)?.[1];
  const time = clock();
  assert.ok(time);
  const check = (side: boolean) => {
    const screen = app.screen().join("\n");
    assert.equal(screen.includes("STANDINGS"), side);
    assert.equal(/│ CIRCUIT/.test(screen), side);
    assert.equal(/│ 01  ▌/.test(screen), side);
    assert.match(screen, side ? /T +Stack/ : /T +Side/);
    assert.match(screen, /73 \/ 450/);
    assert.equal(clock(), time);
  };
  for (const [columns, rows] of [[80, 24], [120, 38], [170, 46], [100, 32], [80, 24]] as const) {
    app.resize(columns, rows);
    app.advance(1);
    check(true);
    app.press("t");
    app.advance(1);
    check(false);
    app.resize(180, 50);
    app.advance(1);
    check(false);
    app.press("t");
    app.advance(1);
    check(true);
  }
});

test("rotating a reduced Carbon keeps the four tyres, the helmet and its own thin stripes", () => {
  const g = new Braille(96, 48);
  const pal = carPaint(LOOKS.night, LOOKS.night.cars[1]!);
  for (const len of [34, 64, 120, 160]) {
    for (const angle of [0, 0.22, Math.PI / 3, Math.PI / 2, Math.PI, -0.4]) {
      g.clear();
      carbonAt(g, pal, 1, 96, 96, angle, len);
      const near = (u: number, v: number, accent: boolean) => {
        const x = 96 + ((u - 120) * Math.cos(angle) - (v - 42.5) * Math.sin(angle)) * len / 240;
        const y = 96 + ((u - 120) * Math.sin(angle) + (v - 42.5) * Math.cos(angle)) * len / 240;
        for (let j = Math.floor(y) - 2; j <= Math.floor(y) + 2; j++)
          for (let i = Math.floor(x) - 2; i <= Math.floor(x) + 2; i++) {
            const k = (j >> 2) * g.cols + (i >> 1);
            if ((g.mask[k] & bits[(j & 3) * 2 + (i & 1)]) && (g.fg[k] === pal[1]) === accent) return true;
          }
        return false;
      };
      for (const x of [38, 187]) for (const y of [10, 75])
        assert(near(x, y, false), `tyre ${x},${y} at ${len} dots, angle ${angle}`);
      for (const x of [62, 122, 185])
        assert(near(x, 42, true), `accent ${x} at ${len} dots, angle ${angle}`);
    }
  }
});
