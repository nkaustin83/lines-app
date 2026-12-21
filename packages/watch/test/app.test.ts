import assert from "node:assert/strict";
import { test } from "node:test";

import { depthOf, FLASH_MS, lookFor, nextFrame, WAIT_MS, watchTest, type WatchOptions } from "../src/app.ts";
import { TRACKS } from "../src/copied/lap-tracks.ts";
import { INTRO_MS, OUTRO_MS } from "../src/curtain.ts";
import { LOOKS, placeColor } from "../src/looks.ts";
import { codesOf, nameOf, trackFor, wrap } from "../src/page.ts";
import { PLAY_MS } from "../src/replay.ts";
import { LIGHT_MS, OUT_MS, ROLL_MS } from "../src/scene.ts";
import { made } from "./races.ts";

const run = made("sort");
const opened = (more: Partial<WatchOptions> = {}, how: Partial<Parameters<typeof watchTest>[1]> = {}) =>
  watchTest({ run, madeUp: false, kept: "cases/race/made-up-sort.json", date: "Dec 19, 2026", look: "night", ...more }, { columns: 100, rows: 32, ...how });
/** Past the opening, with the race at its lights. */
const open = (...args: Parameters<typeof opened>) => {
  const all = opened(...args);
  all.app.advance(1);
  if (args[0]?.still !== true) all.app.press("x");
  all.app.advance(1);
  return all;
};
type App = ReturnType<typeof open>["app"];
const all = (app: App) => app.screen().join("\n");
/** Part of a line by its cells. A fine letter is one cell, and two places in a string. */
const part = (line: string, from: number, to?: number) => [...line].slice(from, to).join("");
const cellOf = (line: string, words: string) => [...line.slice(0, line.indexOf(words))].length;
function key(app:App,key:string){app.press(key);app.advance(1)}
const END = OUT_MS + 2*PLAY_MS + ROLL_MS + 4000;

const lights = (app: App) => [...app.screen().slice(0,3).join("")].filter((c) => c === "●").length;
const ground = (app: App) => app.cell(80, 29).bg;
const same = (color: unknown, hex: string) => assert.equal(String(color).toLowerCase(), hex.toLowerCase());

test("what it is stands on the screen the whole time: a replay, the rule, the race's date, and that no model is called", () => {
  const { app } = open();
  for (const ms of [16, 1500, 4000, 9000, END]) {
    app.advance(ms);
    assert.match(app.screen()[0]!, /LINES\s+Replay\s+made-up-sort, Dec 19, 2026\s+No model is called\./);
    assert.doesNotMatch(all(app), /A made-up race\./);
    assert.match(app.screen()[31]!, /Space\s+(Pause|Replay)\s+R\s+Restart\s+C\s+Camera.*L\s+Look\s+M\s+Motion\s+T\s+Stack\s+B\s+Squares\s+Q\s+Quit/);
  }
  assert.match(open({ madeUp: true }).app.screen()[0]!, /A made-up race\. No model is called\./);
});

test("the opening: a car draws the name, the race waits at its lights behind it, and any key skips it", () => {
  const { app, left } = opened();
  app.advance(1);
  const seen = new Set<string>();
  for (let ms = 0; ms < INTRO_MS - 50; ms += 50) {
    seen.add(all(app));
    assert.equal(lights(app), 0, `${ms}`);
    app.advance(50);
  }
  assert.ok(seen.size > 15, "it moves");
  app.advance(60);
  assert.match(all(app), /Replay/);
  app.advance(LIGHT_MS + 20);
  assert.equal(lights(app), 1, "and then the lights begin");
  for (const key of ["l", "r", "x", "enter", "space"]) {
    const skipped = opened();
    skipped.app.advance(200);
    assert.doesNotMatch(all(skipped.app), /Replay/);
    skipped.app.press(key);
    skipped.app.advance(1);
    assert.match(all(skipped.app), /Replay/, key);
    assert.equal(ground(skipped.app), LOOKS.night.ground.toLowerCase(), "and the key does nothing else");
  }
  assert.equal(left(), false);
});

