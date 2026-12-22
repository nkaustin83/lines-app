// What the new drawing must never bend, on a race that was really run: the board is the race's own at every moment, the road agrees with it
// where it counts, no car lies over another, and whatever key is pressed the numbers are those of that very moment. Nate's order of Dec 20:
// "Preserve the integrity of real race results, counts, costs, positions and winners."
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { parseRaceRun, type RaceRun } from "@eve-lines/race/run";

import { watchTest } from "../src/app.ts";
import { TRACKS } from "../src/copied/lap-tracks.ts";
import { LOOKS } from "../src/looks.ts";
import { nameOf } from "../src/page.ts";
import { backBy, replayOf } from "../src/replay.ts";
import { OUT_MS, sceneAt } from "../src/scene.ts";
import { createStage } from "../src/stage.ts";
import { planOf } from "../src/staging.ts";
import { made } from "./races.ts";

const models = (n: number) => Array.from({ length: n }, (_, i) => `x/m${i + 1}`);
const RACES = {
  two: made("flag", { models: models(2), cases: 150 }),
  three: made("sort", { models: models(3), cases: 440, failed: 40 }),
  eight: made("flag", { models: models(8), cases: 60 }),
  alone: made("rate", { models: models(1) }),
  short: made("flag", { models: models(3), cases: 3 }),
};
const STAGES = Object.entries(RACES).map(([name, run]) => { const plan = planOf(replayOf(run)); return { name, run, plan, stage: createStage(plan, false) }; });
const size = { columns: 120, rows: 28, look: LOOKS.night };
/** Where only the places of the cars are looked at, and not the picture. */
const small = { ...size, columns: 40, rows: 10 };
/** A car in the close-up, in units of the road: carbonAt draws it this long, and 0.356 of that wide. */
const [LONG, WIDE] = [5.8, 5.8 * 0.356];
type Box = { readonly x: number; readonly y: number; readonly a: number };
/** How deep two turned boxes lie over each other, or 0. */
function deep(a: Box, b: Box, long: number, wide: number): number {
  let least = Infinity;
  for (const turn of [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2]) {
    const [x, y] = [Math.cos(turn), Math.sin(turn)];
    const half = (p: Box) => (Math.abs(Math.cos(p.a) * x + Math.sin(p.a) * y) * long + Math.abs(Math.cos(p.a) * y - Math.sin(p.a) * x) * wide) / 2;
    least = Math.min(least, half(a) + half(b) - Math.abs((a.x - b.x) * x + (a.y - b.y) * y));
  }
  return Math.max(0, least);
}
const order = (cars: readonly { readonly id: number; readonly d: number }[]) => [...cars].sort((a, b) => b.d - a.d).map((c) => c.id);

test("at every moment of the film the board is the race's own: each count is what was back by then, and no row has fewer right than the one under it", () => {
  for (const { name, plan, stage } of STAGES)
    for (let at = 0; at <= stage.duration + 500; at += 50) {
      const { scene, t } = stage.frame({ ...size, track: TRACKS[0]!, at, camera: "circuit" }).state;
      const read = plan.readings.findLast((r) => r <= t) ?? 0;
      assert.ok(t - read <= 250 || t >= plan.replay.lasts, "the board is never older than a quarter of a second");
      scene.cars.forEach((c, i) => {
        const lane = plan.replay.lanes[c.car]!;
        const back = backBy(lane, read);
        assert.deepEqual([c.right, c.answered, c.failed], [lane.right[back], back - lane.failed[back]!, lane.failed[back]], `${name} at ${at}`);
        assert.ok(i === 0 || scene.cars[i - 1]!.right >= c.right, `${name} at ${at}: ${scene.cars.map((x) => x.right)}`);
      });
    }
});

