// A Lines folder that is not Nate's: an admin's own, with rules/ and no sheet. Every press is a yes in rules/yeses.json, through
// packages/rules. A made-up folder, in memory.
import assert from "node:assert/strict";
import { test } from "node:test";

import { folderRepo } from "@eve-lines/rules/folder";
import { parseYeses, wordsFingerprint } from "@eve-lines/shapes";
import { emptyRule } from "../drafts/rule-draft.ts";
import type { FolderDoor } from "./browser-folder.ts";
import { placeOf } from "./folder.ts";
import { madeUpFolder } from "./made-up-folder.ts";
import { ownPlace, Refused } from "./place.ts";
import { readRuleset, rulesOf } from "./read.ts";
import { rulesDoor } from "./rules-door.ts";
import type { Change } from "./ruleset.ts";

const ANA = { kind: "person", id: "ana", name: "ana" } as const;
const rule = { ...emptyRule("A test"), id: "stale", question: "Pick whether this issue is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }] };
const labels = { project: "shop", workflow: "orders", type: "flag", tags: [] };
const YESES = "rules/yeses.json";
const pause = (ms = 520) => new Promise((r) => setTimeout(r, ms));
/** Someone else's rule, as a stranger's copy begins with ours. */
const THEIRS = { ...rule, id: "theirs", acceptedBy: "nate", acceptedAt: "2026-12-08T10:00:00-06:00" };

const setUp = async (how: { me?: { kind: "person"; id: string; name: string }; owner?: string | null; sheet?: boolean } = {}) => {
  const at = madeUpFolder({ "config/owner.json": JSON.stringify({ github: how.owner === undefined ? "ana" : how.owner }), "rules/theirs/rule.json": JSON.stringify(THEIRS), ...(how.sheet ? { "sheets/data/state.json": "{}" } : {}) });
  const folder: FolderDoor = { can: true, kept: async () => null, open: async () => true, ask: async () => true, pick: async () => at.dir, keep: async () => {} };
  const m = new Map<string, string>();
  const door = rulesDoor({ built: await readRuleset({}, null, "ana"), me: how.me ?? ANA, owner: "ana", store: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }, folder, drafter: "ana, by hand", reopens: true, placeOf: (d) => placeOf(d, (dir) => ownPlace(folderRepo(dir), "ana")) });
  await door.openFolder();
  const row = (id: string) => door.now().items.find((i) => i.rule.id === id);
  const shows = (id: string) => { const i = row(id); return i ? [i.state, i.uncommitted || i.waiting ? "not committed yet" : "", i.off ? "off" : ""].filter(Boolean).join(", ") : "not there"; };
  const yeses = () => parseYeses(JSON.parse(at.files[YESES] ?? `{"kind":"lines-yeses","version":1,"yeses":[]}`)).yeses;
  const press = async (key: string, what: Change) => {
    const ask = await door.change(key, what, false);
    if (ask.outcome !== "asks") return ask;
    await pause();
    return door.change(key, what, true);
  };
  return { at, door, row, shows, yeses, press };
};

test("a folder with rules/ and no sheet is Lines': it opens, and a rule someone else accepted is a draft there", async () => {
  const { door, shows } = await setUp();
  assert.equal(door.now().folder, null);
  assert.equal(shows("theirs"), "draft");
  assert.equal(typeof door.rulesNow()?.readAt, "string");
});

test("Convert there writes the rule and the owner's yes in rules/, nothing in a sheet, and Rules shows it accepted", async () => {
  const { at, door, shows, yeses } = await setUp();
  assert.deepEqual(await door.convert(door.start(rule, labels)), { outcome: "done", says: "stale is in Rules, accepted, and saved in your Lines folder." });
  assert.equal(shows("stale"), "accepted");
  assert.deepEqual(yeses().map((y) => [y.kind, y.rule, y.by]), [["accept", "stale", "ana"]]);
  assert.ok(!Object.keys(at.files).some((f) => f.startsWith("sheets/")));
  assert.deepEqual([...at.writes].sort(), ["rules/lists.json", "rules/stale/labels.json", "rules/stale/rule.json", YESES]);
});

