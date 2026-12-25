// Undo, Turn off, Turn on, and Delete, for real: each press saved in Nate's answers in the engine's shapes, and what Rules
// shows of it before and after the engine takes it in. Made up, in memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { wordsFingerprint } from "@eve-lines/shapes";
import { emptyRule } from "../drafts/rule-draft.ts";
import type { FolderDoor } from "./browser-folder.ts";
import { placeOf, removeRule } from "./folder.ts";
import { madeUpFolder } from "./made-up-folder.ts";
import { readRuleset } from "./read.ts";
import { rulesDoor } from "./rules-door.ts";
import type { Change } from "./ruleset.ts";

const NATE = { kind: "person", id: "nate", name: "Nate" } as const;
const rule = { ...emptyRule("A test"), id: "stale", question: "Pick whether this issue is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }] };
const labels = { project: "eve", workflow: "new-issues", type: "flag", tags: [] };
const OLD = { ...rule, id: "kept", acceptedBy: "nate", acceptedAt: "2026-12-08T10:00:00-06:00" };
const LABELS = JSON.stringify({ kind: "lines-rule-labels", version: 1, ...labels });
const YESES = "rules/yeses.json";
/** A yes as the engine writes one into rules/yeses.json when it takes a press in. */
const kept = (kind: string, rule: string, at: string | undefined, question: string, words?: string) => ({ kind, rule, by: "nate", at, ...(words ? { words } : {}), answer: { question, choice: kind, sha256: `sha256:${"0".repeat(64)}` } });
const pause = (ms = 520) => new Promise((r) => setTimeout(r, ms));

/** A made-up lines file, measured on the rule's own words, as any line the lane opens is. */
const onItsWords = (file: unknown, words: string): unknown => ({ ...(file as object), lines: (file as { lines: { evidence: object }[] }).lines.map((l) => ({ ...l, evidence: { ...l.evidence, questionFingerprint: words } })) });
const setUp = async (how: { refuses?: (p: string) => boolean; me?: { kind: "person"; id: string; name: string }; folder?: boolean; line?: object | null; reopens?: boolean; /** Sends drafts to the owner, as one who is not them does. */ sends?: boolean } = {}) => {
  const at = madeUpFolder(
    {
      "rules/kept/rule.json": JSON.stringify(OLD),
      "rules/kept/labels.json": LABELS,
      ...(how.line === undefined ? {} : { "rules/kept/lines.json": JSON.stringify(onItsWords(how.line, await wordsFingerprint(OLD))) }),
      "sheets/data/answers.json": JSON.stringify({ kind: "lines-answers", about: "", answers: [] }),
      [YESES]: JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [kept("accept", "kept", OLD.acceptedAt, "accept-kept", await wordsFingerprint(OLD))] }),
    },
    { ...(how.refuses ? { refuses: how.refuses } : {}) },
  );
  const folder: FolderDoor = { can: true, kept: async () => null, open: async () => true, ask: async () => true, pick: async () => (how.folder === false ? null : at.dir), keep: async () => {} };
  const m = new Map<string, string>();
  const door = rulesDoor({ built: await readRuleset({}, null, "nate"), me: how.me ?? NATE, owner: "nate", store: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }, folder, placeOf: (d) => placeOf(d, () => assert.fail("not an admin's own")), drafter: "Nate, by hand", ...(how.reopens === false ? {} : { reopens: true }), ...(how.sends ? { outbox: async () => null } : {}) });
  await door.openFolder();
  const row = (id: string) => door.now().items.filter((i) => i.rule.id === id);
  const shows = (id: string) => row(id).map((i) => [i.state, i.uncommitted || i.waiting ? "not committed yet" : "", i.off ? "off" : ""].filter(Boolean).join(", "));
  const answers = () => JSON.parse(at.files["sheets/data/answers.json"] ?? "").answers as Record<string, string>[];
  const press = async (key: string, what: Change) => {
    const ask = await door.change(key, what, false);
    if (ask.outcome !== "asks") return ask;
    await pause();
    return door.change(key, what, true);
  };
  const convert = async (r = rule) => {
    const key = door.start(r, labels);
    if ((await door.convert(key)).outcome === "asks") {
      await pause();
      await door.convert(key);
    }
  };
  const take = (path: string, change: (v: any) => void) => {
    const v = JSON.parse(at.files[path] ?? "null");
    change(v);
    at.files[path] = JSON.stringify(v);
  };
  return { at, door, row, shows, answers, press, convert, take, m };
};