test("on all 16 circuits the road has the board's order at each sector line and at the flag, and no car goes backwards or leaves the road", () => {
  for (const { name, plan, stage } of STAGES)
    for (const track of TRACKS) {
      for (const line of plan.lines) {
        const { cars, scene } = stage.frame({ ...size, track, at: stage.filmTime(line), camera: "chase" }).state;
        assert.deepEqual(order(cars), scene.cars.map((c) => c.car), `${name}, ${track.place} at ${line}`);
      }
      const last = new Map<number, number>();
      for (let at = 0; at <= stage.duration; at += 200)
        for (const c of stage.frame({ ...small, track, at, camera: "chase" }).state.cars) {
          assert.ok(c.d >= (last.get(c.id) ?? -Infinity) - 0.01, `${name}, ${track.place} at ${at}: car ${c.id} goes back`);
          assert.ok(Math.abs(c.v) < 5.5 - WIDE / 2, `${name}, ${track.place} at ${at}: car ${c.id} is off the road`);
          last.set(c.id, c.d);
        }
    }
});

test("on all 16 circuits no car lies over another, close by or from above, from the lights to the flag", () => {
  for (const { name, stage } of STAGES.filter((s) => s.name !== "alone"))
    for (const track of TRACKS)
      for (let at = 0; at <= stage.duration; at += at < 2_500 ? 100 : 400) {
        const { cars } = stage.frame({ ...small, track, at, camera: "chase" }).state;
        for (const [i, a] of cars.entries()) for (const b of cars.slice(i + 1)) assert.ok(deep(a, b, LONG, WIDE) < 0.12, `${name}, ${track.place} at ${at}: ${a.id} over ${b.id}`);
        for (const [columns, rows] of [[120, 28], [80, 14], [68, 17]] as const) {
          const marks = stage.frame({ ...size, columns, rows, track, at, camera: "circuit" }).screen as { x: number; y: number; angle: number; len: number; id: number }[];
          for (const [i, a] of marks.entries())
            for (const b of marks.slice(i + 1)) {
              const len = Math.min(a.len, b.len);
              // From above a car is a marker of a few dots. Two may touch at the edge, and each keeps its middle.
              assert.ok(deep({ ...a, a: a.angle }, { ...b, a: b.angle }, len, len * 0.356) < 0.3 * len, `${name}, ${track.place} at ${at}, ${columns} by ${rows}: ${a.id} over ${b.id} from above`);
            }
        }
      }
});

const open = (run: RaceRun, how: { madeUp?: boolean; kept?: string; still?: boolean } = {}, columns = 120, rows = 38) => {
  const { app } = watchTest({ run, kept: "cases/race/one.json", madeUp: false, look: "night", date: "Dec 19, 2026", ...how }, { columns, rows });
  app.advance(1);
  return app;
};
/** The moment of the film the screen says, from its own clock. */
const clockOf = (screen: readonly string[]): number => {
  // The stacked replay is centred when the terminal is wider than 120 columns.
  const [, m, s, ms] = screen.map((l) => /^\s*[Ⅱ▷] (\d\d):(\d\d)\.(\d\d\d)/.exec(l)).find(Boolean) ?? [];
  assert.ok(ms, screen.join("\n"));
  return Number(m) * 60_000 + Number(s) * 1_000 + Number(ms);
};
const boardOf = (screen: readonly string[]) => screen.map((l) => /(?:^ *|│ )(\d\d) {2}[▌▶]\s*(\S+)\s+(\d+)\s+(\d+)\s/.exec(l)).filter((m) => m !== null).map((m) => [m[2], Number(m[3]), Number(m[4])]);

