import {said} from "./transcript.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import { OUTRO_MS } from "../src/curtain.ts";
import { carColor, LOOKS } from "../src/looks.ts";
import { doesWords, inTurn, type SignRule } from "../src/sign/page.ts";
import { wallTest, type WallOptions } from "../src/wall/app.ts";
import { READ_MS } from "../src/wall/live.ts";
import { madeUpSource } from "../src/wall/made-up.ts";

const NOON = new Date(2026, 11, 20, 12, 0, 0).getTime();
const line = { answer: null, call: 0.6, file: 0.9, atCall: { right: 160, cases: 172 }, atFile: { right: 118, cases: 121 } } as const;
const race = { at: NOON - 3_600_000, cases: 200, models: 2, model: "made-up/alder-1", right: 187, of: 200, madeUp: false };
const about = { type: "Sort", question: "Pick one.", keeps: false, why: null, signed: null } as const;
const alpha: SignRule = { ...about, id: "alpha", state: "signed", color: 0, race, lines: [line], signed: { by: "someone", at: NOON - 1000 } };
const beta: SignRule = { ...about, id: "beta", state: "waits", color: 1, race, lines: [line] };
const gamma: SignRule = { ...about, id: "gamma", state: "draft", color: 2, race: null, lines: [] };
const page = { kind: "page", host: "lines.example", then: "Then bring it here." } as const;

async function sign(signs: SignRule[], more: Partial<WallOptions["sign"]> = {}, size = { columns: 100, rows: 32 }) {
  const opened: string[] = [];
  const state = { signs };
  const all = await wallTest({ source: async () => ({ rules: [], rows: [], signs: state.signs }), madeUp: false, look: "night", sign: { where: page, open: (rule) => (opened.push(rule), true), ...more } }, { ...size, from: NOON });
  all.app.press("2");
  all.app.advance(1);
  return { ...all, opened, state };
}

test("the one that waits comes first, with its race, its lines, and where the yes is given. It never reads as a place to sign", async () => {
  const { app } = await sign([alpha, beta, gamma]);
  assert.deepEqual(inTurn([alpha, beta, gamma]).map((r) => r.id), ["beta", "alpha", "gamma"]);
  const text = said(app);
  assert.match(text, /BETA, a Sort/);
  assert.match(text, /alder-1 was right on 187 of 200\./);
  assert.match(text, /THE LINES IT PROPOSES At 0\.6 and above it suggests its pick, and you say so: right 160 of 172 there\. At 0\.9 and above it files by itself, and you can undo it: right 118 of 121 there\./);
  // Where it goes is said before the press: the address comes from a file that may be somebody else's.
  assert.match(text, /A yes is given in your browser, signed in\. Press o to open it at lines\.example\./);
  assert.doesNotMatch(text, /type (the|its|beta)|press (y|enter)|sign here/i);
});

test("a sure no is said as what it does, and a model that keeps what it is sent is said", async () => {
  assert.match(doesWords({ ...line, answer: "no" })[1]!, /does nothing, and does not ask you/);
  assert.equal(doesWords({ ...line, answer: "no", file: null, atFile: null })[1], "It never takes a no without asking you.");
  assert.match(said((await sign([{ ...beta, keeps: true }])).app), /alder-1 keeps what it is sent\./);
});

test("o opens that rule's page and gives nothing: it waits until a read says it is signed, and then says who and when", async () => {
  const { app, opened, state, pass } = await sign([alpha, beta]);
  app.press("o");
  app.advance(1);
  assert.deepEqual(opened, ["beta"]);
  assert.match(said(app), /Opened in your browser, at lines\.example\. It waits for your yes there\. Then bring it here\./);
  await pass(READ_MS * 3);
  assert.match(said(app), /It waits for your yes there/);
  state.signs = [alpha, { ...beta, state: "signed", signed: { by: "someone", at: NOON } }];
  await pass(READ_MS);
  assert.match(said(app), /BETA, a Sort/, "it stays on the rule, though it no longer comes first");
  assert.match(said(app), /SIGNED ┃?.*By someone, Dec 20, 2026, 12:00 PM\./);
  assert.doesNotMatch(said(app), /waits for/);
  assert.doesNotMatch(said(app), / o open /);
});

test("a page that could not be opened is not said to be open, and with none to open there is no key o, and it says how else", async () => {
  const shut = await sign([beta], { open: () => false });
  shut.app.press("o");
  shut.app.advance(1);
  assert.doesNotMatch(said(shut.app), /Opened/);
  const none = await sign([beta], { where: { kind: "none" }, open: undefined });
  assert.doesNotMatch(said(none.app), / o open /);
  assert.match(said(none.app), /Sign it by command, in a terminal of your own: lines sign beta/);
  for (const only of [alpha, gamma]) assert.doesNotMatch(said((await sign([only])).app), / o open /);
});