test("Turn off saves his press, shows at once, not committed yet until the engine's record has its time, and Turn on undoes it", async () => {
  const { door, shows, answers, press, take } = await setUp();
  assert.deepEqual(await press("rule:kept", "off"), { outcome: "done", says: "kept is off, and not committed yet." });
  assert.deepEqual(shows("kept"), ["accepted, not committed yet, off"]);
  const saved = answers().at(-1)!;
  assert.deepEqual({ ...saved, answeredAt: "" }, { question: "state-kept", kind: "state", rule: "kept", choice: "off", choiceText: "Off", notes: "", answeredAt: "", via: "save" });
  take(YESES, (y) => y.yeses.push(kept("off", "kept", saved["answeredAt"], "state-kept")));
  await door.refresh();
  assert.deepEqual(shows("kept"), ["accepted, off"]);
  await press("rule:kept", "on");
  assert.deepEqual(shows("kept"), ["accepted, not committed yet"]);
  assert.equal(answers().at(-1)?.["choice"], "on");
});

test("Undo of a rule just converted makes it a draft at once, with the yes and the undo both saved", async () => {
  const { shows, answers, press, convert } = await setUp();
  await convert();
  assert.deepEqual(shows("stale"), ["accepted, not committed yet"]);
  assert.deepEqual(await press("rule:stale", "undo"), { outcome: "done", says: "stale is a draft again, and not committed yet. Your yes and the undo are both on record." });
  assert.deepEqual(shows("stale"), ["draft, not committed yet"]);
  const words = await wordsFingerprint(rule);
  assert.deepEqual(answers().map((a) => [a["kind"], a["words"]]), [["convert", words], ["undo-convert", words]]);
  assert.deepEqual({ ...answers().at(-1), answeredAt: "", words: "" }, { question: "undo-convert-stale", kind: "undo-convert", rule: "stale", words: "", choice: "undo", choiceText: "Undo", notes: "", answeredAt: "", via: "save" });
});

test("Undo of a rule the engine took in: a draft though its file still says accepted, and then when the engine marks it", async () => {
  const { door, row, shows, answers, press, convert, take } = await setUp();
  await convert();
  const yes = answers().at(-1)!["answeredAt"];
  take("rules/stale/rule.json", (r) => Object.assign(r, { acceptedBy: "nate", acceptedAt: yes }));
  await door.refresh();
  assert.deepEqual(shows("stale"), ["accepted"]);
  await press("rule:stale", "undo");
  assert.deepEqual(shows("stale"), ["draft, not committed yet"]);
  assert.equal(row("stale")[0]?.rule.acceptedBy, null);
  take("rules/stale/rule.json", (r) => Object.assign(r, { acceptedBy: null, acceptedAt: null }));
  const words = await wordsFingerprint(rule);
  take(YESES, (y) => y.yeses.push(kept("accept", "stale", yes, "convert-stale", words), kept("undo", "stale", answers().at(-1)!["answeredAt"], "undo-convert-stale", words)));
  await door.refresh();
  assert.deepEqual(shows("stale"), ["draft"]);
});

test("a draft from an Undo opens to be written again, once, and converts again with a new yes", async () => {
  const { door, shows, answers, press, convert } = await setUp();
  await convert();
  await press("rule:stale", "undo");
  const key = door.edit("rule:stale");
  door.save(key, { ...rule, question: "Pick whether this issue is old." }, labels);
  assert.deepEqual(shows("stale"), ["draft"], "shown once, as the one being written");
  assert.equal((await door.convert(key)).outcome, "done");
  assert.deepEqual(shows("stale"), ["accepted, not committed yet"]);
  assert.deepEqual(answers().map((a) => a["kind"]), ["convert", "undo-convert", "convert"]);
});

