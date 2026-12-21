import assert from "node:assert/strict";
import { test } from "node:test";

import { briefFits, drawBrief, PRINT_MS, type BriefShown } from "../src/brief/page.ts";
import { LOOKS } from "../src/looks.ts";
import { Page } from "../src/page.ts";
import type { WallRule } from "../src/wall/day.ts";
import { wallTest } from "../src/wall/app.ts";
import { madeUpSource } from "../src/wall/made-up.ts";

const NOON = new Date(2026, 11, 21, 12, 0, 0).getTime();
const rules: WallRule[] = [{ id: "kind", type: "Sort", state: "signed", model: "x/one" }];
const item = (n: number, more = {}) => ({ subject: `made-up/shop#${n}`, rule: "kind", pick: "bug", filed: true, ...more });
const small: BriefShown = { at: new Date(2026, 11, 21, 8, 0, 0).toISOString(), filed: 2, asked: 1, sureNo: 1, items: [item(1), item(1, { rule: "gone", pick: null, filed: false }), item(2)] };
const said = (app: { screen(): string[] }) => app.screen().join("\n").replace(/\s+/g, " ");

async function open(brief: BriefShown | undefined, { still = true, unread = false, columns = 100, rows = 32 } = {}) {
  const all = await wallTest({ source: async () => ({ rules, rows: [], signs: [], ...(brief ? { brief } : {}) }), madeUp: false, look: "night", still, unread, sign: { where: { kind: "none" } } }, { columns, rows, from: NOON });
  all.app.press("3");
  all.app.advance(1);
  return all;
}