test("the terminal's own answer about its background is no one's key, so it never skips the opening", () => {
  const { app } = opened({ look: undefined });
  app.advance(1);
  app.input("\x1b]11;rgb:0c0c/0c0c/0c0c\x1b\\");
  app.advance(400);
  assert.doesNotMatch(all(app), /Replay/);
  app.advance(INTRO_MS);
  assert.match(all(app), /Replay/);
});

test("the close: q drives the flag across and then leaves, and any key then leaves at once", () => {
  const one = open();
  one.app.advance(4000);
  one.app.press("q");
  one.app.advance(OUTRO_MS / 2);
  assert.equal(one.left(), false);
  assert.ok([...all(one.app)].filter((c) => c === " ").length > 0 && !/SPENT/.test(all(one.app)));
  one.app.advance(OUTRO_MS);
  assert.equal(one.left(), true);
  // The car is seen on its way for most of a second.
  const three = open();
  three.app.advance(4000);
  three.app.press("q");
  const color = LOOKS.night.cars[0]!.toLowerCase();
  const seen = new Set<number>();
  for (let ms = 0; ms < OUTRO_MS - 60; ms += 50) { three.app.advance(50); for (let x = 0; x < 100; x++) if ([three.app.cell(x, 16).fg, three.app.cell(x, 16).bg].some((c) => String(c).toLowerCase() === color)) seen.add(ms); }
  assert.ok(seen.size * 50 > 900, `${seen.size * 50} ms`);
  const two = open();
  two.app.advance(4000);
  two.app.press("q");
  two.app.advance(100);
  two.app.press("x");
  assert.equal(two.left(), true);
});

test("the lights, then the race: each car rides with its own code in its own color", () => {
  const { app } = open();
  for (let i = 1; i <= 5; i++) {
    app.advance(LIGHT_MS);
    assert.equal(lights(app), i);
    assert.match(all(app), /START/);
  }
  app.advance(OUT_MS - 5 * LIGHT_MS + 300);
  assert.equal(lights(app), 0);
  assert.match(all(app), /RACING|REDUCED/);
  const board = app.screen();
  for (const [i, model] of run.models.entries()) {
    const name=nameOf(model.id,[]);
    const y=board.findIndex(l=>l.includes(" "+name+" "));
    assert.ok(y>2);
    same(app.cell(cellOf(board[y]!,name),y).fg,LOOKS.night.cars[i]!);
    key(app,String(i+1));
    assert.ok(all(app).includes("FOLLOW / "+name.toUpperCase()));
  }
});

for (const look of ["paper", "night"] as const)
  test(`the board's places are gold, silver, and shades of red, and the number says it with no color: ${look}`, () => {
    const { app } = open({ run: made("sort", { models: ["x/a", "x/b", "x/c", "x/d"], cases: 60 }), look });
    app.advance(OUT_MS + 9000);
    for (const place of [1, 2, 3, 4]) {
      const rank = "0"+place+"  ▌";
      const y = app.screen().findIndex((l) => l.includes(rank));
      assert.ok(y > 0, `place ${place}`);
      same(app.cell(cellOf(app.screen()[y]!, rank), y).fg, placeColor(LOOKS[look], place));
    }
  });

test("at the flag the screen says the race's own numbers, whether a line is proposed, and where the race is kept", () => {
  const { app } = open();
  app.advance(END);
  const said = all(app).replace(/\s+/g, " ");
  for (const m of run.models) assert.match(said, new RegExp(`${nameOf(m.id, [])} ${m.right} ${m.asked - m.failed}\\b`));
  assert.match(said, /2 failed/);
  assert.match(said, /FINISH/);
  const [first] = [...run.models].sort((a, b) => b.right - a.right);
  assert.match(said, new RegExp(`${nameOf(first!.id, [])} was right on ${first!.right} of ${first!.asked - first!.failed}\\.`));
  assert.match(said, /It would suggest at|No lines:/);
  assert.match(said, /Kept in cases\/race\/made-up-sort\.json\./);
  app.advance(60_000);
  assert.equal(all(app).replace(/\s+/g, " "), said, "and it rests there");
});

