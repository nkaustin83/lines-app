import {said} from "./transcript.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import type { ConnectApp, ConnectShown, Wrote } from "../src/connect/page.ts";
import { LOOKS } from "../src/looks.ts";
import { HELD_MS, wallTest } from "../src/wall/app.ts";
import { madeUpConnect, madeUpSource } from "../src/wall/made-up.ts";

const NOON = new Date(2026, 11, 21, 12, 0, 0).getTime();
const one: ConnectApp = { id: "one", name: "Agent One", state: "ready", file: "C:\\home\\.one.json", change: '"lines": { "url": "https://lines.example/eve/v1/mcp" }', besides: "Nothing else changes.", tried: "One from May did not sign in.", next: "one login lines", takeOut: "one remove lines" };
const two: ConnectApp = { ...one, id: "two", name: "Agent Two", state: "has it" };
const shown: ConnectShown = { host: "lines.example", shut: null, apps: [one, two] };

const right = (app: { screen(): string[] }, from: number) => app.screen().map((l) => [...l].slice(from).join("")).join(" ").replace(/\s+/g, " ");

async function open(now: ConnectShown = shown, put?: (app: string) => Wrote, size = { columns: 100, rows: 32 }) {
  const wrote: string[] = [];
  const state = { now };
  const write = (app: string): Wrote => { wrote.push(app); state.now = { ...state.now, apps: state.now.apps.map((a) => (a.id === app ? { ...a, state: "has it" } : a)) }; return put ? put(app) : { app, copy: "C:\\home\\.one.json.before" }; };
  const all = await wallTest({ source: async () => ({ rules: [], rows: [], signs: [] }), madeUp: false, look: "night", still: true, sign: { where: { kind: "none" } }, connect: { shown: () => state.now, put: write } }, { ...size, from: NOON });
  const press = (...keys: string[]) => keys.forEach((k) => { all.app.press(k); all.app.advance(200); });
  /** The two presses that write: the second counts once the first has been let go for a while. */
  const twice = async (key: string) => { press(key); await all.pass(HELD_MS); press(key); };
  press("4");
  return { ...all, wrote, press, twice };
}

test("before the press: the file, the change, where it points, what was tried, and that no key is in it", async () => {
  const text = right((await open()).app, 37);
  assert.match(text, /So it can ask your signed rules at lines\.example\. It can ask, and nothing else\. No key is in it/);
  assert.ok(text.includes(one.file) && text.includes(one.change.slice(0, 30)));
  assert.match(text, /One from May did not sign in\./);
  assert.match((await open()).app.screen().at(-1)!, / w {2}write /, "and the foot names the key from the first moment");
  assert.match(text, /Press w to add it\. It points at lines\.example\./);
});

test("the first press only asks, any other key takes it back, and the second writes once. Then it says what is left, and how to take it out", async () => {
  const { app, wrote, press, pass, twice } = await open();
  press("w");
  assert.deepEqual(wrote, []);
  assert.match(said(app), /Let go of w, and read what is added\. In a moment a second press writes it, so Agent One can ask the rules at lines\.example\./);
  await pass(HELD_MS);
  assert.match(said(app), /Press w again to write it, so Agent One can ask the rules at lines\.example\. Any other key leaves it\./);
  for (const key of ["down", "l", "m", "x", "enter", "y"]) {
    press(key, "up");
    assert.doesNotMatch(said(app), /Press w again/);
    press("w", "x");
    assert.deepEqual(wrote, [], key);
  }
  await twice("w");
  assert.deepEqual(wrote, ["one"]);
  assert.match(right(app, 37), /Agent One has the entry now\. The file as it was: C:\\home\\\.one\.json\.before To sign it in, run this in a terminal, and press Allow in your browser: one login lines To take it out again: one remove lines/);
  await twice("w");
  assert.deepEqual(wrote, ["one"]);
});

test("one that has the entry, is not here, or cannot be read has no key w, and says so. With neither here it says where to go", async () => {
  for (const [state, words] of [["has it", /has an entry named lines already, and it is never touched here\./], ["not here", /Neither is on this machine\..*Settings, Integrations, on the web\./], ["not readable", /left alone\. Connect it by hand/]] as const) {
    const { app, wrote, press } = await open({ ...shown, apps: [{ ...one, state }] });
    assert.match(said(app), words);
    assert.doesNotMatch(said(app), / w write /);
    press("w", "w", "w");
    assert.deepEqual(wrote, []);
  }
});

test("what went wrong is said, and nothing is said to be there", async () => {
  const { app, twice } = await open(shown, (a) => ({ app: a, why: "Its file changed since it was read, so nothing was written." }));
  await twice("w");
  assert.match(said(app), /so nothing was written\./);
  assert.doesNotMatch(said(app), /has the entry now/);
});

test("on a made-up day, and where it is not ready, w does nothing", async () => {
  const made = await wallTest({ source: madeUpSource(() => NOON), madeUp: true, look: "night", still: true, sign: { where: { kind: "made-up" } }, connect: { shown: madeUpConnect, put: () => assert.fail("written") } }, { columns: 100, rows: 32, from: NOON });
  for (const key of ["4", "w", "w"]) { made.app.press(key); made.app.advance(1); }
  assert.match(said(made.app), /This day is made up, so nothing is written, anywhere\./);
  const shut = await open({ ...shown, shut: "not ready", apps: [{ ...one, state: "not looked for" }, { ...two, state: "not looked for" }] });
  assert.match(said(shut.app), /Agent One not looked for/);
  assert.doesNotMatch(said(shut.app), / found | has the entry | w write /);
  await shut.twice("w");
  assert.deepEqual(shut.wrote, []);
  assert.match(said(shut.app), /not ready for your own settings yet\. Connect it on the web/);
});

test("at the least size, what to do is whole, and every screen's keys fit on one line", async () => {
  const long = { ...one, file: `D:\\Homes\\someone-with-a-long-name\\AppData\\Roaming\\${"a-folder\\".repeat(6)}settings.json`, besides: "Agent One adds it with its own command, which may note things of its own there too. No other entry changes." };
  const { app, press } = await open({ ...shown, apps: [long, two] }, undefined, { columns: 80, rows: 24 });
  assert.match(right(app, 30), /Press w to add it\. It points at lines\.example\./);
  for (const key of ["1", "2", "3", "4"]) {
    press(key);
    const foot = app.screen().at(-1)!;
    assert.match(foot, / q {1,2}quit {3}l {1,2}look {3}m {1,2}motion$/, foot);
    assert.equal(app.cell(79, 23).bg, LOOKS.night.ground.toLowerCase());
  }
});

test("w held down never writes, however slowly a system repeats a key, and after it is let go a second press still does", async () => {
  for (const [first, every] of [[250, 33], [500, 33], [1_000, 500], [1_900, 120]] as const) {
    const { app, wrote, press, pass } = await open();
    press("w");
    await pass(first);
    for (let i = 0; i < 80; i++) {
      press("w");
      await pass(every);
    }
    assert.deepEqual(wrote, [], `the first after ${first} ms, then each ${every}`);
    assert.match(said(app), /Let go of w/);
    await pass(HELD_MS);
    assert.match(said(app), /Press w again to write it/);
    press("w");
    assert.deepEqual(wrote, ["one"]);
  }
});