test("it says when it came, what was filed and what was asked, each issue by its number, and where a yes is given", async () => {
  const text = said((await open(small)).app);
  assert.match(text, /THE BRIEF/);
  assert.match(text, /Monday, Dec 21, 8:00 AM/);
  assert.match(text, /3 cards\. 2 filed by your signed lines, 1 asked you\. 1 sure no besides\./);
  assert.match(text, /made-up\/shop#1 kind bug filed gone no suggestion asked you made-up\/shop#2 kind bug filed/, "an issue is named once over its cards");
  assert.match(text, /Each card is in Slack, in the Brief's channel\. A yes or a no is given there\./);
});

test("only a card that still waits is in red, an answered one says how, and where that is not known none is said to wait", async () => {
  const each = (["filed", "waits", "yes", "no", "picked", "undone"] as const).map((became, i) => item(i + 1, { became, filed: became === "filed" }));
  const { app } = await open({ ...small, filed: 1, asked: 5, waits: 1, items: each });
  assert.match(said(app), /1 still waits for you\./);
  assert.match(said(app), /shop#1 kind bug filed .*shop#2 kind bug waits for you .*shop#3 kind bug you said yes .*shop#4 kind bug you said no .*shop#5 kind bug you picked it .*shop#6 kind bug undone/);
  const red = (words: string) => { const y = app.screen().findIndex((l, i) => i > 8 && l.includes(words)); const line = app.screen()[y]!; return String(app.cell([...line.slice(0, line.indexOf(words))].length, y).fg).toLowerCase() === LOOKS.night.lamp.toLowerCase(); };
  assert.deepEqual(["waits for you", "you said yes", "you said no", "you picked it", "undone"].map(red), [true, false, false, false, false]);
  assert.match(said((await open({ ...small, waits: 0 })).app), /None waits for you\./);
  const hosted = (await open(small)).app;
  assert.doesNotMatch(said(hosted), /waits? for you/);
  assert.match(said(hosted), /asked you/);
});

test("it has no key for a yes, a no, an undo, or a page", async () => {
  const { app } = await open(small);
  const foot = app.screen().at(-1)!;
  assert.doesNotMatch(foot, / (y|n|u|o) /);
  const whole = () => [...app.screen(), ...Array.from({ length: 32 }, (_, y) => Array.from({ length: 100 }, (_, x) => `${app.cell(x, y).fg} ${app.cell(x, y).bg}`).join())].join("\n");
  const was = whole();
  for (const key of [..."yunoYUNO", "enter", "space"]) {
    app.press(key);
    app.advance(1);
  }
  assert.equal(whole(), was, "not a letter and not a color");
});

test("before the first Brief, and with no database, it says so and nothing else", async () => {
  assert.match(said((await open({ at: null, filed: 0, asked: 0, sureNo: 0, items: [] })).app), /No Brief has been posted yet\./);
  assert.match(said((await open(undefined, { unread: true })).app), /Not read\..*DATABASE_URL/);
});

test("a long one is moved through with up and down, whole, and says how many are above, below, and in Slack alone", async () => {
  const many: BriefShown = { ...small, filed: 41, asked: 0, items: Array.from({ length: 30 }, (_, i) => item(i + 1)) };
  const { app } = await open(many, { columns: 80, rows: 24 });
  const seen = new Set<string>();
  const look = () => [...said(app).matchAll(/shop#(\d+)/g)].forEach((m) => seen.add(m[1]!));
  look();
  assert.match(said(app), new RegExp(`${30 - briefFits(24)} below, 11 more in Slack`));
  for (let i = 0; i < 40; i++) {
    app.press("down");
    app.advance(1);
    look();
  }
  assert.equal(seen.size, 30);
  assert.match(said(app), new RegExp(`${30 - briefFits(24)} above, 11 more in Slack`));
  app.press("up");
  app.advance(1);
  assert.match(said(app), /1 below/, "and the first press up moves");
});

test("it is printed from the top down, and with less motion it is there at once", async () => {
  const { app } = await open(small, { still: false });
  app.advance(PRINT_MS / 4);
  assert.doesNotMatch(said(app), /Each card is in Slack/);
  app.advance(PRINT_MS);
  assert.match(said(app), /Each card is in Slack/);
  assert.match(said((await open(small)).app), /Each card is in Slack/);
});

test("the made-up Brief comes at eight on a weekday, today's or the last one before, whatever day it is opened", async () => {
  for (let hour = 0; hour < 24 * 9; hour += 5) {
    const opened = new Date(2026, 11, 18, hour, 30).getTime();
    const at = new Date((await madeUpSource(() => opened)()).brief.at!);
    assert.equal(at.getHours(), 8);
    assert.ok(at.getDay() >= 1 && at.getDay() <= 5, at.toString());
    assert.ok(at.getTime() <= opened && opened - at.getTime() < 72 * 3_600_000 + 1);
  }
});

test("the made-up Brief says that it is, at each size, and its numbers add up", async () => {
  for (const [columns, rows] of [[80, 24], [100, 32], [140, 50]] as const) {
    const { app, live } = await wallTest({ source: madeUpSource(() => NOON), madeUp: true, look: "paper", still: true, sign: { where: { kind: "made-up" } } }, { columns, rows, from: NOON });
    app.press("3");
    app.advance(1);
    assert.match(said(app), /A made-up day\. No model is called\./);
    assert.doesNotMatch(said(app), /NaN|undefined|Invalid/);
    assert.match(said(app), /2 sure noes besides\./, "and nothing of it is cut");
    const brief = live.brief!;
    assert.equal(brief.filed + brief.asked, brief.items.length);
    // A Flag's pick is a yes or a no until its label goes on, as a real ticket has it.
    for (const i of brief.items.filter((i) => i.rule === "is-bug")) assert.equal(i.pick, i.filed ? "is-bug" : i.became === "no" ? "no" : "yes");
    assert.ok(brief.filed > 0 && brief.asked > 0 && Date.parse(brief.at!) < NOON);
  }
});

test("with no color, what was filed and what was asked are told apart in the bar by their shape", () => {
  const bar = (plain: boolean) => { const page = new Page(100, 32); drawBrief(page, { ...small, filed: 2, asked: 2 }, { plain, columns: 100, rows: 32, look: "night", from: 0, printed: 1, unread: false, color: () => null }); return page.text().join("\n").match(/[▰▱]+/)![0]; };
  assert.match(bar(true), /^(▰+)(▱+)$/);
  assert.equal([...bar(true)].filter((c) => c === "▰").length, [...bar(true)].length / 2);
  assert.match(bar(false), /^▰+$/, "and in color as it was drawn");
});
