import {said} from "./transcript.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import { LOOKS } from "../src/looks.ts";
import { HELD_MS, wallTest, type Remote } from "../src/wall/app.ts";
import { wallAt, type WallRule } from "../src/wall/day.ts";
import { READ_MS } from "../src/wall/live.ts";

const NOON = new Date(2026, 11, 21, 12, 0, 0).getTime();
const rules: WallRule[] = [{ id: "alpha", type: "Sort", state: "signed", model: "x/one" }];

const settle = () => new Promise((done) => setTimeout(done, 5));

async function open(size = { columns: 100, rows: 32 }) {
  let at = NOON;
  const state = { on: false, said: null as ReturnType<Remote["said"]>, answer: (_ok: boolean) => {}, asked: 0, rows: 2, fails: null as Error | null };
  const remote: Remote = {
    host: "lines.example",
    connected: () => state.on,
    said: () => state.said,
    connect: (stop) => { state.asked++; state.said = null; return new Promise((done) => { state.answer = (ok) => { state.on = ok; if (!ok) state.said = { words: "Nothing was allowed, so nothing is connected. Press c to try again.", wrong: true }; done(); }; stop.addEventListener("abort", () => { state.said = { words: "Stopped. Press c to try again.", wrong: true }; done(); }); }); },
    forget: () => { state.on = false; state.said = { words: "Taken off this computer.", wrong: false }; },
  };
  const source = async () => {
    if (state.fails) throw state.fails;
    return { rules, signs: [], rows: state.on ? Array.from({ length: state.rows }, (_, i) => ({ id: `r${i}`, at: at - 60_000 + i, from: "a script", rule: "alpha", model: "x/one", ended: "sure" as const, costUsd: 0.00004 })) : [] };
  };
  const all = await wallTest({ source, madeUp: false, look: "night", remote, sign: { where: { kind: "none" } } }, { ...size, from: NOON });
  const press = async (key: string) => { all.app.press(key); await settle(); all.app.advance(1); all.app.advance(1); };
  return { ...all, state, press, pass: async (ms: number) => { at += ms; await all.pass(ms); } };
}

test("not connected: it says what c does, that it only reads, and what one Allow and one Disconnect cover, whole at every size", async () => {
  for (const size of [{ columns: 80, rows: 24 }, { columns: 100, rows: 32 }]) {
    const { app, state } = await open(size);
    const text = app.screen().map((l) => [...l].slice(size.columns >= 100 ? 51 : 43).join("")).join(" ").replace(/\s+/g, " ");
    assert.match(text, /Your asks and your Brief are kept with your Lines at lines\.example\. Press c to let this window read them\. Your browser opens, and you press Allow there, signed in\. It can read, and nothing else\. Your browser asks you again each time it connects anew, such as on another computer\. Disconnect, in Settings, Integrations, ends it on all of them\./);
    assert.match(app.screen().at(-1)!, / c {2}connect /);
    assert.doesNotMatch(said(app), /DATABASE_URL|LIVE|SPENT|\?{2}/);
    assert.equal(state.asked, 0, "nothing opens by itself");
  }
});

test("c opens the Allow once, says that it waits, and then the wall reads, with nothing there before called news", async () => {
  const { app, live, state, press } = await open();
  await press("c");
  assert.equal(state.asked, 1);
  assert.match(said(app), /Waiting for your Allow, in your browser at lines\.example\. If your browser says Not connected, read why there\. Press c to stop waiting\./);
  assert.match(app.screen().at(-1)!, / c {2}stop /);
  state.answer(true);
  await settle();
  app.advance(1);
  assert.match(said(app), /Reading lines\.example/);
  assert.match(said(app), /ASKS, LIVE/);
  assert.match(said(app), /SPENT ON ASKS 0\.008 cents, 2 asks/);
  assert.ok(wallAt(live.day, NOON).since! >= 59_000, "they were there before, so none flashes or pushes");
  assert.match(app.screen().at(-1)!, / c {2}disconnect /);
});