test("Delete of a rule just converted: the press is saved, the folder goes, and only that folder", async () => {
  const { at, shows, answers, press, convert } = await setUp();
  await convert();
  assert.deepEqual(await press("rule:stale", "delete"), { outcome: "done", says: "stale is deleted. Your yes and the Delete are both on record." });
  assert.deepEqual(shows("stale"), []);
  assert.deepEqual(Object.keys(at.files).filter((f) => f.startsWith("rules/")).sort(), ["rules/kept/labels.json", "rules/kept/rule.json", YESES]);
  assert.deepEqual({ ...answers().at(-1), answeredAt: "" }, { question: "delete-convert-stale", kind: "delete-convert", rule: "stale", words: await wordsFingerprint(rule), choice: "delete", choiceText: "Delete", notes: "", answeredAt: "", via: "save" });
});

test("a rule he converted whose folder is gone shows, and Delete closes it, as stale-issues' is", async () => {
  const { at, door, shows, answers, press, convert } = await setUp();
  await convert();
  for (const f of Object.keys(at.files)) if (f.startsWith("rules/stale/")) delete at.files[f];
  await door.refresh();
  assert.deepEqual(shows("stale"), ["gone"]);
  await press("rule:stale", "delete");
  assert.deepEqual(shows("stale"), []);
  assert.deepEqual(answers().map((a) => a["kind"]), ["convert", "delete-convert"]);
});

test("a folder that will not go: the yes is ended all the same, and it shows as a draft with Delete on it", async () => {
  const { shows, row, answers, press, convert } = await setUp({ refuses: (p) => p === "rules/stale" });
  await convert();
  const got = await press("rule:stale", "delete");
  assert.ok(got.outcome === "refused" && got.why.includes("the folder said no"), JSON.stringify(got));
  assert.deepEqual(shows("stale"), ["draft, not committed yet"]);
  assert.equal(row("stale")[0]?.noDelete, false);
  assert.equal(answers().at(-1)?.["kind"], "delete-convert");
});

test("a press that could not be saved changes nothing, and no folder goes", async () => {
  let closed = false;
  const { at, shows, press, convert } = await setUp({ refuses: (p) => closed && p.endsWith("answers.json") });
  await convert();
  closed = true;
  for (const what of ["undo", "off", "delete"] as const) assert.equal((await press("rule:stale", what)).outcome, "refused", what);
  assert.deepEqual(shows("stale"), ["accepted, not committed yet"]);
  assert.ok(at.files["rules/stale/rule.json"]);
});

test("a rule converted over one that was accepted is never offered Delete: it would take that rule too", async () => {
  const { at, door, row, press, convert } = await setUp();
  await convert({ ...rule, id: "kept" });
  assert.deepEqual([row("kept")[0]?.uncommitted, row("kept")[0]?.noDelete], [true, true]);
  assert.equal((await door.change("rule:kept", "delete", true)).outcome, "refused");
  // Nor once it is undone, while the acceptance under it stands.
  await press("rule:kept", "undo");
  assert.equal(row("kept")[0]?.state, "draft");
  assert.equal((await door.change("rule:kept", "delete", true)).outcome, "refused");
  assert.ok(at.files["rules/kept/rule.json"]);
});

test("an accepted rule he did not convert has no Undo and no Delete", async () => {
  const { door, answers } = await setUp();
  for (const what of ["undo", "delete"] as const) assert.equal((await door.change("rule:kept", what, true)).outcome, "refused", what);
  assert.deepEqual(answers(), []);
});

test("Off lasts through an Undo and a new Convert: only On resumes a rule", async () => {
  const { shows, press, convert } = await setUp();
  await convert();
  await press("rule:stale", "off");
  await press("rule:stale", "undo");
  await convert({ ...rule, question: "Pick whether this issue is old." });
  assert.deepEqual(shows("stale"), ["accepted, not committed yet, off"]);
});

test("another person's press saves nothing", async () => {
  const { at, door } = await setUp({ me: { kind: "person", id: "ana", name: "Ana" } });
  for (const yes of [false, true]) assert.equal((await door.change("rule:kept", "off", yes)).outcome, "refused");
  assert.deepEqual(at.writes, []);
});