test("pause, seek, the next pass, another circuit, another camera, a resize and more: after each key the numbers are those of the moment the clock says", () => {
  for (const run of [RACES.two, RACES.three]) {
    const plan = planOf(replayOf(run)), stage = createStage(plan, false);
    const app = open(run);
    const ids = run.models.map((m) => m.id);
    app.press("x");
    app.advance(OUT_MS + 700);
    let n = 7;
    const keys = ["p", "right", "space", "c", "left", "space", "r", "=", "p", "space", "l", "1", "d", "m", "p", "m", "-", "down", "space", "t", "right"];
    let seen = 0;
    for (let i = 0; i < 160; i++) {
      n = (n * 1103515245 + 12345) % 2147483648;
      app.press(keys[n % keys.length]!);
      app.advance([1, 16, 330, 1700][n % 4]!);
      if (i % 9 === 0) app.resize([120, 100, 80, 170][(n >> 4) % 4]!, [38, 32, 24, 46][(n >> 4) % 4]!);
      app.advance(1);
      // The look turns with one black frame, which says nothing.
      if (app.screen().every((l) => l.trim() === "")) app.advance(130);
      const screen = app.screen();
      const clock = clockOf(screen);
      const { cars } = sceneAt(plan.replay, plan, stage.raceTime(clock), { still: true });
      const said = boardOf(screen);
      const want = cars.map((c) => [nameOf(ids[c.car]!, ids), c.right, c.answered]);
      // The clock says thousandths, and the board turns at one: so either side of it is that moment.
      const near = [-1, 1].map((d) => sceneAt(plan.replay, plan, stage.raceTime(clock + d), { still: true }).cars.map((c) => [nameOf(ids[c.car]!, ids), c.right, c.answered]));
      assert.ok([want, ...near].some((w) => JSON.stringify(w) === JSON.stringify(said)), `press ${i} at ${clock}: ${JSON.stringify(said)} and not ${JSON.stringify(want)}`);
      seen++;
    }
    assert.ok(seen > 90, `${seen} screens were read`);
  }
});

test("Up and Down follow the model one row up or down the board as it stands, and go round at its ends, while a number keeps its model", () => {
  const shipped = parseRaceRun(JSON.parse(readFileSync(new URL("../../shapes/examples/race.made-up.json", import.meta.url), "utf8")));
  const races = [
    { run: shipped, how: { madeUp: true, kept: "packages/shapes/examples/race.made-up.json" }, moments: [4_550, 14_400, 60_000] },
    { run: RACES.three, how: {}, moments: [700, 9_000, 60_000] },
    { run: RACES.eight, how: {}, moments: [4_000, 15_000, 60_000] },
  ];
  let turned = 0;
  for (const { run, how, moments } of races)
    for (const at of moments) {
      const app = open(run, how);
      const key = (k: string) => { app.press(k); app.advance(1); };
      key("x");
      app.advance(OUT_MS + at);
      // Paused, or at the flag, the board stands: each press is held to the very rows a person sees.
      if (/ Ⅱ|^Ⅱ/.test(app.screen().join("\n"))) key("space");
      const ids = run.models.map((m) => m.id);
      const names = ids.map((id) => nameOf(id, ids));
      const followed = () => names.findIndex((n) => app.screen().join("\n").includes(`FOLLOW / ${n.toUpperCase()}`));
      const marked = () => app.screen().map((l) => /(?:^ *|│ )(?:\d\d|--) {2}▶\s*(\S+)/.exec(l)?.[1]).filter(Boolean);
      // The rows a person sees. Eight models do not all fit, so there the rest of the order is the race's own at that moment.
      const rows = app.screen().map((l) => /(?:^ *|│ )(?:\d\d|--) {2}[▌▶]\s*(\S+)\s+\d+\s+\d+\s/.exec(l)?.[1]).filter((n) => n !== undefined).map((n) => names.indexOf(n));
      const plan = planOf(replayOf(run)), film = createStage(plan, false);
      const board = rows.length === ids.length ? rows : sceneAt(plan.replay, plan, film.raceTime(Math.min(at, film.duration)), { still: true }).cars.map((c) => c.car);
      assert.ok(rows.length >= 3 && rows.every((id, i) => id === board[i]), `${rows} is the top of ${board}`);
      assert.deepEqual([...board].sort((a, b) => a - b), ids.map((_, i) => i));
      if (board.some((id, i) => id !== i)) turned++;
      for (const [from, step, k] of [[0, 1, "down"], [2, -1, "up"]] as const) {
        key(String(from + 1));
        assert.equal(followed(), from, "a number follows its own model, wherever it stands");
        for (let i = 1; i <= ids.length + 1; i++) {
          key(k);
          const want = board[(((board.indexOf(from) + step * i) % ids.length) + ids.length) % ids.length]!;
          assert.equal(followed(), want, `${k} ${i} from ${names[from]} at ${at}, on the board ${board.map((id) => names[id])}: ${names[followed()]} and not ${names[want]}`);
          assert.deepEqual(marked(), [names[want]], "and the marker is on its row");
        }
        // Off again, so the next number is not a second press of the same one.
        key("d");
      }
    }
  assert.ok(turned >= 5, `the board stood in another order than the race's file at ${turned} of 9 moments`);
});

