import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { wallTest } from "../src/wall/app.ts";
import { INTRO_MS, OUTRO_MS } from "../src/curtain.ts";
import { carColor, LOOKS } from "../src/looks.ts";
import { dayStart, wallAt, withWaits, type Ask, type WallRule } from "../src/wall/day.ts";
import { Live, NO_KEY_MS, QUIET_MS, READ_MS, type Read } from "../src/wall/live.ts";
import { madeUpDay, madeUpSource } from "../src/wall/made-up.ts";
import { drawWall, GLIDE_MS, MARK_MS, small } from "../src/wall/page.ts";

const NOON = new Date(2026, 11, 20, 12, 0, 0).getTime();
const rules: WallRule[] = [
  { id: "alpha", type: "Sort", state: "signed", model: "x/one" },
  { id: "beta", type: "Flag", state: "signed", model: "x/two" },
  { id: "gamma", type: "Rate", state: "draft", model: null },
];
const ask = (at: number, rule: string | null, more: Partial<Ask> = {}): Ask => ({ at, seen: at, from: "a script", rule, model: rule ? "x/one" : null, ended: rule ? "sure" : "not on", costUsd: 0.00004, ...more });
const said = (app: { screen(): string[] }) => app.screen().join("\n");

test("the tower is in order of today's asks, level ones as they are listed with the signed first, and it knows where each came from", () => {
  const asks = [ask(NOON - 9000, "alpha"), ask(NOON - 8000, "beta"), ask(NOON - 100, "beta")];
  const wall = wallAt({ rules: [rules[2]!, rules[0]!, rules[1]!], asks }, NOON);
  assert.deepEqual(wall.tower.map((r) => [r.rule.id, r.asks, r.place, r.was, r.fresh]), [["beta", 2, 0, 1, true], ["alpha", 1, 1, 0, false], ["gamma", 0, 2, 2, false]]);
});

test("today begins at this machine's midnight, and the half hour may reach back past it", () => {
  const late = dayStart(NOON) + 10 * 60_000;
  const wall = wallAt({ rules, asks: [ask(late - 15 * 60_000, "alpha"), ask(late - 5 * 60_000, "alpha")] }, late);
  assert.equal(wall.asked, 1);
  assert.equal(wall.minutes.reduce((a, b) => a + b), 2);
  assert.equal(wall.minutes.length, 30);
});

test("what was spent is at least the sum where a cost was not said, and an ask with no rule counts for none", () => {
  const day = { rules, asks: [ask(NOON - 3, "alpha"), ask(NOON - 2, "beta", { costUsd: null, ended: "approval required" }), ask(NOON - 1, null, { costUsd: 0 })] };
  const wall = wallAt(day, NOON);
  assert.deepEqual([wall.asked, wall.unsaid, wall.leftToAPerson, wall.unruled, wall.tower.reduce((n, r) => n + r.asks, 0)], [3, 1, 1, 1, 2]);
  const text = drawWall(day, NOON, { columns: 100, rows: 32, look: "night", madeUp: false, still: true, keys: [] }).text().join("\n");
  assert.match(text, /SPENT ON ASKS\s+at least 0\.004 cents, 3 asks/);
  assert.match(text, /no such rule is on/);
  assert.match(text, /1 named no rule that is on/);
  assert.match(text, /cost not said/);
  assert.deepEqual([small(0), small(0.00004), small(0.012)], ["0 cents", "0.004 cents", "1.20 cents"]);
});

test("it reads every five seconds, an ask read twice is one, and what was there when it opened is no news", async () => {
  let at = NOON;
  const rows = [{ id: "1", ...ask(NOON - 1000, "alpha") }];
  const live = new Live(async () => ({ rules, rows }), () => at);
  await live.read();
  assert.ok(wallAt(live.day, at).since! >= 59_000);
  at += READ_MS;
  rows.push({ id: "2", ...ask(at - 2000, "beta") });
  await live.read();
  assert.equal(live.day.asks.length, 2);
  assert.equal(wallAt(live.day, at).since, 0);
  assert.equal(READ_MS, 5000);
});

/** Passes the time as the heart does, and counts the reads. */
async function hours(ms: number, source: (at: number) => Read, keyEvery = 0) {
  let at = NOON;
  const live = new Live(async () => source(at), () => at);
  await live.read();
  for (const end = at + ms; at < end; ) {
    at += READ_MS;
    if (keyEvery && (at - NOON) % keyEvery === 0) live.key();
    await live.read();
  }
  return live;
}
const quiet = (): Read => ({ rules, rows: [] });
const busy = (at: number): Read => ({ rules, rows: [{ id: String(at), ...ask(at, "alpha") }] });