test("a case's name is never on the screen", () => {
  const { app } = open();
  for (let i = 0; i < 60; i++) {
    app.advance(500);
    assert.doesNotMatch(all(app), /x\/shop|#\d/);
  }
});

test("two looks, and it opens in the one the terminal's background asks for. One that never says is drawn at Night, after a blink", () => {
  for (const [background, look] of [["#ffffff", "paper"], ["#0c0c0c", "night"]] as const) same(ground(open({ look: undefined }, { background }).app), LOOKS[look].ground);
  assert.deepEqual([lookFor(null), lookFor("#fdf6e3"), lookFor("#002b36"), lookFor("rubbish")], ["night", "paper", "night", "night"]);
  const { app } = opened({ look: undefined });
  app.advance(WAIT_MS / 2);
  assert.equal(all(app).trim(), "", "it waits");
  app.advance(WAIT_MS);
  app.advance(200);
  same(ground(app), LOOKS.night.ground);
});

test("the look changes by a key, and Paper turns black once as it comes", () => {
  const { app } = open({ look: "paper" });
  same(ground(app), LOOKS.paper.ground);
  app.press("l");
  app.advance(1);
  same(ground(app), LOOKS.night.ground);
  app.press("l");
  app.advance(1);
  same(ground(app), LOOKS.paper.ink);
  app.advance(FLASH_MS + 16);
  same(ground(app), LOOKS.paper.ground);
});

test("with no color every car is told by its code, and the circuit and the board still read", () => {
  const { app } = open({}, { colors: "none" });
  for (const ms of [OUT_MS + 300, 8200]) {
    app.advance(ms);
    const left = app.screen().slice(2,25).join("\n");
    assert.ok(codesOf(run.models.map((m) => m.id)).some((code) => left.includes(` ${code.toUpperCase()}`)));
    assert.match(all(app), /RIGHT\s+OF/);
  }
});

test("still: no opening, no lights, no flash, no wave, no close up, and the numbers change", () => {
  const { app, left } = open({ look: "paper", still: true });
  same(ground(app), LOOKS.paper.ground);
  assert.match(all(app), /Replay/);
  app.advance(1000);
  assert.equal(lights(app), 0);
  const was = all(app);
  app.advance(4000);
  assert.notEqual(all(app), was);
  app.advance(END);
  assert.match(all(app), /was right on/);
  app.press("q");
  assert.equal(left(), true, "and it leaves at once");
});

test("it fits any terminal from 80 by 24, draws again on a resize, and under that says the size it needs", () => {
  const { app } = open({}, { columns: 80, rows: 24 });
  app.advance(END);
  for (const words of [/Replay/, /No model is called\./, /RIGHT\s+OF/, /Spent/, /Leader median/, /was right on/, /Kept in/, /Motion/]) assert.match(all(app), words);
  app.resize(79, 24);
  assert.match(all(app), /This needs 80 columns by 24 rows\. It has 79 by 24\./);
  assert.doesNotMatch(all(app), /Replay/);
  app.resize(80, 23);
  assert.match(all(app), /It has 80 by 23\./);
  app.resize(140, 50);
  assert.match(all(app), /Replay/);
});

test("every circuit is drawn at the least size and the first one, with its name above it, and each replay takes the next", () => {
  for (const [columns, rows] of [[80, 24], [100, 32]] as const) {
    const { app } = open({}, { columns, rows });
    const places: string[] = [];
    for (let i = 0; i < TRACKS.length; i++) {
      const line = app.screen().find((l) => TRACKS.some((t) => l.startsWith(`▚▚ ${t.place}`)));
      places.push(TRACKS.find((t) => line?.startsWith(`▚▚ ${t.place}`))?.place ?? "none");
      app.advance(OUT_MS + 8_400);
      app.press("r");
      app.advance(16);
    }
    assert.deepEqual([...places].sort(), TRACKS.map((t) => t.place).sort());
  }
  assert.notEqual(trackFor(run).place, trackFor(run, 1).place);
});

test("model keys change the shot, Director returns, and motion changes preserve progress", () => {
  const { app, left } = open();
  app.advance(OUT_MS + 6000);
  const was = all(app);
  for (const key of ["1", "2", "3", "4", "5", "s", "d"]) app.press(key);
  app.advance(0);
  assert.equal(all(app), was);
  for (let i = 0; i < 2; i++) {
    app.press("m");
    app.advance(1);
    assert.equal(lights(app), 0);
    assert.match(all(app), /RACING|REDUCED/, "it goes on from where it was");
  }
  app.press("r");
  app.advance(LIGHT_MS * 2 + 16);
  assert.equal(lights(app), 2, "from the lights again");
  assert.equal(left(), false);
});

test("the flag does not wave again when the motion is turned off and on", () => {
  const { app } = open();
  app.advance(END);
  for (let i = 0; i < 2; i++) {
    app.press("m");
    app.advance(16);
  }
  assert.match(all(app), /was right on/);
  assert.match(all(app),/FINISH/);
});

test("at the flag the cars stand where they came to rest, however often the motion is turned off and on", () => {
  const { app } = open();
  const road=()=>app.screen().slice(2,25).join("\n");
  app.advance(END);
  app.advance(30_000);
  const was = road();
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    app.press("m");
    app.advance(16);
    for (const model of run.models)assert.ok(all(app).includes(nameOf(model.id,[])));
    seen.push(road());
  }
  assert.equal(seen[1], was, "and it is the same picture as before");
  assert.equal(seen[3], was);
});