test("in still motion Up and Down go by the board on the screen, which stands for half a second, and not by one that is not shown yet", () => {
  const shipped = parseRaceRun(JSON.parse(readFileSync(new URL("../../shapes/examples/race.made-up.json", import.meta.url), "utf8")));
  // Moments inside a half second whose board changed after it began: the screen still shows the board of its start.
  const races = [
    { run: shipped, how: { madeUp: true, kept: "packages/shapes/examples/race.made-up.json" }, moments: [5_750, 11_460, 19_300, 25_900, 36_200] },
    { run: RACES.three, how: {}, moments: [800, 6_430] },
  ];
  for (const { run, how, moments } of races)
    for (const at of moments) {
      const names = run.models.map((m) => nameOf(m.id, run.models.map((x) => x.id)));
      const board = (app: ReturnType<typeof open>) => app.screen().map((l) => /(?:^ *|│ )\d\d {2}([▌▶])\s*(\S+)\s+\d+\s+\d+\s/.exec(l)).filter((m) => m !== null).map((m) => ({ name: m[2]!, marked: m[1] === "▶" }));
      const at0 = (ms: number) => {
        const app = open(run, { ...how, still: true });
        app.advance(ms);
        return app;
      };
      const rows = board(at0(at)).map((r) => r.name);
      assert.deepEqual(rows, board(at0(Math.floor(at / 500) * 500)).map((r) => r.name), "the screen stands at the start of its half second");
      assert.notDeepEqual(rows, board(at0(Math.ceil(at / 500) * 500)).map((r) => r.name), "and the board changes before the next one");
      for (const [from, name] of names.entries())
        for (const [k, step] of [["down", 1], ["up", -1]] as const) {
          const app = at0(at);
          for (const key of [String(from + 1), k]) {
            app.press(key);
            app.advance(0);
          }
          const seen = board(app);
          assert.deepEqual(seen.map((r) => r.name), rows, "the screen has not moved on");
          const want = rows[(rows.indexOf(name) + step + rows.length) % rows.length];
          assert.deepEqual(seen.filter((r) => r.marked).map((r) => r.name), [want], `${k} from ${name} at ${at}, on the board ${rows}`);
        }
    }
});

test("the clock goes as time goes, stands while paused, is at the pass after the key for it, and is not moved by another circuit, camera or look", () => {
  const stage = createStage(planOf(replayOf(RACES.three)), false);
  const app = open(RACES.three);
  const clock = () => clockOf(app.screen());
  const key = (k: string) => { app.press(k); app.advance(1); };
  const near = (a: number, b: number, why: string) => assert.ok(Math.abs(a - b) <= 20, `${why}: ${a} and not ${b}`);
  key("x");
  app.advance(OUT_MS + 500);
  let was = clock();
  app.advance(1_000);
  near(clock(), was + 1_000, "a second goes by");
  const pass = stage.moves.find((m) => m.time > clock() + 1_750)!;
  key("p");
  near(clock(), Math.max(0, pass.time - 1_630), "just before the next pass");
  key("=");
  was = clock();
  app.advance(1_000);
  near(clock(), was + 1_500, "at one and a half times");
  key("space");
  was = clock();
  for (const k of ["right", "left", "c", "c", "1", "d", "l", "t"]) {
    key(k);
    app.advance(700);
    assert.equal(clock(), was, `paused, and ${k} was pressed`);
  }
});