test("off, on, and undo are yeses there, each shown at once; a delete takes the folder and leaves the yeses", async () => {
  const { at, door, shows, yeses, press } = await setUp();
  await door.convert(door.start(rule, labels));
  assert.deepEqual(await press("rule:stale", "off"), { outcome: "done", says: "stale is off, and that is saved in your Lines folder." });
  assert.equal(shows("stale"), "accepted, off");
  await press("rule:stale", "on");
  assert.equal(shows("stale"), "accepted");
  await press("rule:stale", "undo");
  assert.equal(shows("stale"), "draft");
  await press("rule:stale", "delete");
  assert.equal(shows("stale"), "not there");
  assert.deepEqual(yeses().map((y) => y.kind), ["accept", "off", "on", "undo", "delete"]);
  assert.ok(!Object.keys(at.files).some((f) => f.startsWith("rules/stale/")));
});

test("an undone rule converts again, with no ask, since nothing is lost", async () => {
  const { door, shows, press, yeses } = await setUp();
  await door.convert(door.start(rule, labels));
  await press("rule:stale", "undo");
  const key = door.edit("rule:stale");
  assert.equal((await door.convert(key)).outcome, "done");
  assert.equal(shows("stale"), "accepted");
  assert.deepEqual(yeses().map((y) => y.kind), ["accept", "undo", "accept"]);
});

test("what packages/rules refuses is said in its own words, and nothing is written", async () => {
  // The page was built when the folder was ana's, and it is bo's now.
  const { at, door, shows } = await setUp({ owner: "bo" });
  const key = door.start(rule, labels);
  assert.deepEqual(await door.convert(key), { outcome: "refused", why: "Only bo gives a yes here, and this one is ana's. Nothing changed." });
  assert.equal(shows("stale"), "draft");
  assert.deepEqual(at.writes, []);
  const none = await setUp({ owner: null });
  const got = await none.door.convert(none.door.start(rule, labels));
  assert.ok(got.outcome === "refused" && got.why.includes("Run lines init"), JSON.stringify(got));
});

test("another person's press there writes nothing", async () => {
  const { at, door } = await setUp({ me: { kind: "person", id: "bo", name: "bo" } });
  assert.equal((await door.convert(door.start(rule, labels))).outcome, "refused");
  for (const yes of [false, true]) assert.equal((await door.change("rule:theirs", "delete", yes)).outcome, "refused");
  assert.deepEqual(at.writes, []);
});

test("a folder with Nate's sheet and none of his answers never takes a yes in rules/", async () => {
  const { at, door } = await setUp({ sheet: true });
  assert.match(door.now().folder?.says ?? "", /^That is not your main Lines folder/);
  assert.equal((await door.convert(door.start(rule, labels))).outcome, "refused");
  assert.deepEqual(at.writes, []);
});

test("by its yeses alone: whose, in what order, and over which words", async () => {
  const words = await wordsFingerprint(rule);
  const at = (h: number) => `2026-12-10T0${h}:00:00-06:00`;
  const yes = (kind: string, h: number, more: object = { words }, by = "ana") => ({ kind, rule: "stale", by, at: at(h), ...more });
  const state = async (yeses: object[], file: object | null = { ...rule, acceptedBy: "ana", acceptedAt: at(1) }) => {
    const read = await readRuleset({ [YESES]: JSON.stringify({ kind: "lines-yeses", version: 1, yeses }), ...(file ? { "rules/stale/rule.json": JSON.stringify(file) } : {}) }, null, "ana");
    const [i] = rulesOf(read, "ana");
    return i ? [i.state, i.off ? "off" : "", i.converted ? "can undo" : ""].filter(Boolean).join(", ") : "not there";
  };
  assert.equal(await state([yes("accept", 1)]), "accepted, can undo");
  assert.equal(await state([yes("accept", 1)], { ...rule, acceptedBy: "Ana", acceptedAt: at(1) }), "accepted, can undo", "GitHub reads big and small letters as one");
  assert.equal(await state([yes("accept", 1, { words }, "bo")], { ...rule, acceptedBy: "bo", acceptedAt: at(1) }), "draft", "someone else's yes");
  assert.equal(await state([yes("accept", 1), yes("undo", 2)]), "draft", "its file still says accepted");
  assert.equal(await state([yes("undo", 1), yes("accept", 1)]), "accepted, can undo", "on a tie, the later in the list");
  assert.equal(await state([yes("accept", 1), yes("undo", 1)]), "draft");
  assert.equal(await state([yes("undo", 2, { words }, "bo"), yes("accept", 1)]), "accepted, can undo", "someone else's undo is nothing");
  assert.equal(await state([yes("accept", 1, { words: `sha256:${"0".repeat(64)}` })]), "draft", "its words are not the ones accepted");
  assert.equal(await state([yes("accept", 1), yes("off", 2, {}), yes("on", 3, {}), yes("off", 4, {})]), "accepted, off, can undo");
  assert.equal(await state([yes("accept", 1), yes("off", 2, {}, "bo")]), "accepted, can undo");
  assert.equal(await state([yes("accept", 1)], null), "not there", "its folder went with no delete");
  assert.equal(await state([yes("accept", 1), yes("delete", 2)], null), "not there");
});