test("with no key and no new ask it stops reading at five minutes, and asks nothing more however long it stands", async () => {
  const live = await hours(12 * 60 * 60_000, quiet);
  assert.equal(live.paused, true);
  assert.equal(live.reads, QUIET_MS / READ_MS);
  assert.equal(await live.read(), false, "and there is nothing to draw again");
});

test("asks alone keep it awake for two hours and no longer, and a person's key keeps it going", async () => {
  const alone = await hours(5 * 60 * 60_000, busy);
  assert.equal(alone.paused, true);
  assert.equal(alone.reads, NO_KEY_MS / READ_MS);
  assert.equal((await hours(5 * 60 * 60_000, busy, 60 * 60_000)).paused, false);
  assert.equal((await hours(60 * 60_000, quiet, 4 * 60_000)).paused, false);
});

test("any key wakes it and does nothing else, and it says that it is paused", async () => {
  const { app, live, pass } = await wallTest({ source: async () => ({ rules, rows: [] }), madeUp: false, look: "night" }, { columns: 100, rows: 32, from: NOON });
  assert.doesNotMatch(said(app), /Paused/);
  await pass(QUIET_MS + READ_MS);
  assert.match(said(app), / Paused\. Press any key\./);
  assert.doesNotMatch(said(app), /LIVE/);
  const reads = live.reads;
  await pass(60 * 60_000);
  assert.equal(live.reads, reads);
  const ground = app.cell(60, 28).bg;
  app.press("l");
  await pass(READ_MS);
  assert.equal(live.reads, reads + 1);
  assert.equal(app.cell(60, 28).bg, ground, "the look is the same");
  assert.match(said(app), /ASKS, LIVE/);
  assert.doesNotMatch(said(app), /Paused/);
});

test("the terminal's own words are no one's key, so they keep nothing awake", async () => {
  const { app, live, pass } = await wallTest({ source: async () => ({ rules, rows: [] }), madeUp: false, look: "night" }, { columns: 100, rows: 32, from: NOON });
  for (let i = 0; i < 8; i++) {
    app.input("\x1b]11;rgb:0c0c/0c0c/0c0c\x1b\\");
    await pass(60_000);
  }
  assert.equal(live.paused, true);
});

test("a read that fails is said with none of its words, and what was there stays", async () => {
  let fails = false;
  const source = async () => {
    if (fails) throw new Error("a-word-no-one-should-see");
    return { rules, rows: [{ id: "1", ...ask(NOON - 1000, "alpha") }] };
  };
  const { app, pass } = await wallTest({ source, madeUp: false, look: "night" }, { columns: 100, rows: 32, from: NOON });
  fails = true;
  await pass(READ_MS);
  assert.match(said(app), /The last read did not go through\. It tries again\./);
  assert.match(said(app), /a script/);
  assert.doesNotMatch(said(app), /no-one-should-see/);
  fails = false;
  await pass(READ_MS);
  assert.doesNotMatch(said(app), /did not go through/);
});

test("the made-up day says so at any size and moment, it is the same each time, and it shows nothing a real day does not keep", async () => {
  assert.deepEqual(madeUpDay(NOON, NOON + 60_000), madeUpDay(NOON, NOON + 60_000));
  for (const [columns, rows] of [[80, 24], [100, 32], [140, 50]] as const) {
    let at = NOON;
    const { app, pass } = await wallTest({ source: madeUpSource(() => at), madeUp: true, look: "paper", everyMs: 500 }, { columns, rows, from: NOON });
    for (let i = 0; i < 40; i++) {
      at += 700;
      await pass(700);
      assert.match(said(app), /A made-up day\. No model is called\./);
      assert.doesNotMatch(said(app), /\b(yes|no) 0\.\d|NaN|Infinity|undefined/);
      assert.match(said(app), /LEFT TO A PERSON\s+\d+/);
    }
  }
});

test("before the first rule and the first ask it says what to do, and on a small terminal the size it needs", async () => {
  const { app } = await wallTest({ source: async () => ({ rules: [], rows: [] }), madeUp: false, look: "night" }, { columns: 80, rows: 24, from: NOON });
  assert.match(said(app), /No rules yet\. Write one: lines new <rule>\./);
  assert.match(said(app), /No application has asked today\./);
  assert.match(said(app), /None in the last half hour\./);
  app.resize(79, 24);
  assert.match(said(app), /This needs 80 columns by 24 rows/);
});

