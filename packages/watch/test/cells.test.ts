import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";

import { watch, watchTest, type WatchOptions } from "../src/app.ts";
import { filled } from "../src/carbon.ts";
import { made } from "./races.ts";

const braille = Array.from({ length: 256 }, (_, i) => String.fromCharCode(0x2800 + i));
// Each eighth of an octant by its name in Unicode 16: the 230 in U+1CD00 come in rising order of their eighths, row by row; the 26 others
// had a letter before, named here by what they fill.
const before: Record<string, number> = {
  " ": 0, "\u{1CEA8}": 0b1, "\u{1CEAB}": 0b10, "\u{1FB82}": 0b11, "\u2598": 0b101, "\u259D": 0b1010, "\u2580": 0b1111, "\u{1FBE6}": 0b10100,
  "\u{1FBE7}": 0b101000, "\u{1FB85}": 0b111111, "\u{1CEA3}": 0b1000000, "\u{1CEA0}": 0b10000000, "\u2582": 0b11000000, "\u2596": 0b1010000,
  "\u2597": 0b10100000, "\u2584": 0b11110000, "\u2586": 0b11111100, "\u258C": 0b1010101, "\u2590": 0b10101010, "\u2588": 0b11111111,
  "\u2599": 0b11110101, "\u259A": 0b10100101, "\u259B": 0b1011111, "\u259C": 0b10101111, "\u259E": 0b1011010, "\u259F": 0b11111010,
};
// Braille's own dots: 1 2 3 7 down the left, 4 5 6 8 down the right.
const dots = [1, 8, 2, 16, 4, 32, 64, 128];

test("every braille letter becomes the octant that fills the same eighths, and nothing else changes", () => {
  const octants = braille.map(filled);
  assert.equal(new Set(octants).size, 256);
  const block = octants.filter((o) => !(o in before)).map((o) => o.codePointAt(0)!);
  assert.equal(block.length, 230);
  assert.deepEqual([...block].sort((a, b) => a - b), Array.from({ length: 230 }, (_, i) => 0x1cd00 + i));
  const order = [...block].sort((a, b) => a - b).map((c) => octants.findIndex((o) => o.codePointAt(0) === c));
  const eighths = (mask: number) => dots.reduce((v, bit, k) => (mask & bit ? v | (1 << k) : v), 0);
  assert.deepEqual(order.map(eighths), [...order.map(eighths)].sort((a, b) => a - b), "the block rises with the eighths it fills");
  for (const [letter, want] of Object.entries(before)) assert.equal(eighths(octants.indexOf(letter)), want, "U+" + letter.codePointAt(0)!.toString(16));
  assert.equal(filled("RIGHT 19 of 20 · 95.0% ⣿⡀"), "RIGHT 19 of 20 · 95.0% \u2588\u{1CEA3}");
});

const race = (more: Partial<WatchOptions> = {}): WatchOptions => ({ run: made("sort"), madeUp: false, kept: "cases/race/made-up-sort.json", date: "Dec 19, 2026", look: "night", ...more });
const BRAILLE = /[\u2801-\u28FF]/u;
const OCTANT = /[\u{1CD00}-\u{1CDE5}]/u;

if (process.env.TERM?.toLowerCase() === "dumb") process.env.TERM = "xterm-256color";
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** The race on the framework's real runner, with a terminal of the test's own: what it was sent in its first second and a half. */
async function sent(env: Readonly<Record<string, string | undefined>>, more: Partial<WatchOptions> = {}) {
  const input = Object.assign(new EventEmitter(), { isTTY: true, setRawMode: () => {}, resume: () => {}, pause: () => {} });
  let bytes = "";
  const output = { isTTY: true, columns: 120, rows: 38, write: (b: Uint8Array | string) => void (bytes += typeof b === "string" ? b : Buffer.from(b).toString("utf8")) };
  const ended = watch(race(more), env, { input: input as never, output });
  await wait(300);
  input.emit("data", Buffer.from("x"));
  await wait(1500);
  const drawn = bytes;
  input.emit("data", Buffer.from("\x03"));
  assert.equal(await ended, 0);
  process.exitCode = undefined;
  return drawn;
}