test("a no, and a stop, are said in red with how to try again, and each gives the key back", async () => {
  const { app, state, press, pass } = await open();
  await press("c");
  state.answer(false);
  await settle();
  app.advance(1);
  assert.match(said(app), /Nothing was allowed, so nothing is connected\. Press c to try again\./);
  const y = app.screen().findIndex((l) => l.includes("Nothing was allowed"));
  assert.equal(String(app.cell([...app.screen()[y]!.slice(0, app.screen()[y]!.indexOf("Nothing"))].length, y).fg).toLowerCase(), LOOKS.night.lamp.toLowerCase());
  await pass(HELD_MS);
  await press("c");
  await pass(HELD_MS);
  await press("c");
  assert.equal(state.asked, 2);
  assert.match(said(app), /Stopped\./);
});

test("taking it off takes two presses, any other key takes the first back, and then none of the numbers stand", async () => {
  const { app, state, press, pass } = await open();
  await press("c");
  state.answer(true);
  await settle();
  await pass(HELD_MS);
  await press("c");
  assert.ok(state.on);
  assert.match(said(app), /Let go of c\. In a moment, c again takes this connection off\./);
  await pass(HELD_MS);
  assert.match(said(app), /c again takes this connection off this computer\./);
  await press("m");
  await press("c");
  assert.ok(state.on, "the first press was taken back");
  await pass(HELD_MS);
  await press("c");
  assert.equal(state.on, false);
  assert.match(said(app), /Taken off this computer\./);
  const y = app.screen().findIndex((l) => l.includes("Taken off"));
  assert.equal(String(app.cell([...app.screen()[y]!.slice(0, app.screen()[y]!.indexOf("Taken"))].length, y).fg).toLowerCase(), LOOKS.night.ink.toLowerCase(), "in plain ink");
  assert.doesNotMatch(said(app), /SPENT|a script/);
});

test("when it ends from the other side, the next read says so, and only words marked as fit are ever shown", async () => {
  const { app, state, press, pass } = await open();
  await press("c");
  state.answer(true);
  await settle();
  state.fails = Object.assign(new Error("Your account waits for the owner's yes."), { fit: true });
  await pass(READ_MS);
  assert.match(said(app), /Your account waits for the owner's yes\./);
  state.fails = new Error("a-word-no-one-should-see");
  await pass(READ_MS);
  assert.match(said(app), /The last read did not go through\. It tries again\./);
  assert.doesNotMatch(said(app), /ASKS, LIVE/, "nothing comes through, so it is not live");
  assert.match(said(app), /a script/, "what was read still stands");
  state.fails = null;
  [state.on, state.said] = [false, { words: "This connection ended, or is not valid any more. Press c to connect again.", wrong: true }];
  await pass(READ_MS);
  assert.match(app.screen().map((l) => [...l].slice(51).join("")).join(" ").replace(/\s+/g, " "), /This connection ended, or is not valid any more\. Press c to connect again\./);
  assert.doesNotMatch(said(app), /SPENT|a script|no-one-should-see/);
  const row = app.screen().findIndex((l) => l.includes(" alpha "));
  assert.equal(app.cell(2, row).inverse ?? false, false, "and no rule is first by asks that are not known");
});

test("the Brief says the same, and has the key only while there is something to connect. Sign and Connect never have it", async () => {
  const { app, state, press } = await open();
  await press("3");
  app.advance(900);
  assert.match(said(app), /Your asks and your Brief are kept with your Lines at lines\.example\./);
  assert.match(app.screen().at(-1)!, / c {2}connect /);
  await press("2");
  assert.doesNotMatch(app.screen().at(-1)!, / c {2}/);
  await press("c");
  assert.equal(state.asked, 0);
});

test("c held down opens the browser once, and never takes a connection off", async () => {
  const { state, press, pass } = await open();
  for (let i = 0; i < 60; i++) { await press("c"); await pass(i ? 33 : 1_900); }
  assert.deepEqual([state.asked, state.said], [1, null], "it opened once, and was not stopped by itself");
  state.answer(true);
  await settle();
  for (let i = 0; i < 60; i++) { await press("c"); await pass(i ? 33 : 1_900); }
  assert.equal(state.on, true);
});

test("leaving while it waits for the Allow stops the wait, by q and by Ctrl and C", async () => {
  for (const key of ["q", "ctrl+c"]) {
    const { app, state, press, left } = await open();
    await press("c");
    assert.equal(state.said, null);
    app.press(key);
    app.advance(5_000);
    app.advance(1);
    await settle();
    assert.equal(left(), true, key);
    const last = state.said as ReturnType<Remote["said"]>;
    assert.match(last?.words ?? "", /^Stopped\./, `${key}: nothing waits any more`);
  }
});
