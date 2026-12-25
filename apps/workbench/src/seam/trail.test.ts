// Find and the trail, shell Part 4, in Nate's "now" order of Dec 17: "search() finds rules by name, question and signer.
// history(about) gives a rule's history from its commits: drafted, accepted, signed, turned off, undone, each with its time and
// who. Undo stays where Rules has it." Every rule, name and handle here is made up.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Yes } from "@eve-lines/shapes";

import type { ReadRule } from "../rules/read-rules.ts";
import { baseMatcher, FoundShape, HistoryShape } from "./base-at-run.ts";
import { linesSeam } from "./lines-seam.ts";
import { draftStep, runBook } from "./runs.ts";
import { findRules, historyAbout, signerName, trailOf } from "./trail.ts";

const OWNER = "made-up-owner";
const ACCOUNT = "lines:abc123 Made Up Signer";
const FP = `sha256:${"a".repeat(64)}`;
const who = { kind: "person" as const, id: OWNER, name: "Owner" };

const ruleOf = (id: string, question: string): ReadRule => ({ folder: id, file: `rules/${id}/rule.json`, rule: { id, question } as never });
const RULES: ReadRule[] = [ruleOf("made-up-size", "How big is the made-up thing?"), ruleOf("made-up-colour", "What colour is the made-up thing?"), { folder: "made-up-broken", file: "rules/made-up-broken/rule.json", problem: "It is not JSON that can be read." }];

const YESES: Yes[] = [
  { kind: "accept", rule: "made-up-size", by: OWNER, at: "2026-12-10T09:00:00-06:00", via: "hosted", words: FP },
  { kind: "sign", rule: "made-up-size", by: ACCOUNT, at: "2026-12-11T10:00:00-06:00", line: { model: "made-up/model-1", call: 0.7, file: 0.95, words: FP } },
  { kind: "off", rule: "made-up-size", by: OWNER, at: "2026-12-12T11:00:00-06:00" },
  { kind: "accept", rule: "made-up-colour", by: OWNER, at: "2026-12-12T11:00:00-06:00", words: FP },
  { kind: "on", rule: "made-up-size", by: OWNER, at: "2026-12-13T12:00:00-06:00" },
  { kind: "undo", rule: "made-up-size", by: OWNER, at: "2026-12-14T13:00:00-06:00", words: FP },
  { kind: "delete", rule: "made-up-colour", by: OWNER, at: "2026-12-15T14:00:00-06:00", words: FP },
];
const ask = (words: string, more: object = {}) => ({ words, who, per: 5, ...more });

test("the trail is the owner's yeses, oldest first, each with its time and who, and each in words", () => {
  const trail = trailOf(YESES, true);
  assert.equal(trail.length, YESES.length);
  for (const line of trail) HistoryShape.parse(line);
  assert.deepEqual(
    trail.map((h) => h.did),
    [
      "Accepted made-up-size.",
      "Signed made-up-size's lines for made-up/model-1. Below 0.7, it asks you. From 0.7 up, it suggests an answer. From 0.95 up, it files by itself, and you can undo it.",
      "Turned made-up-size off.",
      "Accepted made-up-colour.",
      "Turned made-up-size on.",
      "Undid made-up-size: it is a draft again.",
      "Deleted made-up-colour. Its yes and this delete stay on record.",
    ],
  );
  assert.deepEqual(trail[0]?.who, { kind: "person", id: OWNER, name: OWNER });
  // A Lines account reads by its name, and is still told apart by its whole id.
  assert.deepEqual(trail[1]?.who, { kind: "person", id: ACCOUNT, name: "Made Up Signer" });
  assert.equal(trail[2]?.at, "2026-12-12T11:00:00-06:00");
  // A yes's id is its place in the file, which only grows at the end.
  assert.deepEqual(trail.map((h) => h.id), ["yes:0", "yes:1", "yes:2", "yes:3", "yes:4", "yes:5", "yes:6"]);
});