test("only the race that ships with Lines is shown in the approved order: one a person kept is shown in its own, be it the very same race", () => {
  const kept = "packages/shapes/examples/race.made-up.json";
  const run = parseRaceRun(JSON.parse(readFileSync(new URL(`../../../${kept}`, import.meta.url), "utf8")));
  const plan = planOf(replayOf(run)), stage = createStage(plan, false), ids = run.models.map((m) => m.id);
  const middle = (how: { madeUp?: boolean; kept?: string }, film: number) => {
    const app = open(run, how);
    app.press("x");
    app.advance(OUT_MS + film);
    app.press("space");
    app.advance(1);
    return { board: boardOf(app.screen()), clock: clockOf(app.screen()) };
  };
  for (const film of [6_000, 14_000, 21_000]) {
    for (const how of [{}, { kept }, { madeUp: true }] as const) {
      const { board, clock } = middle(how, film);
      assert.deepEqual(board, sceneAt(plan.replay, plan, stage.raceTime(clock), { still: true }).cars.map((c) => [nameOf(ids[c.car]!, ids), c.right, c.answered]), JSON.stringify(how));
    }
  }
  assert.notDeepEqual(middle({ madeUp: true, kept }, 14_000).board, middle({}, 14_000).board, "and the one that ships is in the approved one");
});

test("at the flag every car stands on the circuit from above, in its own color", () => {
  for (const { name, plan, stage } of STAGES)
    for (const track of TRACKS) {
      const { grid, screen } = stage.frame({ ...size, track, at: stage.duration, camera: "circuit" });
      assert.equal(screen.length, plan.grid.length);
      for (const { id, x, y } of screen) {
        const [col, row] = [Math.floor(x / 2), Math.floor(y / 4)];
        const round = [-1, 0, 1].flatMap((j) => [-2, -1, 0, 1, 2].map((i) => (row + j) * grid.cols + col + i));
        assert.ok(round.filter((i) => grid.mask[i] && grid.fg[i] === LOOKS.night.cars[id % LOOKS.night.cars.length]).length >= 2, `${name}, ${track.place}: car ${id}`);
      }
    }
});

test("however many calls failed, each number on the board stands by itself, at every size", () => {
  for (const failed of [0, 1, 9, 10, 99, 100, 999])
    for (const [columns, rows] of [[80, 24], [100, 32], [120, 38], [170, 46]] as const)
      for (const answered of [45, 4_000]) {
        const base = made("flag", { models: ["x/one", "x/two"], cases: answered + failed });
        // The second model fails on its first `failed` cases.
        let n = 0;
        const run = { ...base, rows: base.rows.map((r) => (r.model === "x/two" && n++ < failed ? { ...r, pick: null, error: "timeout" } : { ...r, pick: r.pick ?? r.truth, error: null })) };
        const app = open(run as RaceRun, {}, columns, rows);
        app.press("x");
        app.advance(120_000);
        const right = run.rows.filter((r) => r.model === "x/two" && r.error === null && r.pick === r.truth).length;
        const row = app.screen().map((l) => l.slice(columns === 170 ? 100 : 0)).find((l) => /\d\d {2}.\s*two /.test(l))!;
        const want = failed ? new RegExp(`\\s${right}\\s+${answered}\\s+${failed} fail(ed)?(\\s|$)`) : new RegExp(`\\s${right}\\s+${answered}\\s`);
        assert.match(row, want, `${failed} failed of ${answered + failed}, ${columns} by ${rows}: ${row}`);
      }
});

/** A race to its end, at a size. */
const atTheEnd = (run: RaceRun, columns = 100, rows = 32) => {
  const app = open(run, {}, columns, rows);
  app.press("x");
  app.advance(120_000);
  return { app, said: app.screen().join("\n").replace(/[ \t]+/g, " ") };
};
const withRows = (run: RaceRun, change: (r: RaceRun["rows"][number]) => Partial<RaceRun["rows"][number]>): RaceRun => {
  const rows = run.rows.map((r) => ({ ...r, ...change(r) }));
  return { ...run, rows, spentUsd: rows.reduce((n, r) => n + (r.usd ?? 0), 0) };
};

