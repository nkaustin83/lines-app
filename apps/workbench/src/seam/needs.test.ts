// Needs you and At a glance, by Nate's shell order, Dec 16, Parts 0 and 2: what waits on the owner, and figures read from what Lines
// keeps. Every card, figure, and float is held to the base's own contract.
import assert from "node:assert/strict";
import { test } from "node:test";

import { register } from "node:module";

/**
 * The base's own contracts, as written: its source imports without extensions, which node's own resolver does not take, so a
 * resolve hook in this test alone tries ".ts". Every card, figure, and float here is parsed by the real schemas.
 */
register("data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.')&&!/\\.[a-z]+$/.test(s))return n(s+'.ts',c);throw e}}", import.meta.url);
const { Card, EntityView, Feed, Glance, isPlace, placeRef, Ref } = (await import(new URL("../../wxbase/packages/contracts/src/index.ts", import.meta.url).href)) as typeof import("@wxbase/contracts");

import { askOf } from "../ruleset/asks.ts";
import { asksToJoin, feedOf, glanceOf, needViews, placeOf, proposedOf, REFS, type ShellNow } from "./needs.ts";

const AT = "2026-12-16T20:00:00.000Z";
const RACE = { id: "r1", rule: "type", endedAt: "2026-12-12T18:10:47.000Z", run: { spentUsd: 0.0094, models: [{ id: "typesafe-ai/jev-1.14.0", asked: 150, right: 140, rightRate: 0.93, line: { call: 0.62, file: 0.92 } }] } };
const NOW: ShellNow = {
  owner: true,
  ownerId: "nkaustin83",
  readAt: AT,
  waiting: [{ id: "u1", name: "Dana", since: "2026-12-16T19:00:00.000Z" }],
  sent: [{ key: "d1", rule: "stale", by: "made-up-sender", at: "2026-12-16T19:30:00.000Z" }],
  rules: [
    { id: "type", state: "signed", signedLines: [{ model: "typesafe-ai/jev-1.14.0", call: 0.5, file: 0.91 }] },
    { id: "area", state: "accepted" },
    { id: "draft-one", state: "draft" },
  ],
  races: [RACE],
  brief: { at: "2026-12-16T14:02:00.000Z", filed: 3, asked: 2, items: [{ subject: "vercel/eve#12", rule: "type", pick: "bug", filed: true }] },
};