test("on a tie in time, the later in the file is the later, and a yes out of time order still reads in time", () => {
  const late = { kind: "on" as const, rule: "made-up-size", by: OWNER, at: "2026-12-09T08:00:00-06:00" };
  const trail = trailOf([...YESES, late], true);
  assert.equal(trail[0]?.id, "yes:7");
  const tie = trail.filter((h) => h.at === "2026-12-12T11:00:00-06:00").map((h) => h.id);
  assert.deepEqual(tie, ["yes:2", "yes:3"]);
});

test("Undo stays where Rules has it: no line carries an act, so the base's trail shows no Undo, and each says where", () => {
  for (const h of trailOf(YESES, true)) {
    assert.equal(h.act, undefined);
    if (h.takeBack.way !== "none") assert.match(h.takeBack.how, /in Rules|In Rules/);
  }
  assert.deepEqual(trailOf(YESES, true)[0]?.takeBack, { way: "undo", how: "In Rules, press Undo on made-up-size: it goes back to a draft." });
  assert.deepEqual(trailOf(YESES, true)[6]?.takeBack, { way: "none" });
});

test("history(about) gives one rule's own lines; an option is its rule's; the list of rules is every rule's; anything else, none", () => {
  const trail = trailOf(YESES, true);
  const size = historyAbout(trail, { app: "lines", type: "rule", id: "made-up-size" });
  assert.deepEqual(size.map((h) => h.id), ["yes:0", "yes:1", "yes:2", "yes:4", "yes:5"]);
  assert.ok(size.every((h) => !("rule" in h)), "the line's rule stays out of what the base reads");
  assert.deepEqual(historyAbout(trail, { app: "lines", type: "rule-option", id: "made-up-colour/red" }).map((h) => h.id), ["yes:3", "yes:6"]);
  assert.equal(historyAbout(trail, { app: "lines", type: "rules", id: "all" }).length, 7);
  assert.equal(historyAbout(trail).length, 7);
  assert.deepEqual(historyAbout(trail, { app: "lines", type: "need", id: "made-up-size" }), []);
  assert.deepEqual(historyAbout(trail, { app: "other", type: "rule", id: "made-up-size" }), []);
});

test("eve's drafts on this page are in the trail, by eve for the one on the page, and tied to their run", () => {
  const rule = { id: "made-up-size", question: "How big?", options: [] };
  const step = draftStep(1, rule, false, true, "2026-12-09T07:00:00-06:00", "Made Up Owner");
  assert.deepEqual(step.drafted, { rule: "made-up-size", changed: false, by: { kind: "agent", name: "eve", actingFor: "Made Up Owner" } });
  // A draft with no name yet has no rule to be in the history of.
  assert.equal(draftStep(2, { ...rule, id: "" }, false, true).drafted, undefined);
  const trail = trailOf(YESES, true, [{ run: step.id, at: step.at, ...step.drafted! }]);
  const first = trail[0]!;
  HistoryShape.parse(first);
  assert.equal(first.did, "eve drafted made-up-size. A draft runs nothing until it is converted.");
  assert.equal(first.run, "draft:1");
  assert.deepEqual(first.who, { kind: "agent", name: "eve", actingFor: "Made Up Owner" });
});

test("Find finds rules by name and by question, marking what matched, as the base's matcher does", () => {
  const byName = FoundShape.parse(findRules(ask("size"), RULES, YESES, baseMatcher));
  assert.deepEqual(byName.kinds, [{ kind: "rule", words: "Rules", count: 1 }]);
  assert.deepEqual(byName.hits[0]?.ref, { app: "lines", type: "rule", id: "made-up-size", label: "made-up-size" });
  assert.equal(byName.hits[0]?.line, "How big is the made-up thing?");
  assert.deepEqual(byName.hits[0]?.matched, [{ in: "label", at: [[8, 12]] }]);

  const byQuestion = FoundShape.parse(findRules(ask("colour thing"), RULES, YESES, baseMatcher));
  assert.equal(byQuestion.hits[0]?.ref.id, "made-up-colour");
  assert.ok(byQuestion.hits[0]?.matched.some((m) => m.in === "line"));
  // A rule that cannot be read is still found by its folder, and says why.
  const broken = FoundShape.parse(findRules(ask("broken"), RULES, YESES, baseMatcher));
  assert.equal(broken.hits[0]?.line, "It is not JSON that can be read.");
});

