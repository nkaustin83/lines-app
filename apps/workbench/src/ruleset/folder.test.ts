// The main checkout, read and written through a folder grant. Made up, in memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { wordsFingerprint } from "@eve-lines/shapes";
import { emptyRule } from "../drafts/rule-draft.ts";
import { placeOf, readFolder, writeConverted } from "./folder.ts";
import { madeUpFolder } from "./made-up-folder.ts";
import { readRuleset, rulesOf } from "./read.ts";
import { localTime, withAdded } from "./times.ts";

const ROOT = new URL("../../../../", import.meta.url);
// The four rules Lines began with, as accepted ones, whatever Nate has converted, changed, or undone since: a press of
// Nate's must never fail a check.
const FOUR = ["area", "has-proof", "priority", "type"];
const real = (): Record<string, string> => {
  const out: Record<string, string> = { "rules/lists.json": readFileSync(new URL("rules/lists.json", ROOT), "utf8") };
  for (const id of FOUR) {
    out[`rules/${id}/rule.json`] = JSON.stringify({ ...JSON.parse(readFileSync(new URL(`rules/${id}/rule.json`, ROOT), "utf8")), acceptedBy: "nate", acceptedAt: "2026-12-08T10:00:00-06:00" });
    out[`rules/${id}/labels.json`] = readFileSync(new URL(`rules/${id}/labels.json`, ROOT), "utf8");
  }
  return out;
};
const ANSWER = { question: "made-up", shown: "0123456789ab", choice: "a", choiceText: "A", notes: "", answeredAt: "2026-12-09T10:00:00-06:00", via: "save" };
const set = (how = {}) => madeUpFolder({ ...real(), "sheets/data/answers.json": JSON.stringify({ kind: "lines-answers", about: "Made up.", answers: [ANSWER] }) }, how);
const rule = { ...emptyRule("A test"), id: "stale", question: "Pick whether this GitHub issue is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }] };
const labels = { project: "eve", workflow: "new-issues", type: "flag", tags: ["github"] };
const WHEN = "2026-12-09T22:40:00-06:00";
const shown = async (at: ReturnType<typeof set>) => {
  const { files, answers } = await readFolder(at.dir);
  const read = await readRuleset(files, answers, "nate");
  return Object.fromEntries(rulesOf(read, "nate").map((i) => [i.rule.id, [i.state, i.uncommitted, i.labels.project]]));
};

test("the folder's rules read, with their labels and Nate's lists", async () => {
  assert.deepEqual(await shown(set()), { area: ["accepted", false, "eve"], "has-proof": ["accepted", false, "eve"], priority: ["accepted", false, "eve"], type: ["accepted", false, "eve"] });
});

test("Convert's write, and Rules shows it accepted, and not committed yet, with nothing else run", async () => {
  const at = set();
  await writeConverted(at.dir, { rule, labels }, WHEN);
  assert.deepEqual((await shown(at))["stale"], ["accepted", true, "eve"]);
  // Only the rule, its labels, and the answers, and the yes last of all.
  assert.deepEqual(at.writes, ["rules/stale/rule.json", "rules/stale/labels.json", "sheets/data/answers.json"]);
});

test("the rule's file never says who accepted it, whatever the form held", async () => {
  const at = set();
  await writeConverted(at.dir, { rule: { ...rule, acceptedBy: "nate", acceptedAt: WHEN }, labels }, WHEN);
  const file = JSON.parse(at.files["rules/stale/rule.json"] ?? "");
  assert.deepEqual([file.acceptedBy, file.acceptedAt], [null, null]);
});

test("the yes is in the engine's shape, after every answer already there", async () => {
  const at = set();
  await writeConverted(at.dir, { rule, labels }, WHEN);
  const words = await wordsFingerprint(rule);
  const doc = JSON.parse(at.files["sheets/data/answers.json"] ?? "");
  assert.deepEqual(doc, { kind: "lines-answers", about: "Made up.", answers: [ANSWER, { question: "convert-stale", kind: "convert", rule: "stale", words, shown: words, choice: "accept", choiceText: "Convert", notes: "", answeredAt: WHEN, via: "save" }] });
});

test("an answer the sheet saves while Convert works is kept", async () => {
  const at = set();
  const second = { ...ANSWER, question: "another" };
  // The sheet's Save lands as the rule's file is written, before the yes is.
  const plain = at.dir.getDirectoryHandle.bind(at.dir);
  const dir = { ...at.dir, getDirectoryHandle: async (name: string, how?: { create?: boolean }) => {
    if (name === "rules" && how?.create) at.files["sheets/data/answers.json"] = JSON.stringify({ kind: "lines-answers", about: "Made up.", answers: [ANSWER, second] });
    return plain(name, how);
  } };
  await writeConverted(dir, { rule, labels }, WHEN);
  assert.deepEqual(JSON.parse(at.files["sheets/data/answers.json"] ?? "").answers.map((a: { question: string }) => a.question), ["made-up", "another", "convert-stale"]);
});

test("a yes to other words accepts nothing: the rule shows as a draft", async () => {
  const at = set();
  await writeConverted(at.dir, { rule, labels }, WHEN);
  const file = JSON.parse(at.files["rules/stale/rule.json"] ?? "");
  at.files["rules/stale/rule.json"] = JSON.stringify({ ...file, question: "Pick something else." });
  assert.deepEqual((await shown(at))["stale"], ["draft", false, "eve"]);
});

test("once the engine marks the file, it is accepted, and the second mark is gone", async () => {
  const at = set();
  await writeConverted(at.dir, { rule, labels }, WHEN);
  const file = JSON.parse(at.files["rules/stale/rule.json"] ?? "");
  at.files["rules/stale/rule.json"] = JSON.stringify({ ...file, acceptedBy: "nate", acceptedAt: WHEN });
  assert.deepEqual((await shown(at))["stale"], ["accepted", false, "eve"]);
});

test("a yes that could not be written leaves a draft, not an accepted rule, and Nate's answers as they were", async () => {
  const at = set({ refuses: (p: string) => p.endsWith("answers.json") });
  const before = at.files["sheets/data/answers.json"];
  await assert.rejects(writeConverted(at.dir, { rule, labels }, WHEN), /the folder said no/);
  assert.deepEqual((await shown(at))["stale"], ["draft", false, "eve"]);
  assert.equal(at.files["sheets/data/answers.json"], before);
});

test("answers that cannot be read stop it before anything is written", async () => {
  const at = set();
  at.files["sheets/data/answers.json"] = "{half";
  await assert.rejects(writeConverted(at.dir, { rule, labels }, WHEN), /answers file could not be read/);
  assert.deepEqual(at.writes, []);
});

test("a new project goes on Nate's lists, and a list with nothing new is not written", async () => {
  const at = set();
  await writeConverted(at.dir, { rule, labels: { ...labels, project: "shop" } }, WHEN);
  const lists = JSON.parse(at.files["rules/lists.json"] ?? "");
  assert.deepEqual([lists.kind, lists.projects, lists.workflows], ["lines-lists", ["eve", "shop"], ["new-issues"]]);
});

test("a rule with a line Nate signed says signed, and a made-up lines file signs nothing", async () => {
  const lines = JSON.parse(readFileSync(new URL("packages/shapes/examples/lines.made-up.json", ROOT), "utf8"));
  const [line] = lines.lines;
  const at = set();
  // Measured on the words type has now, as any line the lane opens is.
  const words = await wordsFingerprint(JSON.parse(at.files["rules/type/rule.json"]!));
  const { madeUp: _, ...file } = { ...lines, lines: [{ ...line, rule: "type", signedBy: "nate", evidence: { ...line.evidence, questionFingerprint: words } }] };
  at.files["rules/type/lines.json"] = JSON.stringify({ ...file, madeUp: true });
  assert.deepEqual((await shown(at))["type"], ["accepted", false, "eve"]);
  at.files["rules/type/lines.json"] = JSON.stringify(file);
  assert.deepEqual((await shown(at))["type"], ["signed", false, "eve"]);
});

test("only the main Lines folder is taken: one with no answers of Nate's is refused in words", async () => {
  const own = () => assert.fail("this one is not an admin's own");
  assert.equal(typeof (await placeOf(set().dir, own)), "object");
  // A lane's worktree, or his own folder with its answers harmed: a yes kept there is one the engine would never find.
  const worktree = { ...real(), "sheets/data/state.json": "{}" };
  assert.match(String(await placeOf(madeUpFolder(worktree).dir, own)), /^That is not your main Lines folder/);
  assert.match(String(await placeOf(madeUpFolder({ ...worktree, "sheets/data/answers.json": "{half" }).dir, own)), /^That is not your main Lines folder/);
  assert.match(String(await placeOf(madeUpFolder({ "src/a.ts": "" }).dir, own)), /^That is not a Lines folder/);
});

test("a time is written with its offset, as the sheet writes one", () => {
  assert.match(localTime(new Date("2026-12-10T04:40:00Z")), /^2026-12-(09|10)T\d\d:40:00[+-]\d\d:\d\d$/);
  assert.equal(Date.parse(localTime(new Date("2026-12-10T04:40:00Z"))), Date.parse("2026-12-10T04:40:00Z"));
});

test("what Nate adds to a list in the form is there to pick before it is written", () => {
  assert.deepEqual(withAdded({ project: ["eve"], workflow: [], type: ["label"] }, { project: ["shop", "eve"] }), { project: ["eve", "shop"], workflow: [], type: ["label"] });
});