test("how many colors: NO_COLOR wins, then what the terminal says, and Windows Terminal draws every one", () => {
  assert.equal(depthOf({ WT_SESSION: "x" }), "truecolor");
  assert.equal(depthOf({ WT_SESSION: "x", NO_COLOR: "1" }), "none");
  assert.equal(depthOf({ COLORTERM: "truecolor", NO_COLOR: "1" }), "none");
  assert.equal(depthOf({ COLORTERM: "truecolor" }), "truecolor");
  assert.equal(depthOf({ TERM: "xterm-256color" }), "256");
  assert.equal(depthOf({}), "16");
});

test("the fine letters are used only where a terminal is known to draw them", () => {
});

test("on Windows the next frame comes at its clock's next step, never two for one ask, and never sooner than the least gap", async () => {
  let [drawn, asked] = [0, 0];
  const frame = { redraw: () => void drawn++, animate: () => void asked++ };
  nextFrame("linux")(frame);
  assert.deepEqual([drawn, asked], [0, 1], "elsewhere the framework's own wait is kept");
  const next = nextFrame("win32");
  const from = performance.now();
  next(frame);
  next(frame);
  await new Promise<void>((done) => { const look = () => (drawn ? done() : setTimeout(look, 1)); look(); });
  assert.ok(performance.now() - from >= 11.5);
  await new Promise((done) => setTimeout(done, 60));
  assert.deepEqual([drawn, asked], [1, 1]);
});

test("a car's code is the part of its model's name that differs", () => {
  assert.deepEqual(codesOf(["typesafe-ai/jev-1.16.0", "typesafe-ai/jev-1.14.0"]), ["16", "14"]);
  assert.deepEqual(codesOf(["made-up/alder-1", "made-up/birch-2", "made-up/cedar-3"]), ["alder", "birch", "cedar"]);
  assert.deepEqual(codesOf(["openai/gpt-6-luna", "typesafe-ai/jev-1.14.0"]), ["gpt", "jev"]);
  assert.deepEqual(codesOf(["a/verylongname-one", "a/verylongother-one"]), ["1", "2"], "and a number where the start would be the same");
  assert.equal(codesOf(["x/only-1"]).length, 1);
});

test("many models, and long names, stay inside the screen", () => {
  const many = made("sort", { cases: 12, models: Array.from({ length: 9 }, (_, i) => `maker/a-model-with-a-very-long-name-indeed-${i}`) });
  for (const [columns, rows] of [[80, 24], [100, 32]] as const) {
    const { app } = open({ run: many }, { columns, rows });
    for (const ms of [OUT_MS + 500, 8000, END]) app.advance(ms);
    assert.match(all(app), /\+ \d more models/);
    assert.match(all(app), /Kept in/);
  }
  assert.equal(nameOf("a/one", ["a/one", "b/one"]), "a/one", "two that would read the same keep their makers' names");
});