test("where every call failed, or no one was right, nobody has won: no first place, no color of one, and it says why", () => {
  for (const [columns, rows] of [[80, 24], [100, 32], [120, 38], [170, 46]] as const) {
    const failed = atTheEnd(withRows(RACES.two, () => ({ pick: null, usd: null, error: "timeout" })), columns, rows);
    assert.match(failed.said, /No model answered\. Every call failed\./);
    const wrong = atTheEnd(withRows(RACES.two, () => ({ pick: "none", error: null })), columns, rows);
    assert.match(wrong.said, /No model was right on any case\./);
    for (const { app, said } of [failed, wrong]) {
      assert.doesNotMatch(said, / P1 |right on \d/);
      const board = app.screen().map((l) => /(?:^|│ )(\S\S) {2}[▌▶] +\S+ /.exec(l)).filter((m) => m !== null);
      assert.deepEqual(board.map((m) => m[1]), ["--", "--"], said);
      assert.doesNotMatch(app.screen().slice(0, -6).join("\n"), / 0[12] +(ONE|TWO)\b/, "nor on a car");
      for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) { const { fg, bg } = app.cell(x, y); assert.ok(app.screen()[y]!.includes("FINISH") || ![fg, bg].includes(LOOKS.night.gold as never), `gold at ${x}, ${y}`); }
    }
  }
});

test("the winner is named whole where there is room, and two long names that differ at the end never read the same", () => {
  const long = ["some-maker/a-very-long-model-name-of-theirs-2026-12-01", "some-maker/a-very-long-model-name-of-theirs-2026-12-02"];
  const run = made("flag", { models: long });
  assert.match(atTheEnd(run, 120, 38).said, /a-very-long-model-name-of-theirs-2026-12-0\d was right on \d+ of \d+\./);
  for (const [columns, rows] of [[80, 24], [100, 32], [120, 38]] as const) {
    const { app, said } = atTheEnd(run, columns, rows);
    assert.match(said, /12-0\d was right on/);
    const names = app.screen().map((l) => /(?:^|│ )0\d {2}[▌▶] (\S+) /.exec(l)?.[1]).filter(Boolean);
    assert.equal(new Set(names).size, 2, names.join());
    assert.ok(names.every((n) => /[12]$/.test(n!)), names.join());
  }
});

test("one is one, a cost that nobody said is not said to be nothing, and the clock says it is the replay's", () => {
  const one = made("flag", { models: ["x/one"], cases: 1 });
  for (const [columns, rows] of [[100, 32], [170, 46]] as const) assert.match(atTheEnd(one, columns, rows).said, /1 case · 1 model\b(?!s)/);
  assert.match(atTheEnd(withRows(RACES.two, () => ({ usd: null }))).said, /Spent not known/);
  let n = 0;
  assert.match(atTheEnd(withRows(RACES.two, (r) => (n++ % 2 ? { usd: null } : { usd: r.usd }))).said, /Spent \d+\.\d\d¢\+/);
  assert.match(atTheEnd(withRows(RACES.two, () => ({ usd: 0 }))).said, /Spent 0\.00¢\s/);
  for (const [columns, rows] of [[80, 24], [100, 32], [120, 38], [170, 46]] as const) assert.match(atTheEnd(RACES.two, columns, rows).said, /\d\d:\d\d\.\d{3} replay 1×/);
});