test("each thing that waits on the owner is a card that waits on them: a person, a sent draft, and a race's lines not signed", () => {
  const feed = Feed.parse(feedOf(NOW));
  assert.deepEqual(feed.cards.map((c) => c.kind), ["person", "draft", "lines"]);
  for (const c of feed.cards) {
    Card.parse(c);
    assert.equal(c.section, "decide");
    // The Brief ends a title with its own period, so a card's never does.
    assert.doesNotMatch(String(c.title), /\.$/);
    assert.deepEqual(c.section === "decide" && c.waitsOn, { who: "nkaustin83" });
  }
  assert.deepEqual(feed.cards.map((c) => c.about[0]), [REFS.people, REFS.sent("d1", "stale"), REFS.race("type")]);
  assert.match(String(feed.cards[2]!.title), /^type's race proposes lines for typesafe-ai\/jev-1\.14\.0, suggest at 0\.62, file at 0\.92, not yet signed$/);
});

test("with nothing waiting, no card at all, so the Brief keeps its own words; and nothing waits on one who is not the owner", () => {
  const quiet: ShellNow = { ...NOW, waiting: [], sent: [], races: [] };
  assert.deepEqual(feedOf(quiet).cards, []);
  assert.deepEqual(feedOf({ ...NOW, owner: false }).cards, []);
});

test("a race's lines wait only when they differ from the rule's signed ones, and never for a draft", () => {
  assert.equal(proposedOf(NOW).length, 1);
  const same: ShellNow = { ...NOW, rules: [{ id: "type", state: "signed", signedLines: [{ model: "typesafe-ai/jev-1.14.0", call: 0.62, file: 0.92 }] }] };
  assert.equal(proposedOf(same).length, 0);
  assert.equal(proposedOf({ ...NOW, rules: [{ id: "type", state: "draft" }] }).length, 0);
  // Only a rule's newest race counts: an older one proposing other lines waits on nothing.
  const older = { ...RACE, id: "r0", run: { ...RACE.run, models: [{ ...RACE.run.models[0]!, line: { call: 0.4, file: null } }] } };
  assert.equal(proposedOf({ ...NOW, races: [RACE, older] }).length, 1);
});

const side = (line: { call: number; file: number | null } | null) => ({ cases: 100, right: 98, rightRate: 0.98, lowestRate: 0.94, line, why: line ? null : "Too few.", callWants: 0, fileWants: 0 });
const FLAG_RACE = { id: "r2", rule: "is-bug", endedAt: AT, run: { spentUsd: 0.01, ranAt: "2026-12-18T10:00:00.000Z", models: [{ id: "made-up/m", asked: 200, right: 196, rightRate: 0.98, line: null, sides: { yes: side({ call: 0.6, file: 0.9 }), no: side({ call: 0.7, file: 0.95 }) } }] } };
test("a Flag's race waits with both its sides, and a side the owner left out when they signed from it waits on nothing", () => {
  const now = (signedLines: object[]): ShellNow => ({ ...NOW, races: [FLAG_RACE], rules: [{ id: "is-bug", state: signedLines.length ? "signed" : "accepted", signedLines: signedLines as never }] });
  const [p] = proposedOf(now([]));
  assert.deepEqual(p?.lines.map((l) => [l.answer, l.call, l.file]), [["yes", 0.6, 0.9], ["no", 0.7, 0.95]]);
  assert.match(String(Feed.parse(feedOf(now([]))).cards.find((c) => c.kind === "lines")?.title), /yes: suggest at 0\.6, file at 0\.9; no: suggest at 0\.7, take it at 0\.95, not yet signed$/);
  const yes = { model: "made-up/m", answer: "yes", call: 0.6, file: 0.9 };
  assert.equal(proposedOf(now([{ ...yes, measuredAt: FLAG_RACE.run.ranAt }])).length, 0, "signed from this race, one side by choice");
  assert.equal(proposedOf(now([{ ...yes, measuredAt: "2026-12-01T10:00:00.000Z" }])).length, 1, "signed from an older race, so its no side is new");
});

test("a race brought here from a laptop proposes nothing, so nothing waits on it", () => {
  const brought = { ...RACE, run: { ...RACE.run, models: [{ ...RACE.run.models[0]!, line: null }] } };
  assert.equal(proposedOf({ ...NOW, races: [brought] }).length, 0);
});

test("each figure is read from what Lines keeps, opens what it counts, and says so in words when there is nothing", () => {
  const figures = glanceOf(NOW);
  for (const f of figures) Glance.parse(f);
  assert.deepEqual(figures.map((f) => [f.label, f.value]), [["Waiting for your yes", 3], ["Rule signed", 1], ["The last race", "93% right"], ["The last race's cost", "0.94 cents"], ["The last Brief", "3 filed, 2 asked"]]);
  assert.equal(figures[2]!.reading, "on type");
  assert.match(figures[3]!.reading, /^Dec 12 at \d{1,2}:\d\d [AP]M$/);
  assert.match(figures[4]!.reading, /^Dec 16 at \d{1,2}:\d\d [AP]M$/);
  assert.deepEqual([figures[2]!.opens, figures[3]!.opens], [REFS.race("type"), REFS.race("type")]);
  // The model is in the float the race opens, with how often each was right, and so is what it cost.
  assert.match(JSON.stringify(needViews(NOW)(REFS.race("type"))!.evidence), /0\.94 cents/);
  assert.match(JSON.stringify(needViews(NOW)(REFS.race("type"))), /"label":"typesafe-ai\/jev-1\.14\.0","value":"93% right of 150/);
  const none = glanceOf({ ...NOW, waiting: [], sent: [], races: [], rules: [], brief: { at: null, filed: 0, asked: 0, items: [] } });
  assert.deepEqual(none.map((f) => [f.label, f.value]), [["Waiting for your yes", 0], ["Rules signed", "None yet"], ["The last race", "None yet"], ["The last Brief", "None yet"]]);
  // What could not be read says so: never a 0 made up.
  const unread = glanceOf({ ...NOW, waiting: null, sent: null, races: null, brief: null });
  assert.deepEqual(unread.map((f) => f.value), ["Not read", 1, "Not read", "Not read"]);
  // One who is not the owner has no waiting figure: nothing waits on them.
  assert.equal(glanceOf({ ...NOW, owner: false })[0]!.label, "Rule signed");
  // The folded glance says the value and then the label in one sentence: "0 rules signed", "1 rule signed", "2 rules signed".
  const signs = (n: number) => glanceOf({ ...NOW, rules: ["area", "type"].map((id, i) => ({ id, state: i < n ? ("signed" as const) : ("accepted" as const) })) })[1]!;
  assert.deepEqual([0, 1, 2].map((n) => `${signs(n).value} ${signs(n).label.toLowerCase()}`), ["0 rules signed", "1 rule signed", "2 rules signed"]);
  assert.equal(glanceOf({ ...NOW, rulesRead: false })[1]!.label, "Rules signed", "not read, so not counted");
});

/** The base's own rule for where a line may end, statementsOf in its bars.tsx: after a comma, a semicolon or a full stop with a plain space after it. A no-break space there ends none since 0.8.0, and the glance's words hold none. */
const statements = (words: string) => words.split(/(?<=[,;.])\s+/);

test("each statement of a figure's small line is short enough for a figure's narrowest column, whatever it says, and a day with its time is one", () => {
  const race = (id: string, rule = "has-proof") => [{ ...RACE, rule, run: { ...RACE.run, models: [{ ...RACE.run.models[0]!, id }] } }];
  const none = { at: null, filed: 0, asked: 0, items: [] };
  const all: ShellNow[] = [
    NOW,
    { ...NOW, races: race("openai/gpt-6-luna-decisions", "wrong-component"), brief: { at: "2026-12-22T12:30:00", filed: 12, asked: 14, sureNo: 12, items: [] } },
    { ...NOW, waiting: [], sent: [], races: [], rules: [], brief: none },
    { ...NOW, waiting: null, sent: null, races: null, rulesRead: false, brief: null },
    { ...NOW, waiting: null },
    { ...NOW, brief: null, races: race("openai/gpt-6-luna-decisions", "wrong-component") },
    { ...NOW, owner: false },
    { ...NOW, races: race("typesafe-ai/jev-1.14.0", "needs-more-information") },
  ];
  for (const f of all.flatMap(glanceOf)) {
    // The Brief's two counts stay together as one value, and the base gives them the room.
    if (f.label !== "The last Brief") assert.ok(String(f.value).length <= 10, `${f.value} takes more than one column`);
    for (const s of statements(f.reading)) {
      // This many letters stand on one line in the narrowest column.
      assert.ok(s.length <= 22, `"${s}" is ${s.length} letters`);
      // The base keeps a statement whole by itself, so no hidden mark is needed in one, and a screen reader is given none.
      assert.doesNotMatch(s, /[\u00a0\u2060]/, s);
      if (/\d:\d\d/.test(s)) assert.match(s, /^[A-Z][a-z]{2} \d{1,2} at \d{1,2}:\d\d [AP]M;?$/, "a day and its time are one statement");
    }
  }
  // A rule's name too long for the line is left to the float, and how many were asked stands there.
  const says = (rule: string) => glanceOf({ ...NOW, races: race("typesafe-ai/jev-1.14.0", rule) })[2]!.reading;
  assert.equal(says("wrong-component"), "on wrong-component");
  assert.equal(says("needs-more-information"), "of 150 asked");
  assert.equal(needViews(all.at(-1)!)(REFS.race("needs-more-information"))!.title, "needs-more-information's last race");
  // A race whose end was not kept says so, in place of a time made up.
  assert.equal(glanceOf({ ...NOW, races: [{ ...RACE, endedAt: null }] })[3]!.reading, "Its time was not kept.");
  // One that got none right reads as a sentence too, and one right every time still takes one column.
  const rated = (rightRate: number | null) => glanceOf({ ...NOW, races: [{ ...RACE, run: { ...RACE.run, models: [{ ...RACE.run.models[0]!, rightRate }] } }] })[2]!;
  assert.deepEqual([null, 0, 1].map((r) => [rated(r).value, rated(r).reading]), [["None right", "on type"], ["0% right", "on type"], ["100% right", "on type"]]);
  assert.ok("100% right".length <= 10);
});

test("the race's cost is a figure of its own only where that fills a phone's rows of two, and else it is in the race's small line", () => {
  const none = { at: null, filed: 0, asked: 0, items: [] };
  const race = [{ ...RACE, endedAt: "2026-12-22T08:00:00", rule: "has-proof", run: { ...RACE.run, spentUsd: 0.02 } }];
  const [WAITING, RULES, LAST, COST, BRIEF] = ["Waiting for your yes", "Rule signed", "The last race", "The last race's cost", "The last Brief"];
  const [alone, within] = [["on has-proof", "Dec 22 at 8:00 AM"], ["on has-proof; cost $0.02; Dec 22 at 8:00 AM"]];
  const cases: [string, Partial<ShellNow>, (string | undefined)[], string[]][] = [
    ["the owner, a Brief", {}, [WAITING, RULES, LAST, COST, BRIEF], alone],
    ["the owner, none yet", { brief: none }, [WAITING, RULES, LAST, BRIEF], within],
    ["the owner, not read", { brief: null }, [WAITING, RULES, LAST, BRIEF], within],
    ["a member, a Brief", { owner: false }, [RULES, LAST, BRIEF], within],
    ["a member, none yet", { owner: false, brief: none }, [RULES, LAST, COST, BRIEF], alone],
    ["a member, not read", { owner: false, brief: null }, [RULES, LAST, COST, BRIEF], alone],
  ];
  for (const [name, now, labels, says] of cases)
    for (const [races, value, small] of [[race, null, says], [[], "None yet", "No race has run here."], [null, "Not read", "Reload to look again."]] as const) {
      const figures = glanceOf({ ...NOW, ...now, races });
      for (const f of figures) Glance.parse(f);
      assert.deepEqual(figures.map((f) => f.label), labels, name);
      // Two to a row on a phone, and only the Brief's long value has a row to itself, which it always begins.
      const long = figures.filter((f) => String(f.value).length > 10);
      assert.deepEqual([(figures.length - long.length) % 2, long.length ? long[0] === figures.at(-1) : true], [0, true], name);
      const ofRace = figures.filter((f) => f.label === LAST || f.label === COST);
      if (value) assert.deepEqual(ofRace.map((f) => [f.value, f.reading]), ofRace.map(() => [value, small]), name);
      else assert.deepEqual([ofRace.map((f) => f.value), ofRace.map((f) => f.reading)], [says === alone ? ["93% right", "$0.02"] : ["93% right"], small], name);
    }
  // Twelve wait and the people could not be read: that value takes one column too.
  const twelve = Array.from({ length: 12 }, (_, i) => ({ ...NOW.sent![0]!, key: `d${i}` }));
  const some = (brief: ShellNow["brief"]) => glanceOf({ ...NOW, waiting: null, sent: twelve, races: race, brief }).map((f) => f.value);
  assert.deepEqual([some(NOW.brief), some(none)], [["12 or more", 1, "93% right", "$0.02", "3 filed, 2 asked"], ["12 or more", 1, "93% right", "None yet"]]);
  // What it cost is not said as sure where a call failed or came with no bill, and the figure still takes one column.
  for (const [run, value, reading, line] of [
    [{ unbilled: 1 }, "$0.02", "or more; Dec 22 at 8:00 AM", "cost $0.02 or more"],
    [{ models: RACE.run.models.map((m) => ({ ...m, failed: 2 })) }, "$0.02", "or more; Dec 22 at 8:00 AM", "cost $0.02 or more"],
    [{ spentUsd: 0, unbilled: 9 }, "Not known", "Dec 22 at 8:00 AM", "cost not known"],
  ] as const) {
    const races = [{ ...race[0]!, run: { ...race[0]!.run, ...run } }];
    const cost = glanceOf({ ...NOW, races }).find((f) => f.label === COST)!;
    assert.deepEqual([cost.value, cost.reading, value.length <= 10], [value, reading, true]);
    assert.equal(glanceOf({ ...NOW, brief: none, races })[2]!.reading, `on has-proof; ${line}; Dec 22 at 8:00 AM`);
    assert.match(JSON.stringify(needViews({ ...NOW, races })(REFS.race("has-proof"))), value === "Not known" ? /, not known"/ : /, \$0\.02 or more"/);
  }
  // Nothing made up where the race's end was not kept.
  assert.equal(glanceOf({ ...NOW, brief: none, races: [{ ...race[0]!, endedAt: null }] })[2]!.reading, "on has-proof; cost $0.02");
});

test("every float a card or a figure opens resolves, fits the base's contract, and says where to act", () => {
  const views = needViews(NOW);
  for (const r of [REFS.people, REFS.sent("d1", "stale"), REFS.race("type"), REFS.waitingAll, REFS.rules, REFS.brief]) {
    const v = views(r);
    assert.ok(v, `${r.type}/${r.id}`);
    EntityView.parse(v);
    assert.ok(v!.sections.some((s) => s.label === "Where to act"));
  }
  assert.match(JSON.stringify(views(REFS.race("type"))), /Signed now.*suggest at 0\.5, file at 0\.91/);
  assert.match(JSON.stringify(views(REFS.brief)), /vercel\/eve#12/);
  assert.equal(views({ app: "lines", type: "sent", id: "gone" }), null);
  assert.equal(views({ app: "other", type: "people", id: "waiting" }), null);
});

test("Open it on each card goes to where the yes is given: People, the draft sent, the rule's race; and the card stays about its own record", () => {
  const cards = Feed.parse(feedOf(NOW)).cards;
  const goes = cards.map((c) => (c.section === "decide" ? c.opens : undefined));
  // As the base's own placeRef writes a place, so the base goes there.
  assert.deepEqual(goes, [placeRef("rules", "People waiting", "people"), placeRef("rules", "stale, sent to you", "sent-d1"), placeRef("rules", "type's last race", "race-type")]);
  for (const g of goes) assert.ok(isPlace(Ref.parse(g)));
  assert.deepEqual(goes, cards.map((c) => placeOf(c.about[0]!)));
  assert.deepEqual(goes.map((g) => askOf(g!.open!)), [null, { what: "draft", id: "d1" }, { what: "race", rule: "type" }]);
  // The base tells a card's note, pin and tray chip by app, type and id: each kind of card has its own, and none is the place's.
  assert.equal(new Set(cards.map((c) => `${c.about[0]!.app}/${c.about[0]!.type}/${c.about[0]!.id}`)).size, 3);
  assert.ok(cards.every((c) => c.about.every((r) => !isPlace(r))));
  // Lines' frame takes the press of the one whose place is People, a page of its own, and of no other.
  assert.deepEqual(cards.map((c) => asksToJoin(c.id)), [true, false, false]);
  // A figure, a rule, and another app's record are no such place, so they open as they did.
  for (const r of [REFS.waitingAll, REFS.rules, REFS.brief, REFS.rule("type"), { app: "other", type: "race", id: "type", label: "type" }]) assert.equal(placeOf(r), null);
  // An id the base would not take as a word opens Rules, and the card still fits the base's contract.
  assert.deepEqual(Ref.parse(placeOf(REFS.sent("Not A Word", "x"))), placeRef("rules", "x, sent to you"));
});

test("in the floats, each row of what waits, and In Lines, go there too", () => {
  const views = needViews(NOW);
  assert.deepEqual(views(REFS.waitingAll)!.sections[0]!.rows.map((r) => (r.opens as { open?: string }).open), ["people", "sent-d1", "race-type"]);
  for (const r of [REFS.people, REFS.sent("d1", "stale"), REFS.race("type")]) assert.deepEqual(views(r)!.sections[1]!.rows[0]!.opens, placeOf(r));
  // What is not in one place of Lines' stays as it was.
  assert.deepEqual(views(REFS.brief)!.sections[1]!.rows[0]!.opens, REFS.brief);
});