test("braille is the default in every terminal, Windows Terminal among them, and --blocks starts in squares", async () => {
  for (const env of [{ WT_SESSION: "a1b2" }, { WT_SESSION: "a1b2", NO_COLOR: "1" }, { TERM_PROGRAM: "Apple_Terminal" }, { TERM: "xterm-256color", COLORTERM: "truecolor" }]) {
    const dots = await sent(env);
    assert.match(dots, BRAILLE, JSON.stringify(env));
    assert.doesNotMatch(dots, OCTANT, JSON.stringify(env));
    assert.match(dots, /B(?:\s|\x1b\[[0-9;]*[A-Za-z])+Squares/, JSON.stringify(env));
  }
  const squares = await sent({ WT_SESSION: "a1b2" }, { blocks: true });
  assert.match(squares, OCTANT);
  assert.doesNotMatch(squares, BRAILLE);
  assert.match(squares, /B(?:\s|\x1b\[[0-9;]*[A-Za-z])+Dots/);
});

/** Which the race is drawn in, by its cells, and what the key bar offers. */
function shown(app: ReturnType<typeof watchTest>["app"]) {
  const screen = app.screen().join("\n");
  // A full-size Follow can consist entirely of the garage's half-blocks.
  const looks = [BRAILLE.test(screen), OCTANT.test(screen) || screen.includes("▀")];
  assert.ok(looks[0] !== looks[1], "braille or squares, never both and never neither");
  const offer = /B +(Squares|Dots) +Q +Quit/.exec(screen)?.[1];
  assert.equal(offer, looks[0] ? "Squares" : "Dots");
  return looks[0] ? "dots" : "squares";
}

test("B switches between dots and squares, and the choice holds through R, T, a resize, the arrows and the cameras, as T's does", () => {
  for (const blocks of [false, true]) {
    const { app } = watchTest(race({ blocks }), { columns: 120, rows: 38 });
    app.advance(1);
    app.press("x");
    for (let t = 0; t < 40; t++) app.advance(50);
    const first = blocks ? "squares" : "dots";
    const other = blocks ? "dots" : "squares";
    assert.equal(shown(app), first);
    app.press("b");
    app.advance(1);
    assert.equal(shown(app), other);
    for (const step of ["r", "t", "left", "right", "up", "down", "c", "c", "d", "space", "space", "l", "m", "m", "t", "80x24", "t", "120x38", "180x50", "p", "1"]) {
      const size = /^(\d+)x(\d+)$/.exec(step);
      if (size) app.resize(Number(size[1]), Number(size[2]));
      else app.press(step);
      for (let t = 0; t < 4; t++) app.advance(50);
      assert.equal(shown(app), other, step);
    }
    app.press("B");
    app.advance(1);
    assert.equal(shown(app), first, "B switches back");
  }
  // Each launch starts in braille.
  const { app } = watchTest(race(), { columns: 80, rows: 24 });
  app.advance(1);
  app.press("x");
  for (let t = 0; t < 40; t++) app.advance(50);
  assert.equal(shown(app), "dots");
});

/** Whether d10af80's own bar, with no B, padded its chips at this width: Codex's rule, as written there. */
function paddedAtD10af80(width: number, { reduced, stacked }: { reduced: boolean; stacked: boolean }) {
  const list = [["Space", "Pause"], ["R", "Restart"], ["C", width < 90 ? "Cam" : "Camera"], ["P", width < 90 ? "Pass" : "Next pass"], ["←→", "Track"], ["L", "Look"], ["M", reduced && width >= 96 ? "Full motion" : "Motion"], ["T", stacked ? "Side" : "Stack"], ["Q", "Quit"]];
  if (width >= 105) list.splice(-2, 0, ["↑↓", "Model"]);
  if (width >= 175) list.splice(-1, 0, ["D", "Director"], ["±", "Speed"]);
  return width - list.reduce((n, [k, w]) => n + k!.length + w!.length + 1, 0) >= list.length * 3;
}

/** The key bar by its cells: each chip, as its highlight covers it, and the plain cell on either side. */
function barOf(app: ReturnType<typeof watchTest>["app"], columns: number) {
  const y = app.screen().findIndex((l) => /Q +Quit/.test(l));
  const cells = Array.from({ length: columns }, (_, x) => app.cell(x, y) as { text?: string; bg?: unknown });
  const ch = (x: number) => cells[x]?.text ?? " ";
  const q = app.screen()[y]!.search(/Q +Quit/);
  const chip = (x: number) => String(cells[x]?.bg) === String(cells[q]!.bg);
  const chips: { text: string; from: number; to: number }[] = [];
  for (let x = 0; x < columns; x++)
    if (chip(x) && !chip(x - 1)) {
      let to = x;
      while (chip(to + 1)) to++;
      chips.push({ text: Array.from({ length: to - x + 1 }, (_, i) => ch(x + i)).join(""), from: x, to });
    }
  return { line: app.screen()[y]!.trim(), chips, ch, chip };
}

test("the key bar pads its chips wherever d10af80 did, keeps them bare where it did not, and nothing touches, with B beside T", () => {
  const seen = new Map<string, string>();
  for (const [columns, rows] of [[80, 24], [84, 26], [90, 28], [96, 30], [104, 32], [105, 32], [110, 34], [120, 38], [140, 40], [175, 46], [200, 50]] as const)
    for (const keys of [[], ["t"], ["m"], ["t", "m"], ["b"], ["b", "m"]]) {
      const { app } = watchTest(race(), { columns, rows });
      app.advance(1);
      app.press("x");
      app.advance(1);
      for (const k of keys) {
        app.press(k);
        app.advance(1);
      }
      const where = `${columns} by ${rows} ${keys.join("+")}`;
      const stacked = keys.includes("t");
      const width = Math.min(stacked ? 120 : 268, columns);
      const { line, chips, ch, chip } = barOf(app, columns);
      const padded = paddedAtD10af80(width, { reduced: keys.includes("m"), stacked });
      for (const { text, from, to } of chips) {
        assert.match(text, padded ? /^ \S+ $/u : /^\S+$/u, `${where}: "${text}" in ${line}`);
        // A plain space at least on either side: no chip touches the word before it, nor the one after.
        if (from > 0) assert.ok(ch(from - 1) === " " && !chip(from - 1), `${where}: before "${text}" in ${line}`);
        assert.ok(ch(to + 1) === " " && !chip(to + 1), `${where}: after "${text}" in ${line}`);
      }
      const want = ["Space", "R", "C", "P", "←→", "L", "M", ...(width >= 105 ? ["↑↓"] : []), "T", "B", ...(width >= 175 ? ["D", "±"] : []), "Q"];
      const got = chips.map((c) => c.text.trim());
      // Every key stays on the bar; the arrows alone may leave it, where there is no room for them else.
      assert.deepEqual(got, got.includes("←→") ? want : want.filter((k) => k !== "←→"), `${where}: ${line}`);
      assert.match(line, /T +(Stack|Side) +B +(Squares|Dots) +(D +Director +± +Speed +)?Q +Quit/u, where);
      seen.set(`${columns}x${rows} ${keys.join("")}`, line);
    }
  assert.match(seen.get("120x38 ")!, /Space +Pause +R +Restart +C +Camera +P +Pass +←→ +Track +L +Look +M +Motion +↑↓ +Model +T +Stack +B +Squares +Q +Quit/u);
  assert.match(seen.get("120x38 b")!, /T +Stack +B +Dots +Q +Quit/u);
  assert.match(seen.get("80x24 ")!, /^Space Pause +R Restart +C Cam +P Pass +L Look +M Motion +T Stack +B Squares +Q Quit$/u);
  assert.match(seen.get("80x24 b")!, /T Stack +B Dots +Q Quit$/u);
});

test("in octants the race has no braille left and the same words and numbers, at the same moment", () => {
  for (const [columns, rows] of [[120, 38], [80, 24]] as const) {
    const screens = [false, true].map((blocks) => {
      const { app } = watchTest(race({ blocks }), { columns, rows });
      app.advance(1);
      app.press("x");
      for (let t = 0; t < 120; t++) app.advance(50);
      // The key bar offers the other look, so it differs; it is checked on its own.
      // screen() trims trailing spaces. The two circuit maps have
      // different outlines, so compare all columns of the actual grid.
      return Array.from({ length: rows - 1 }, (_, y) =>
        Array.from({ length: columns }, (_, x) => (app.cell(x, y) as { text: string }).text).join(""),
      ).join("\n");
    });
    const [dotted, blocks] = screens as [string, string];
    assert.match(dotted, /[\u2801-\u28FF]/);
    assert.doesNotMatch(blocks, /[\u2801-\u28FF]/);
    // Braille draws its art denser than octants do, so the art differs; every word and number is the same.
    const art = new Set(braille.map(filled));
    const [d, b] = [[...dotted], [...blocks]];
    assert.equal(d.length, b.length);
    // Cell by cell: art for art where the race is drawn, and the very same letter everywhere else, the flag and the chips among them.
    const off = d.flatMap((ch, i) => ((/[\u2800-\u28FF ]/.test(ch) && art.has(b[i]!)) || ch === b[i] ? [] : [`${i}: ${ch} ${b[i]}`]));
    assert.deepEqual(off, [], `${columns} by ${rows}`);
    assert.match(blocks, /RIGHT/);
  }
});

test("braille fills its cars, tarmac and grass with many more dots than octants need, at the same moment", () => {
  const eighths = new Map(braille.map((letter, mask) => [filled(letter), mask] as const));
  const lit = (fills: boolean) => {
    const { app } = watchTest(race({ blocks: fills }), { columns: 120, rows: 38 });
    app.advance(1);
    app.press("x");
    for (let t = 0; t < 120; t++) app.advance(50);
    let n = 0;
    for (let y = 0; y < 38; y++)
      for (let x = 0; x < 120; x++) {
        const ch = (app.cell(x, y) as { text?: string }).text ?? " ";
        const mask = fills ? (/[A-Za-z0-9 ]/.test(ch) ? 0 : (eighths.get(ch) ?? 0)) : /[\u2801-\u28FF]/.test(ch) ? ch.charCodeAt(0) - 0x2800 : 0;
        for (let v = mask; v; v &= v - 1) n++;
      }
    return n;
  };
  const [dots, blocks] = [lit(false), lit(true)];
  assert.ok(dots >= 1.5 * blocks, `${dots} dots in braille, ${blocks} eighths in octants`);
});