test("Find finds a rule by who signed its lines, and says so in its line, marked", () => {
  const found = FoundShape.parse(findRules(ask("signer"), RULES, YESES, baseMatcher));
  assert.equal(found.hits.length, 1);
  assert.equal(found.hits[0]?.ref.id, "made-up-size");
  assert.equal(found.hits[0]?.line, "Signed by Made Up Signer");
  assert.deepEqual(found.hits[0]?.matched, [{ in: "line", at: [[18, 24]] }]);
  assert.equal(found.hits[0]?.when, "2026-12-11T10:00:00-06:00");
  // The owner accepted the colour rule but signed nothing in it, so the owner's handle finds neither by signer.
  assert.deepEqual(findRules(ask("made-up-owner"), RULES, YESES, baseMatcher).hits.map((h) => h.ref.id), []);
});

test("Find sends `per` at a time with an honest count and a way to the rest, and answers only the kinds asked", () => {
  const many = Array.from({ length: 7 }, (_, i) => ruleOf(`made-up-${i}`, "A made-up question."));
  const first = FoundShape.parse(findRules(ask("question", { per: 3 }), many, [], baseMatcher));
  assert.deepEqual(first.kinds, [{ kind: "rule", words: "Rules", count: 7, cursor: "3" }]);
  assert.equal(first.hits.length, 3);
  const rest = FoundShape.parse(findRules(ask("question", { per: 5, after: { kind: "rule", cursor: "3" } }), many, [], baseMatcher));
  assert.deepEqual(rest.kinds, [{ kind: "rule", words: "Rules", count: 7, before: 3 }]);
  assert.equal(rest.hits.length, 4);
  assert.deepEqual(findRules(ask("question", { kinds: ["run"] }), many, [], baseMatcher), { kinds: [], hits: [] });
  assert.deepEqual(findRules(ask("nothing-like-it"), many, [], baseMatcher), { kinds: [], hits: [] });
});

test("signerName reads a Lines account by its name and a handle as it is", () => {
  assert.equal(signerName(ACCOUNT), "Made Up Signer");
  assert.equal(signerName(OWNER), OWNER);
});

test("Lines' seam answers search and history from the rules it reads and the page's runs; with no matcher, Find finds nothing", async () => {
  const runs = runBook({ mine: true });
  runs.note(draftStep(1, { id: "made-up-colour", question: "What colour?", options: [] }, true, true, "2026-12-16T09:00:00-06:00", "Made Up Owner"));
  const read = () => ({ rules: RULES, readAt: "2026-12-17T09:00:00-06:00", yeses: YESES, mine: true });
  const seam = linesSeam({ owner: OWNER, rules: read, runs, find: baseMatcher });
  const colour = await seam.history({ app: "lines", type: "rule", id: "made-up-colour" });
  assert.deepEqual(colour.map((h) => h.did), ["Accepted made-up-colour.", "Deleted made-up-colour. Its yes and this delete stay on record.", "eve changed made-up-colour. A draft runs nothing until it is converted."]);
  // The Work pane's trail for the draft's run is its own line.
  assert.deepEqual((await seam.history()).filter((h) => h.run === "draft:1").map((h) => h.id), ["draft:1:line"]);
  assert.equal((await seam.search(ask("signer"))).hits[0]?.ref.id, "made-up-size");
  const stopped = new AbortController();
  stopped.abort();
  await assert.rejects(seam.search(ask("size"), stopped.signal), { name: "AbortError" });
  assert.deepEqual(await linesSeam({ owner: OWNER, rules: read }).search(ask("size")), { kinds: [], hits: [] });
  assert.deepEqual(await linesSeam({ owner: OWNER }).history(), []);
});
