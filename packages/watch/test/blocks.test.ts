import assert from "node:assert/strict";
import { test } from "node:test";

import { watchTest } from "../src/app.ts";
import { carbon120, carbon80 } from "../src/block-data.ts";
import { eighths } from "../src/carbon.ts";
import { TRACKS } from "../src/copied/lap-tracks.ts";
import { LOOKS } from "../src/looks.ts";
import { replayOf } from "../src/replay.ts";
import { OUT_MS } from "../src/scene.ts";
import { createStage } from "../src/stage.ts";
import { planOf } from "../src/staging.ts";
import { made } from "./races.ts";

const run = made("sort", { cases: 150, models: ["x/one", "x/two", "x/three"] });
const options = { run, kept: "example", date: "Dec 19, 2026", madeUp: false, blocks: true };
const silver = ["", "#13151a", "#22252b", "#32353b", "#484b52", "#62666e", "#848990", "#a7acb4", "#c4c8cf", "#dfe2e6", "#fdfefe"];

test("Squares reproduces every opaque Carbon pixel and both independent halves on the real Follow screen", () => {
  for (const [columns, rows, lines, top] of [[120, 38, carbon120, 12], [80, 24, carbon80, 6]] as const) {
    for (const look of ["night", "paper"] as const) {
      const { app } = watchTest({ ...options, look }, { columns, rows });
      app.advance(1);
      app.press("x");
      app.advance(1);
      app.advance(OUT_MS + 4549);
      app.press("t");
      app.advance(0);
      const accents = look === "night"
        ? [["#84458e", "#e879f9", "#f1adfb"], ["#5f811a", "#a6e22e", "#c9ed80"]]
        : [["#4f245b", "#8a3fa0", "#b88ac5"], ["#1e410f", "#35721a", "#84a973"]];
      for (const [i, accent] of accents.entries()) {
        app.press(String(i + 2));
        app.advance(0);
        const palette = [...silver, ...accent];
        let pairs = 0;
        lines.forEach((line, y) => {
          for (let x = 0; x < line.length; x++) {
            if (line[x] === ".") continue;
            const row = y + top;
            const c = app.cell(x, row >> 1) as { text: string; fg: string; bg: string };
            const mask = eighths.indexOf(c.text);
            assert.ok(mask >= 0);
            if (mask === 15) pairs++;
            const color = palette[parseInt(line[x]!, 16)];
            for (let i = (row & 1) * 4; i < (row & 1) * 4 + 4; i++)
              assert.equal(mask & (1 << i) ? c.fg : c.bg, color, `${columns} ${look} at ${x},${y}`);
          }
        });
        assert.ok(pairs > 500, "top and bottom are shaded independently");
      }
    }
  }
});

test("Squares changes the paint only, through a resize, camera cuts, track changes and a return to Dots", () => {
  const plan = planOf(replayOf(run));
  const dots = createStage(plan, false, true), squares = createStage(plan);
  for (const [columns, rows] of [[44, 19], [80, 32], [120, 28]] as const)
    for (const camera of ["director", "focus", "chase", "circuit"] as const)
      for (const at of [0, 4550, 12000, squares.duration]) {
        const args = { columns, rows, camera, selected: 1, at, look: at ? LOOKS.night : LOOKS.paper, track: TRACKS[at ? 0 : 2]! };
        const a = dots.frame(args);
        const b = squares.frame({ ...args, blocks: true });
        assert.deepEqual(b.view, a.view);
        assert.deepEqual(b.screen, a.screen);
        assert.deepEqual(b.state.scene, a.state.scene);
        assert.ok(b.art);
        assert.equal(b.art.track.place, args.track.place);
        assert.ok(!b.art.samples.includes(0), "no holes in the coloured track or map");
        assert.equal(squares.frame(args).art, undefined);
      }
});

test("NO_COLOR Squares keeps shapes and model names without relying on the background colour", () => {
  const { app } = watchTest({ ...options, look: "night" }, { columns: 120, rows: 38, colors: "none" });
  app.advance(1);
  app.press("x");
  app.advance(1);
  app.advance(OUT_MS + 4549);
  app.press("t");
  app.advance(0);
  const text = app.screen().slice(3, 31).join("\n");
  assert.match(text, /[\u{1CD00}-\u{1CDE5}]/u);
  assert.doesNotMatch(text, /[\u2800-\u28FF]/);
  for (const code of ["ONE", "TWO", "THREE"]) assert.ok(text.includes(code));
});

test("all sixteen circuits keep their own paint across track, map, look and camera changes", () => {
  const stage = createStage(planOf(replayOf(run)));
  const trims = new Set<number>();
  for (const track of TRACKS) {
    const args = { columns: 80, rows: 32, at: 4550, track, look: LOOKS.night, blocks: true };
    const paint = (camera: "director" | "circuit", look = args.look) => {
      const { art } = stage.frame({ ...args, camera, look });
      assert.ok(art);
      assert.equal(art.track.place, track.place);
      assert.equal(art.samples.length, args.columns * args.rows * 8);
      assert.ok(!art.samples.includes(0), track.place);
      trims.add(art.track.trim[0]!);
      return art.samples.slice();
    };
    const original = paint("director");
    const map = paint("circuit");
    assert.notDeepEqual(map, original);
    assert.notDeepEqual(paint("circuit", LOOKS.paper), map);
    assert.deepEqual(paint("director"), original);
    assert.deepEqual(paint("circuit"), map);
    assert.deepEqual(paint("director"), original);
  }
  assert.equal(trims.size, 5);
});

test("the painted kerb repeats at the lap seam and the chevrons run in the direction of travel", () => {
  const stage = createStage(planOf(replayOf(run)));
  const { art } = stage.frame({ columns: 120, rows: 28, track: TRACKS[0]!, at: 4550, look: LOOKS.night, blocks: true });
  assert.ok(art);
  const sample = (a: number, d: number, bend = 0) => art.track.sample(a, a, 5.5 + d, d, art.track.trim[3]!, 0.05, bend);
  for (const d of [0.37, 0.99, 1.81, 2.44, 3.15]) assert.equal(sample(0.35, d), sample(1800.35, d));
  assert.equal(sample(9.85, 2.05), art.track.trim[2]);
  assert.equal(sample(9.85, 1.5), art.track.trim[0]);
  assert.equal(sample(9.35, 1.5), art.track.trim[2]);
  assert.equal(sample(9.85, 2.05, 0.12), art.track.trim[0]);
});