test("no key but o does anything outside the screen, whatever is pressed, and o only opens", async () => {
  const was = globalThis.fetch;
  const sent: unknown[] = [];
  globalThis.fetch = (async (...args: unknown[]) => (sent.push(args), new Response())) as typeof fetch;
  try {
    const { app, opened } = await sign([alpha, beta, gamma]);
    const keys = [..."abcdefghijklmnprstuvwxyz0123456789 .,/", "enter", "space", "tab", "escape", "backspace", "delete", "up", "down", "left", "right"];
    for (const key of [...keys, ..."beta", "enter", ...keys]) {
      app.press(key);
      app.advance(1);
    }
    assert.deepEqual([opened, sent], [[], []]);
  } finally {
    globalThis.fetch = was;
  }
});

test("up and down choose, the chosen one is in view among many, and 1 and 2 change the screen, with one black turn on Paper", async () => {
  const many = Array.from({ length: 60 }, (_, i): SignRule => ({ ...alpha, id: `rule-${i}`, color: i }));
  const { app, pass } = await sign(many, {}, { columns: 80, rows: 24 });
  for (let i = 0; i < 70; i++) app.press("down");
  app.advance(1);
  assert.match(said(app), /RULE-59, a Sort/);
  assert.match(said(app), /▶ rule-59/);
  app.press("l");
  app.advance(1);
  app.press("1");
  app.advance(1);
  assert.equal(app.cell(60, 20).bg, LOOKS.paper.ink.toLowerCase());
  app.advance(130);
  await pass(1);
  assert.match(said(app), /Pit wall/);
  assert.equal(app.cell(60, 20).bg, LOOKS.paper.ground.toLowerCase());
});

test("the made-up day has one that waits and no page to open, at every size, and a rule keeps its color on both screens", async () => {
  for (const [columns, rows] of [[80, 24], [100, 32], [140, 50]] as const) {
    const { app, left } = await wallTest({ source: madeUpSource(() => NOON), madeUp: true, look: "night", sign: { where: { kind: "made-up" } } }, { columns, rows, from: NOON });
    const chip = (name: string) => { const y = app.screen().findIndex((l) => l.includes(` ${name} `)); return String(app.cell([...app.screen()[y]!.slice(0, app.screen()[y]!.indexOf(` ${name} `))].length + 1, y).fg).toLowerCase(); };
    const wall = chip("urgency");
    app.press("2");
    app.advance(1);
    assert.match(said(app), /A made-up day\. No model is called\./);
    assert.match(said(app), /NEEDS-DOCS, a Flag/);
    assert.match(said(app), /This day is made up, so there is nothing to sign\. On your own Lines, o opens this rule's sign box in your browser\./);
    assert.doesNotMatch(said(app), / o open /);
    assert.equal(chip("urgency"), wall);
    assert.equal(wall, carColor(LOOKS.night, 4).toLowerCase(), "the fifth by name");
    app.press("q");
    app.advance(OUTRO_MS + 10);
    assert.equal(left(), true);
  }
});

test("where the press goes is said whole at the least size, however much there is to say before it", async () => {
  const long: SignRule = { ...beta, type: "Flag", question: "Does this issue ask for something that the docs of this project should say, and do not say yet, in so many words as a person would need?", keeps: true, lines: [{ ...line, answer: "yes" }, { ...line, answer: "no" }] };
  const host = "a-long-name-for-a-page-of-lines.somebody-elses-copy.example";
  const { app, opened } = await sign([long], { where: { ...page, host } }, { columns: 80, rows: 24 });
  const words = () => app.screen().map((l) => [...l].slice(30).join("")).join("").replace(/\s+/g, "");
  assert.ok(words().includes(`Pressotoopenitat${host}.`), words());
  assert.match(said(app), /…/, "and it says that something was left out");
  app.press("o");
  app.advance(1);
  assert.deepEqual(opened, ["beta"]);
  assert.ok(words().includes(`at${host}.Itwaitsforyouryesthere.`));
  const done = await sign([{ ...long, state: "signed", signed: { by: "someone", at: NOON } }], {}, { columns: 80, rows: 24 });
  assert.match(said(done.app), / SIGNED By someone, Dec 20, 2026, 12:00 PM\. 1 wall/, "and so is who signed, above the keys");
});

test("a wide Sign screen keeps separate evidence beside each threshold, including the no side",async()=>{
 const entry:SignRule={...alpha,type:"Flag",lines:[
  {...line,answer:"yes"},
  {...line,answer:"no",call:.52,file:.88,atCall:{right:21,cases:26},atFile:{right:8,cases:9}}
 ]};
 const {app}=await sign([entry],{},{columns:120,rows:38});
 const rows=app.screen().map(s=>s.replace(/\s+/g," "));
 assert.ok(rows.some(s=>s.includes("0.6 Suggest yes for your approval 160 172")));
 assert.ok(rows.some(s=>s.includes("0.9 File automatically, with undo 118 121")));
 assert.ok(rows.some(s=>s.includes("0.52 Suggest no for your approval 21 26")));
 assert.ok(rows.some(s=>s.includes("0.88 Do nothing and skip the question 8 9")));
});