test("paused, a car says its place only where the road has it there too, and the model a person follows is always on the board", () => {
  const even = made("flag", { models: models(9), cases: 60 });
  const plan = planOf(replayOf(even)), stage = createStage(plan, false);
  let [numbered, bare] = [0, 0];
  for (let film = 2_000; film < 30_000; film += 700) {
    const app = open(even);
    app.press("x");
    app.advance(OUT_MS + film);
    app.press("space");
    app.press("c");
    app.advance(1);
    const screen = app.screen();
    const { cars, scene } = stage.frame({ ...size, track: TRACKS[0]!, at: clockOf(screen), camera: "chase" }).state;
    const road = order(cars);
    for (const [, place, name] of screen.slice(3, 27).join("\n").matchAll(/ (\d\d) {2}(M\d)\b/g)) {
      numbered++;
      const car = even.models.findIndex((m) => m.id === `x/${name!.toLowerCase()}`);
      assert.deepEqual([scene.cars[Number(place) - 1]!.car, road[Number(place) - 1]], [car, car], `at ${film}`);
    }
    bare += road.some((id, i) => scene.cars[i]!.car !== id) ? 1 : 0;
  }
  assert.ok(numbered > 10 && bare > 3, `${numbered} numbers, ${bare} moments where the two differ`);
  for (let i = 1; i <= 9; i++) {
    const app = open(even);
    app.press("x");
    app.advance(OUT_MS + 9_000);
    app.press(String(i));
    app.advance(1);
    assert.ok(app.screen().some((l) => new RegExp(`(?:^|│ )0\\d {2}▶ m${i} `).test(l)), app.screen().slice(-9).join("\n"));
    assert.match(app.screen().join("\n"), /\+ 4 more models/);
  }
});

test("a pass is told by the model's name where its code is only a number", () => {
  const run = made("flag", { models: ["x/jev-1.16.0", "x/jev-1.14.0"], cases: 150 });
  const swapped = { ...run, rows: run.rows.map((r) => ({ ...r, error: null, pick: (Math.floor((Number(r.case.split("#")[1]) + 9) / 19) % 2 === 0) === r.model.endsWith("16.0") ? r.truth : "none" })) };
  const app = open(swapped as RaceRun);
  app.press("x");
  app.advance(OUT_MS);
  app.press("p");
  app.advance(1_800);
  assert.match(app.screen().join("\n"), /↑ P1 +jev-1\.1[46]\.0 takes the lead/);
  app.press("c");
  app.press("c");
  app.advance(1);
  assert.match(app.screen().join("\n"), /CHASE \/ JEV-1\.16\.0/);
});

test("two that are level at the flag are said to be, share the first place, and neither is called the winner", () => {
  const level = withRows(made("flag", { cases: 60 }), (r) => ({ error: null, pick: Number(r.case.split("#")[1]) % 4 === (r.model === "x/one" ? 1 : 2) ? "none" : r.truth }));
  for (const [columns, rows] of [[80, 24], [100, 32], [120, 38], [170, 46]] as const) {
    const { app, said } = atTheEnd(level, columns, rows);
    assert.match(said, / P1 +(one and two|two and one) were level, right on 45 each\./);
    assert.doesNotMatch(said, /P1 +(one|two) was right on/);
    const places = app.screen().map((l) => /(?:^|│ )(\d\d) {2}[▌▶] +(?:two|one) /.exec(l)?.[1]).filter(Boolean);
    assert.deepEqual(places, ["01", "01"]);
    assert.match(said, /(one|two): /, "and whose lines they are");
  }
  const three = withRows(made("flag", { cases: 60, models: models(3) }), (r) => ({ error: null, pick: r.truth }));
  assert.match(atTheEnd(three).said, / P1 +3 models were level, right on 60 each\./);
  const behind = withRows(made("flag", { cases: 60, models: models(3) }), (r) => ({ error: null, pick: r.model === "x/m3" || Number(r.case.split("#")[1]) % 2 ? r.truth : "none" }));
  const { app } = atTheEnd(behind);
  assert.deepEqual(app.screen().map((l) => /(?:^|│ )(\d\d) {2}[▌▶] +(m\d) /.exec(l)?.[1]).filter(Boolean), ["01", "02", "02"], "and two level behind the first share the second");
});