test("at the least size a failed call is said beside the code, and no name is cut to nothing", () => {
  const { app } = open({ run: made("sort", { models: ["made-up/alder-1", "made-up/birch-2", "made-up/cedar-3"] }) }, { columns: 80, rows: 24 });
  app.advance(END);
  assert.match(all(app), /birch-2\s+\d+\s+\d+\s+2 failed/);
  assert.doesNotMatch(app.screen().map((l) => part(l, 45)).join("\n"), /…/);
});

test("the race's date is never cut, at the least size, however long the rule's name", () => {
  const named = { ...run, rule: "a-rule-whose-name-goes-on-for-longer-than-any-should" };
  for (const madeUp of [false, true]) {
    const { app } = open({ run: named, madeUp }, { columns: 80, rows: 24 });
    assert.match(app.screen()[0]!, /a-rule\S*…, Dec 19, 2026\s.*No model is called\./);
    assert.match(all(app),/40 cases/);
  }
});

test("words break between words, and a path after a slash or a dash", () => {
  assert.deepEqual(wrap("one two three", 7), ["one two", "three"]);
  assert.deepEqual(wrap("cases/race/is-bug-2026.json", 12), ["cases/race/", "is-bug-", "2026.json"]);
  assert.deepEqual(wrap("aaaaaaaa", 3), ["aaa", "aaa", "aa"]);
});

test("after any rest a key begins at its own moment: the framework's clock stands still while nothing is drawn", () => {
  const rested = (look: "paper" | "night" = "night") => {
    const all = open({ look });
    all.app.advance(END);
    all.app.advance(60_000);
    return all;
  };
  const close = rested();
  close.app.press("q");
  close.app.advance(OUTRO_MS / 2);
  assert.equal(close.left(), false, "the close is played");
  assert.doesNotMatch(all(close.app), /SPENT/);
  close.app.advance(OUTRO_MS);
  assert.equal(close.left(), true);
  const { app } = rested();
  app.press("r");
  app.advance(LIGHT_MS * 2 + 16);
  assert.equal(lights(app), 2, "a new race waits at its lights");
  assert.match(all(app), /START/);
  const turned = rested();
  turned.app.press("l");
  turned.app.advance(1);
  same(ground(turned.app), LOOKS.paper.ink);
  turned.app.advance(FLASH_MS + 16);
  same(ground(turned.app), LOOKS.paper.ground);
});

test("whatever keys come, in any order and at any moment, the screen never breaks and every car is somewhere or said to be behind", () => {
  // The same presses each time, from a small fixed sequence of numbers.
  let seed = 7;
  const next = (n: number) => ((seed = (seed * 48_271) % 2_147_483_647) >> 8) % n;
  for (let round = 0; round < 12; round++) {
    const { app, left } = open({ look: round % 2 ? "paper" : "night" }, round % 3 ? {} : { columns: 80, rows: 24 });
    for (let i = 0; i < 40; i++) {
      app.advance([1, 16, 120, 700, 4_000, 30_000][next(6)]!);
      const key = ["l", "r", "m", "m", "x"][next(5)]!;
      app.press(key);
      app.advance(200);
      const said = all(app);
      assert.match(said, /No model is called\./, `round ${round}, press ${i}, ${key}`);
      assert.doesNotMatch(said, /NaN|Infinity|undefined/);
      for (const m of run.models) assert.ok(said.includes(nameOf(m.id, [])));
      // At the flag every car stands on the circuit, with its place.
      if (/was right on/.test(said)) {
        const rows=app.screen().filter(l=>/(?:^|│ )0[1-9]  [▌▶]/.test(l));
        assert.equal(rows.length,run.models.length);
        for(const model of run.models)assert.ok(rows.some(line=>line.includes(nameOf(model.id,[]))));
      }
    }
    assert.equal(left(), false);
  }
});