test("a draft on this device is deleted with no answer saved, and its words are kept on the device", async () => {
  const { at, door, shows, press, m } = await setUp();
  const key = door.start(rule, labels);
  assert.deepEqual(await press(key, "delete"), { outcome: "done", says: "stale is deleted. A copy of its words stays on this device." });
  assert.deepEqual(shows("stale"), []);
  assert.deepEqual(at.writes, []);
  assert.deepEqual(JSON.parse(m.get("wx.lines.deleted-drafts.nate") ?? "")[0].rule, rule);
});

test("a person who is not the owner deletes their own draft: it asks first, its words are kept here, and a copy sent to the owner stays", async () => {
  const me = { kind: "person", id: "bo", name: "Bo" } as const;
  const { door, answers, press, m, shows } = await setUp({ me, sends: true });
  const gone = () => (JSON.parse(m.get("wx.lines.deleted-drafts.bo") ?? "[]") as { rule: { id: string } }[]).map((d) => d.rule.id);
  const key = door.start(rule, labels);
  assert.deepEqual(await door.change(key, "delete", false), { outcome: "asks", says: "Delete stale? It leaves Rules. A copy of its words stays on this device, on record." });
  assert.deepEqual([shows("stale"), gone()], [["draft"], []], "a press that asks deletes nothing");
  await pause();
  assert.deepEqual(await door.change(key, "delete", true), { outcome: "done", says: "stale is deleted. A copy of its words stays on this device." });
  assert.deepEqual([shows("stale"), gone()], [[], ["stale"]]);
  // One that was sent: the owner has a copy, and this Delete is not of that.
  const sent = door.start({ ...rule, id: "sent-one" }, labels);
  assert.equal((await door.send!(sent)).outcome, "done");
  const ask = await door.change(sent, "delete", false);
  assert.equal(ask.outcome === "asks" && ask.says, "Delete sent-one? It leaves Rules. A copy of its words stays on this device, on record. The owner keeps the copy you sent.");
  assert.deepEqual(await press(sent, "delete"), { outcome: "done", says: "sent-one is deleted. A copy of its words stays on this device. The owner keeps the copy you sent." });
  assert.deepEqual([gone(), answers()], [["stale", "sent-one"], []]);
});

test("what is in the repo stays the owner's to delete, a draft there too, and it is refused before anything is read", async () => {
  const me = { kind: "person", id: "bo", name: "Bo" } as const;
  const { door, at, shows } = await setUp({ me, sends: true });
  at.files["rules/half/rule.json"] = JSON.stringify({ ...rule, id: "half" });
  at.files["rules/half/labels.json"] = LABELS;
  await door.refresh();
  assert.deepEqual(shows("half"), ["draft"]);
  for (const id of ["half", "kept"]) for (const yes of [false, true]) assert.deepEqual(await door.change(`rule:${id}`, "delete", yes), { outcome: "refused", why: "Only Lines' owner can accept. Nothing changed." });
  assert.ok(at.files["rules/half/rule.json"]);
});

test("two presses at the same second read in the order they were saved", async () => {
  const words = await wordsFingerprint(rule);
  const at = "2026-12-10T01:00:00-06:00";
  const yes = { question: "convert-stale", kind: "convert", rule: "stale", words, shown: words, choice: "accept", choiceText: "", notes: "", answeredAt: at, via: "save" };
  const undo = { question: "undo-convert-stale", kind: "undo-convert", rule: "stale", words, choice: "undo", choiceText: "", notes: "", answeredAt: at, via: "save" };
  const read = async (answers: unknown[]) => (await readRuleset({ "rules/stale/rule.json": JSON.stringify(rule) }, { kind: "lines-answers", answers }, "nate")).rulings["stale"]?.accepted;
  assert.deepEqual([await read([yes, undo]), await read([undo, yes])], [false, true]);
});