test("many rules and long names stay inside, and say how many more there are", () => {
  const many = Array.from({ length: 23 }, (_, i): WallRule => ({ id: `a-rule-with-a-name-that-goes-on-and-on-${i}`, type: "Sort", state: "signed", model: "maker/a-model-with-a-long-name" }));
  for (const [columns, rows] of [[80, 24], [100, 32]] as const) {
    const text = drawWall({ rules: many, asks: [ask(NOON - 10, many[3]!.id, { from: "an application with a very long name of its own" })] }, NOON, { columns, rows, look: "night", madeUp: false, keys: [] }).text();
    assert.ok(text.every((l) => [...l].length <= columns));
    assert.match(text.join("\n"), /and 1\d more/);
    assert.match(text.join("\n"), /ASKS A MINUTE/);
  }
});

test("no code of the terminal app gives a yes, a no or an undo, or sends or writes anything. The command's part only reads, and opens a page", () => {
  const files = (dir: string) => readdirSync(new URL(dir, import.meta.url), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith(".ts")).map((f) => join(f.parentPath, f.name));
  const screens = files("../src/");
  const command = ["wall.ts", "signs.ts", "watch.ts"].map((name) => fileURLToPath(new URL(`../../cli/src/${name}`, import.meta.url)));
  assert.ok(screens.length > 15);
  // Every name in packages/rules that writes, and every way to write or send.
  const gives = /\b(giveYes|giveException|saveDraft|ownerChange)\b|\bconvert\(|\.write\(|writeFile|appendFile|\bfetch\(|node:(http|https|net)\b|[Ii][Nn][Ss][Ee][Rr][Tt] [Ii][Nn][Tt][Oo]|update "|delete from|execSync|execFile/;
  for (const file of [...screens, ...command]) assert.doesNotMatch(readFileSync(file, "utf8"), gives, file);
  // The one file of it that writes puts an entry in an application's settings, and holds nothing that gives a yes or touches a rule.
  assert.doesNotMatch(readFileSync(new URL("../../cli/src/connect.ts", import.meta.url), "utf8"), /@eve-lines\/(rules|lane|race)|giveYes|from "pg"|\bfetch\(/);
  for (const file of screens) assert.doesNotMatch(readFileSync(file, "utf8"), /node:(fs|child_process)|from "pg"/, file);
});

const cellsOf = (text: string[], words: string) => { const y = text.findIndex((l) => l.includes(words)); return { y, x: [...text[y]!.slice(0, text[y]!.indexOf(words))].length }; };

test("each signed rule has a chip in its own color, the same beside its asks, whatever its place. One that cannot answer has none", () => {
  for (const asks of [[ask(NOON - 9000, "alpha")], [ask(NOON - 9000, "alpha"), ask(NOON - 8000, "beta"), ask(NOON - 7000, "beta")]]) {
    const page = drawWall({ rules, asks }, NOON, { columns: 100, rows: 32, look: "night", madeUp: false, still: true, keys: [] });
    const colors = new Map<string, Set<string>>();
    for (const c of page.cells) if (c?.over && c.fg && c.fg !== LOOKS.night.ink) colors.set(c.fg, (colors.get(c.fg) ?? new Set()).add(c.ch));
    assert.deepEqual([...colors.keys()].sort(), [carColor(LOOKS.night, 0), carColor(LOOKS.night, 1)].sort());
    const { x, y } = cellsOf(page.text(), "gamma");
    assert.notEqual(page.cells[y * 100 + x]?.over, true);
  }
});

test("a rule that takes a place glides up with its mark, which goes a moment later. With less motion it is there at once", () => {
  const day = { rules, asks: [ask(NOON - 9000, "alpha"), ask(NOON - 8000, "beta"), ask(NOON, "beta")] };
  const how = { columns: 100, rows: 32, look: "night", madeUp: false, keys: [] } as const;
  const row = (ms: number, still = false) => cellsOf(drawWall(day, NOON + ms, { ...how, still }).text(), " beta ").y;
  assert.ok(row(1) > row(GLIDE_MS));
  assert.equal(row(1, true), row(GLIDE_MS));
  const marks = (ms: number) => drawWall(day, NOON + ms, how).text().join("").split("▲").length - 1;
  assert.deepEqual([marks(1), marks(MARK_MS - 1), marks(MARK_MS)], [1, 1, 0]);
});

test("where the asks are not read it says so, and says none of their numbers", () => {
  const text = drawWall({ rules, asks: [] }, NOON, { columns: 80, rows: 24, look: "night", madeUp: false, unread: true, keys: [] }).text().join("\n").replace(/\s+/g, " ");
  assert.match(text, /Not read\./);
  assert.match(text, /DATABASE_URL/);
  assert.doesNotMatch(text, /No application has asked|SPENT|LEFT TO A PERSON|ASKS A MINUTE|LIVE|by asks today/);
});

test("it opens behind the car, any key skips that, and q drives the flag across from a screen at rest", async () => {
  const quiet = { source: async () => ({ rules, rows: [] }), madeUp: false, look: "night" } as const;
  const how = { columns: 100, rows: 32, from: NOON } as const;
  const one = await wallTest(quiet, { ...how, opening: true });
  one.app.advance(INTRO_MS / 2);
  assert.doesNotMatch(said(one.app), /Pit wall/);
  one.app.press("l");
  one.app.advance(1);
  assert.match(said(one.app), /Pit wall/);
  assert.equal(one.app.cell(60, 28).bg, LOOKS.night.ground.toLowerCase(), "and the key does nothing else");
  const two = await wallTest(quiet, how);
  await two.pass(60_000);
  two.app.advance(60_000);
  two.app.press("q");
  two.app.advance(OUTRO_MS / 2);
  assert.equal(two.left(), false);
  assert.doesNotMatch(said(two.app), /RULES/);
  two.app.advance(OUTRO_MS);
  assert.equal(two.left(), true);
  const three = await wallTest({ ...quiet, still: true }, { ...how, opening: true });
  assert.match(said(three.app), /Pit wall/, "with less motion there is no opening");
  three.app.press("q");
  assert.equal(three.left(), true, "and no close");
});

test("a rule keeps its color whatever order the rules come in, from the folder or from the web", () => {
  const color = (list: WallRule[]) => { const page = drawWall({ rules: list, asks: [] }, NOON, { columns: 100, rows: 32, look: "night", madeUp: false, still: true, keys: [] }); const y = page.text().findIndex((l) => l.includes(" beta ")); return page.cells[y * 100 + [...page.text()[y]!.slice(0, page.text()[y]!.indexOf(" beta "))].length + 1]!.fg; };
  assert.equal(color(rules), color([...rules].reverse()));
});

test("what is not read orders nothing: the rules stand as they are listed", () => {
  const asks = [ask(NOON - 5000, "beta"), ask(NOON - 4000, "beta")];
  const how = { columns: 100, rows: 32, look: "night", madeUp: false, still: true, keys: [] } as const;
  const order = (unread: boolean) => drawWall({ rules, asks }, NOON, { ...how, unread }).text().flatMap((l) => /^\s+\d\s+(\S+)/.exec(l)?.[1] ?? []);
  assert.deepEqual([order(false), order(true)], [["beta", "alpha", "gamma"], ["alpha", "beta", "gamma"]]);
});

test("a rule whose lines wait for a yes says so on the wall as on Sign, in red, and one with none to sign does not", async () => {
  const { app } = await wallTest({ source: madeUpSource(() => NOON), madeUp: true, look: "night", still: true, sign: { where: { kind: "made-up" } } }, { columns: 100, rows: 32, from: NOON });
  const y = app.screen().findIndex((l) => l.includes("needs-docs"));
  assert.match(app.screen()[y]!, /needs-docs +Flag.* waits/);
  const x = [...app.screen()[y]!.slice(0, app.screen()[y]!.indexOf("waits"))].length;
  assert.equal(String(app.cell(x, y).fg).toLowerCase(), LOOKS.night.lamp.toLowerCase());
  app.press("2");
  app.advance(1);
  assert.match(app.screen().join("\n"), /needs-docs .*waits for you/);
  const bare: readonly WallRule[] = [{ id: "a", type: "Sort", state: "no line", model: null }, { id: "b", type: "Sort", state: "signed", model: "x" }];
  assert.deepEqual(withWaits(bare, [{ id: "a", state: "no lines" }, { id: "b", state: "waits" }]), [bare[0], { ...bare[1], waits: true }]);
});