test("in Nate's checkout, a press the engine took in before is not the one he pressed now", async () => {
  const words = await wordsFingerprint(rule);
  const at = (h: number) => `2026-12-10T0${h}:00:00-06:00`;
  const saved = (kind: string, choice: string, h: number) => ({ question: `${kind}-stale`, kind, rule: "stale", words, shown: words, choice, choiceText: "", notes: "", answeredAt: at(h), via: "save" });
  const kept = (kind: string, h: number) => ({ kind, rule: "stale", by: "ana", at: at(h), words });
  const read = await readRuleset(
    { "rules/stale/rule.json": JSON.stringify(rule), [YESES]: JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [kept("accept", 1), kept("undo", 2)] }) },
    { kind: "lines-answers", answers: [saved("convert", "accept", 1), saved("undo-convert", "undo", 2), saved("convert", "accept", 3), saved("undo-convert", "undo", 4)] },
    "ana",
  );
  assert.deepEqual([read.rulings["stale"]?.accepted, read.rulings["stale"]?.waiting], [false, true]);
});

test("rules that moved between the read and the write are said as that, and any other failure as itself", async () => {
  const files = { "config/owner.json": JSON.stringify({ github: "ana" }) };
  const of = (e: Error) => ownPlace({ read: async () => ({ files, at: "a" }), write: async () => Promise.reject(e) }, "ana").convert({ rule, labels }, "2026-12-10T01:00:00-06:00");
  await assert.rejects(of(Object.assign(new Error("moved"), { stale: true })), (e) => e instanceof Refused && /changed since you looked/.test(e.message));
  await assert.rejects(of(new Error("the disk is full")), (e) => e instanceof Error && !(e instanceof Refused) && e.message === "the disk is full");
});

test("a yeses file that cannot be read is a problem in words, and the rules still show", async () => {
  const read = await readRuleset({ [YESES]: "{half", "rules/stale/rule.json": JSON.stringify(rule) }, null, "ana");
  assert.deepEqual([read.problems, read.rules.length], [[{ file: YESES, problem: "It cannot be read: it does not fit its shape." }], 1]);
});

test("in Nate's checkout, a yes given on the hosted workbench counts, and waits for nothing", async () => {
  const words = await wordsFingerprint(rule);
  const at = (h: number) => `2026-12-10T0${h}:00:00-06:00`;
  const hosted = (kind: string, h: number, more: object = {}) => ({ kind, rule: "stale", by: "ana", at: at(h), via: "hosted", ...(["accept", "undo", "delete"].includes(kind) ? { words } : {}), ...more });
  const state = async (yeses: object[], accepted: string | null, saved: object[] = []) => {
    // The shape with \`via\` joins with the engine's own change, so the reading is handed what that shape gives.
    const read = await readRuleset({ "rules/stale/rule.json": JSON.stringify({ ...rule, acceptedBy: accepted && "ana", acceptedAt: accepted }), [YESES]: JSON.stringify({ kind: "lines-yeses", version: 1, yeses }) }, { kind: "lines-answers", answers: saved }, "ana");
    const [i] = rulesOf(read, "ana");
    return i ? [i.state, i.off ? "off" : "", i.converted ? "can undo" : "", i.uncommitted || i.waiting ? "waits" : ""].filter(Boolean).join(", ") : read.problems[0]?.problem;
  };
  assert.equal(await state([hosted("accept", 1)], at(1)), "accepted, can undo");
  assert.equal(await state([hosted("accept", 1), hosted("off", 2)], at(1)), "accepted, off, can undo");
  assert.equal(await state([hosted("accept", 1), hosted("undo", 2)], null), "draft");
  // And a press here after it, not taken in yet, waits as ever.
  const off = { question: "state-stale", kind: "state", rule: "stale", choice: "off", choiceText: "Off", notes: "", answeredAt: at(3), via: "save" };
  assert.equal(await state([hosted("accept", 1), hosted("on", 2)], at(1), [off]), "accepted, off, can undo, waits");
});