test("a folder's name is a rule's id or nothing is taken out", async () => {
  const at = madeUpFolder({ "rules/lists.json": "{}", "rules/type/rule.json": "{}", "sheets/data/answers.json": "{}" });
  for (const bad of ["", ".", "..", "../sheets", "type/rule.json", "lists.json", "Type"]) await assert.rejects(removeRule(at.dir, bad), /not a rule's id/, bad);
  assert.equal(Object.keys(at.files).length, 3);
});

// A line as Nate signs one, from the made-up example, for the rule here: with a file line, or with none.
const made = JSON.parse(readFileSync(new URL("../../../../packages/shapes/examples/lines.made-up.json", import.meta.url), "utf8"));
const lineOf = (file: boolean, more = {}) => {
  const [l] = made.lines as [any];
  const line = { ...l, rule: "kept", signedBy: "nate", call: 0.5, file: file ? 0.9 : null, evidence: { ...l.evidence, aboveFile: file ? { cases: 100, right: 100 } : null } };
  return { version: 1, lines: [line], ...more };
};

test("Reopen saves his press in the engine's shape, is not committed yet until the record has its time, and turns nothing on or off", async () => {
  const { door, row, shows, answers, press, take } = await setUp({ line: lineOf(true) });
  assert.deepEqual([row("kept")[0]?.state, row("kept")[0]?.fileLine], ["signed", true]);
  assert.deepEqual(await press("rule:kept", "reopen"), { outcome: "done", says: "kept's Reopen is saved, and not committed yet. Your Brief takes it when it is next deployed." });
  assert.deepEqual(shows("kept"), ["signed, not committed yet"]);
  const saved = answers().at(-1)!;
  assert.deepEqual({ ...saved, answeredAt: "" }, { question: "reopen-kept", kind: "reopen", rule: "kept", choice: "reopen", choiceText: "Reopen", notes: "", answeredAt: "", via: "save" });
  assert.match(saved["answeredAt"]!, /[+-]\d\d:\d\d$/);
  // The engine's record of it, beside no Off or On: the rule is on.
  take(YESES, (y) => y.yeses.push(kept("reopen", "kept", saved["answeredAt"], "reopen-kept")));
  await door.refresh();
  assert.deepEqual(shows("kept"), ["signed"]);
});

test("Reopen and Off stand apart: each waits for its own record, and neither changes the other", async () => {
  const { door, shows, answers, press, take } = await setUp({ line: lineOf(true) });
  await press("rule:kept", "reopen");
  const reopened = answers().at(-1)!["answeredAt"];
  await press("rule:kept", "off");
  const off = answers().at(-1)!["answeredAt"];
  assert.deepEqual(shows("kept"), ["signed, not committed yet, off"]);
  take(YESES, (y) => y.yeses.push(kept("reopen", "kept", reopened, "reopen-kept")));
  await door.refresh();
  assert.deepEqual(shows("kept"), ["signed, not committed yet, off"], "Off still waits");
  take(YESES, (y) => y.yeses.push(kept("off", "kept", off, "state-kept")));
  await door.refresh();
  assert.deepEqual(shows("kept"), ["signed, off"]);
});

test("Reopen is only for a rule with a file line Nate signed", async () => {
  for (const [what, line] of [["no lines file", undefined], ["no file line", lineOf(false)], ["a made-up lines file", lineOf(true, { madeUp: true })], ["a line someone else signed", { version: 1, lines: [{ ...lineOf(true).lines[0], signedBy: "ana" }] }], ["another rule's line", { version: 1, lines: [{ ...lineOf(true).lines[0], rule: "other" }] }]] as const) {
    const { door, row, answers } = await setUp(line === undefined ? {} : { line });
    assert.ok(!row("kept")[0]?.fileLine, what);
    assert.deepEqual(await door.change("rule:kept", "reopen", true), { outcome: "refused", why: "Only a rule with a file line you signed can be reopened. Nothing changed." }, what);
    assert.deepEqual(answers(), [], what);
  }
});

test("another person's Reopen saves nothing", async () => {
  const { at, door } = await setUp({ line: lineOf(true), me: { kind: "person", id: "ana", name: "Ana" } });
  for (const yes of [false, true]) assert.equal((await door.change("rule:kept", "reopen", yes)).outcome, "refused");
  assert.deepEqual(at.writes, []);
});

test("until Nate has seen it in the lab, the workbench has no Reopen", async () => {
  const { door, row, answers } = await setUp({ line: lineOf(true), reopens: false });
  assert.equal(row("kept")[0]?.state, "signed");
  assert.equal((await door.change("rule:kept", "reopen", true)).outcome, "refused");
  assert.deepEqual(answers(), []);
});

