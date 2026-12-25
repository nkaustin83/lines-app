// A failed read never takes a person's Done, Later or first, and the page says what it could not read. The base's own code settles the
// marks here, brief-marks.ts, as it does on the page: each load reads the marks, then drops those of the cards its feed does not hold, but
// for the cards the feed says were not read.
// Every name here is made up.
import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";

import type { Card, Feed } from "@wxbase/contracts";
import type { KeyStore } from "@wxbase/shell";

import { feedOf, glanceOf, needViews, REFS, type ShellNow } from "../seam/needs.ts";
import { notRead } from "./not-read.ts";
import { type ShellParts, shellReader } from "./shell-now.ts";

// The base's files name each other without ".ts", and brief.tsx, which draws, is read by its two plain values alone.
const BRIEF = `export const noMarks = { done: {}, later: {}, unfiled: {}, first: null, asked: {}, changed: {} }; export const lineMark = (l) => "line:" + l.id;`;
const hook = `export async function resolve(s, c, n) {
  if (s === "./brief" && c.parentURL?.endsWith("/brief-marks.ts")) return { url: "data:text/javascript," + ${JSON.stringify(encodeURIComponent(BRIEF))}, shortCircuit: true };
  try { return await n(s, c); } catch (e) { if (s.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(s) && /[\\\\/]wxbase[\\\\/]/.test(c.parentURL ?? "")) return n(s + ".ts", c); throw e; }
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);
type Marks = { done: Record<string, unknown>; later: Record<string, true>; unfiled: Record<string, true>; first: string | null; asked: Record<string, unknown>; changed: Record<string, true> };
type Base = { marksStore(s: KeyStore): { read(key: string): Marks; write(key: string, m: Marks): void }; settledByFeed(m: Marks, f: Feed, now: string): Marks; stamped(m: Marks, f: Feed | null, now: string): Marks };
const base = (await import(new URL("../../wxbase/packages/shell/src/brief-marks.ts", import.meta.url).href)) as Base;

const Schemas = (await import(new URL("../../wxbase/packages/contracts/src/index.ts", import.meta.url).href)) as typeof import("@wxbase/contracts");

const KEY = "wx.lines.brief.99";
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};
const AT = "2026-12-21T20:00:00.000Z";
const GOOD: ShellNow = {
  owner: true,
  ownerId: "99",
  readAt: AT,
  waiting: [{ id: "u1", name: "Dana", since: "2026-12-21T19:00:00.000Z" }, { id: "u2", name: "Ona", since: "2026-12-21T19:10:00.000Z" }],
  sent: [{ key: "d1", rule: "stale", by: "made-up-sender", at: "2026-12-21T19:30:00.000Z" }],
  rules: [{ id: "type", state: "accepted" }],
  rulesRead: true,
  races: [{ id: "r1", rule: "type", endedAt: "2026-12-21T18:10:47.000Z", run: { spentUsd: 0.01, models: [{ id: "made-up/m", asked: 150, right: 140, rightRate: 0.93, line: { call: 0.62, file: 0.92 } }] } }],
  brief: null,
};
const IDS = ["waiting-u1", "waiting-u2", "sent-d1", "lines-r1"];

/** One load of the page: the base reads the marks, and settles them once its feed is here. What a person sees is what is left. */
const load = (disk: ReturnType<typeof memory>, now: ShellNow, silent = false) => {
  const line = notRead();
  line.heard(now);
  const kept = base.marksStore(disk);
  // The same feed, but for its word of what was not read, is what a page before it had.
  const { notRead: starts, ...rest } = Schemas.Feed.parse(feedOf(now));
  const feed: Feed = starts && !silent ? { ...rest, notRead: starts } : rest;
  const was = kept.read(KEY);
  const next = base.settledByFeed(was, feed, AT);
  if (next !== was) kept.write(KEY, next);
  const change = (make: (m: Marks) => Marks) => kept.write(KEY, base.stamped(make(kept.read(KEY)), feed, "2026-12-21T20:05:00.000Z"));
  const open = (feed.cards as Card[]).map((c) => c.id).filter((id) => !kept.read(KEY).done[id]);
  return { says: line.says(), starts, change, open, marks: () => kept.read(KEY) };
};
const done = (...ids: string[]) => (m: Marks): Marks => ({ ...m, done: { ...m.done, ...Object.fromEntries(ids.map((id) => [id, "Marked done by you."])) } });

const FAILS: [string, Partial<ShellNow>, string[], RegExp][] = [
  ["People", { waiting: null }, ["waiting-u1", "waiting-u2"], /could not read the people who wait for your yes just now/],
  ["the drafts", { sent: null }, ["sent-d1"], /could not read the drafts sent to you just now/],
  ["the races", { races: null }, ["lines-r1"], /could not read the lines your races propose just now/],
  ["Rules", { rulesRead: false, rules: [] }, ["lines-r1"], /could not read the lines your races propose just now/],
  ["all of it", { waiting: null, sent: null, races: null }, IDS, /could not read the people who wait for your yes, the drafts sent to you, and the lines your races propose just now/],
];

test("a card marked Done stays done through a load that could not read it, whichever source it is from, and the page says so", () => {
  for (const [what, failed, ids, says] of FAILS) {
    const disk = memory();
    const first = load(disk, GOOD);
    assert.deepEqual(first.open, IDS);
    assert.deepEqual([first.says, first.starts], [null, undefined], "nothing to say when all was read");
    first.change(done(...IDS));
    const bad = load(disk, { ...GOOD, ...failed });
    assert.match(String(bad.says), says, what);
    // Each card that was not read is named by how its id begins, and no other is.
    assert.deepEqual(IDS.filter((id) => bad.starts!.some((s) => id.startsWith(s))), ids, what);
    assert.deepEqual(bad.open, [], what);
    const after = load(disk, GOOD);
    assert.deepEqual(after.open, [], `${what}: open again, though nothing about it changed`);
    assert.deepEqual(after.marks().changed, {}, what);
    // The control: a feed that does not say it loses exactly those.
    const alone = memory();
    load(alone, GOOD, true).change(done(...IDS));
    load(alone, { ...GOOD, ...failed }, true);
    assert.deepEqual(load(alone, GOOD, true).open, ids, `${what}, not said`);
  }
});

test("Later and the card put first stay too, and what was read is settled as before", () => {
  const disk = memory();
  load(disk, GOOD).change((m) => ({ ...done("sent-d1", "waiting-u2")(m), later: { "waiting-u1": true }, first: "lines-r1" }));
  // People and the races are not read, and the draft was taken: its Done goes, theirs stays.
  const bad = load(disk, { ...GOOD, waiting: null, races: null, sent: [] });
  assert.deepEqual([Object.keys(bad.marks().done), bad.marks().later, bad.marks().first], [["waiting-u2"], { "waiting-u1": true }, "lines-r1"]);
  // Read again, and one of them was let in meanwhile: that mark goes, as it always did.
  const after = load(disk, { ...GOOD, waiting: [GOOD.waiting![0]!], sent: [] });
  assert.deepEqual([after.marks().done, after.marks().later, after.marks().first], [{}, { "waiting-u1": true }, "lines-r1"]);
});

test("a card not read never undoes a press: Undo on a card that is there takes its Done away, and a new first is the first", () => {
  const disk = memory();
  load(disk, GOOD).change((m) => ({ ...done(...IDS)(m), first: "waiting-u1" }));
  // The rules were not read, and the race's card shows all the same.
  const bad = load(disk, { ...GOOD, rulesRead: false, waiting: null });
  assert.equal(bad.open.includes("lines-r1"), false);
  bad.change((m) => ({ ...m, done: Object.fromEntries(Object.entries(m.done).filter(([id]) => id !== "lines-r1")), first: "sent-d1" }));
  assert.deepEqual([Object.keys(bad.marks().done).sort(), bad.marks().first], [["sent-d1", "waiting-u1", "waiting-u2"], "sent-d1"]);
});

test("a mark that asks something new still comes back open after a failed read, and says it changed", () => {
  const disk = memory();
  load(disk, GOOD).change(done(...IDS));
  load(disk, { ...GOOD, waiting: null });
  const later = load(disk, { ...GOOD, waiting: [{ ...GOOD.waiting![0]!, since: "2026-12-22T09:00:00.000Z" }] });
  assert.deepEqual(later.open, ["waiting-u1"]);
  assert.deepEqual(later.marks().changed, { "waiting-u1": true });
});

test("one who is not the owner has no cards, so nothing was left unread for them; and the page hears the Brief's line only when it changes", () => {
  const theirs = load(memory(), { ...GOOD, owner: false, waiting: null, sent: null, races: null });
  assert.deepEqual([theirs.says, theirs.starts], [null, undefined]);
  const line = notRead();
  let heard = 0;
  const stop = line.listen(() => heard++);
  for (const now of [GOOD, { ...GOOD, waiting: null }, { ...GOOD, waiting: null }, GOOD]) line.heard(now);
  assert.deepEqual([heard, line.says()], [2, null]);
  stop();
  line.heard({ ...GOOD, waiting: null });
  assert.deepEqual([heard, line.says() === null], [2, false]);
});

test("the figure and its float say what was not read, and never that nothing waits", () => {
  const some = glanceOf({ ...GOOD, waiting: null })[0]!;
  assert.deepEqual([some.value, some.reading], ["2 or more", "Reload to look again."]);
  // What was not read is a row of the float, after what was, and opens where to look.
  const rows = needViews({ ...GOOD, waiting: null })(REFS.waitingAll)!.sections[0]!.rows;
  assert.deepEqual([rows.length, rows.at(-1)!.label, rows.at(-1)!.value, (rows.at(-1)!.opens as { open?: string }).open], [3, "Not read just now", "the people who wait for your yes", "people"]);
  const none = { ...GOOD, waiting: null, sent: [], races: [] };
  assert.equal(glanceOf(none)[0]!.value, "Not read");
  assert.equal(needViews(none)(REFS.waitingAll)!.title, "Lines could not read what waits just now");
  assert.equal(needViews(none)(REFS.people)!.title, "Lines could not read who waits just now");
});

test("rules that could not be read are not counted from what the page was built with, and a last Brief not read is not one that never ran", () => {
  const bad = { ...GOOD, rulesRead: false, rules: [{ id: "type", state: "signed" }, { id: "area", state: "draft" }] };
  const figure = glanceOf(bad).find((f) => f.label === "Rules signed")!;
  assert.deepEqual([figure.value, figure.reading], ["Not read", "Reload to look again."]);
  const float = needViews(bad)(REFS.rules)!;
  assert.deepEqual([float.title, float.sections[0]!.rows], ["Lines could not read its rules just now", []]);
  // It names no row there, since there may be none. Rules says why, and has the press that reads them again where they never were.
  const where = (view: typeof float) => view.sections.find((s) => s.label === "Where to act")!.rows.map((r) => r.value);
  assert.deepEqual(where(float), ["Rules: it says why they could not be read."]);
  assert.deepEqual(where(needViews({ ...bad, rulesRead: true })(REFS.rules)!), ["Rules: each row."]);
  assert.equal(glanceOf({ ...bad, rulesRead: true }).find((f) => f.label === "Rule signed")!.value, 1);
  assert.equal(needViews({ ...GOOD, brief: null })(REFS.brief)!.title, "Lines could not read the last Brief just now");
  assert.equal(needViews({ ...GOOD, brief: { at: null, filed: 0, asked: 0, items: [] } })(REFS.brief)!.title, "No Brief has run here yet");
});

test("a float says where to act by what is there: a row only where there is one, and else where to look, or what comes next", () => {
  const where = (now: typeof GOOD, of: Parameters<ReturnType<typeof needViews>>[0]) => needViews(now)(of)!.sections.find((s) => s.label === "Where to act")!.rows.map((r) => r.value);
  const none = { ...GOOD, waiting: [], sent: [], races: [], rules: [] };
  assert.ok(GOOD.waiting?.length && GOOD.rules.length);
  assert.deepEqual([where(GOOD, REFS.people), where({ ...GOOD, waiting: null }, REFS.people), where(none, REFS.people)], [["Settings, People: Member, Admin, or No on each row."], ["Settings, People: it says why they could not be read."], ["Settings, People: anyone who asks to join shows there."]]);
  assert.deepEqual([where(GOOD, REFS.rules), where({ ...GOOD, rulesRead: false }, REFS.rules), where(none, REFS.rules)], [["Rules: each row."], ["Rules: it says why they could not be read."], ["Rules: New rule writes one."]]);
  assert.deepEqual([where(GOOD, REFS.waitingAll), where({ ...none, waiting: null }, REFS.waitingAll), where(none, REFS.waitingAll)], [["Each row opens what waits."], ["Each row opens what waits."], ["Needs you: what waits shows there."]]);
});

const door = (over: Partial<ShellParts> = {}): ShellParts => ({ owner: true, ownerId: "99", people: null, inbox: null, race: { look: async () => ({ races: [] }) } as never, rules: () => [], get: (async () => Response.json({}, { status: 503 })) as typeof fetch, ...over });
const box = (reads: boolean) => ({ list: () => [], listen: () => () => {}, refresh: async () => reads, take: async () => "still" as const });

test("drafts that could not be read are not read as none, and the cards wait for Rules, though never for good", async () => {
  assert.equal((await shellReader(door({ inbox: box(false) }))()).sent, null);
  assert.deepEqual((await shellReader(door({ inbox: box(true) }))()).sent, []);
  let rules: { key: string; state: string }[] = [];
  const read = shellReader(door({ inbox: box(true), rules: () => rules, rulesRead: async () => ((rules = [{ key: "rule:type", state: "accepted" }]), true) }));
  const now = await read();
  assert.deepEqual([now.rules.map((r) => r.id), now.rulesRead], [["type"], true], "the rules as read, not as they were before");
  for (const rulesRead of [async () => false, () => Promise.reject(new Error("made up")), () => new Promise<boolean>(() => {})]) assert.equal((await shellReader(door({ inbox: box(true), rulesRead, rulesMs: 20 }))()).rulesRead, false);
  // One who is not the owner has no cards, and their glance counts the rules all the same, so it waits for them too.
  const others = (rulesRead: () => Promise<boolean>) => shellReader(door({ owner: false, inbox: null, rulesRead, rulesMs: 20 }))();
  assert.equal((await others(() => new Promise<boolean>(() => {}))).rulesRead, false);
  assert.equal((await others(async () => true)).rulesRead, true);
});
