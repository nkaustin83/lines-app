import assert from "node:assert/strict";
import { test } from "node:test";

import { parseLines, parseRule, parseYeses, wordsFingerprint } from "@eve-lines/shapes";

import { askedRuleIds, briefRuleIds, briefRulesSource, convert, GENERATED, giveYes, readRuleset, saveDraft, type Ask, type Files, type Given, type Result } from "../src/index.ts";
import { withChange } from "../src/files.ts";
import { accepted, AT, files, given, json, labelsOf, lineOf, OWNER, ruleOf } from "./made-up.ts";

const LATER = "2026-12-10T13:00:00-08:00";
const words = (rule: object) => wordsFingerprint(parseRule(rule));
/** Gives a yes that must hold, and returns the files after it. */
async function yes(at: Files, ask: Ask, how: Given = given()): Promise<Files> {
  const r = await giveYes(at, ask, how);
  assert.ok(r.ok, r.ok ? "" : r.why);
  return withChange(at, r.files);
}
const refused = (r: Result, why: RegExp, stale = false) => {
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.why, why);
  assert.equal(r.stale === true, stale, r.why);
};
const stateOf = async (at: Files, id: string) => (await readRuleset(at)).rules.find((r) => r.id === id);
const kinds = (at: Files) => parseYeses(JSON.parse(at["rules/yeses.json"] ?? "null")).yeses.map((y) => `${y.kind} ${y.rule}`);

test("a rule's whole life: a draft, accepted, signed, off, on, its file line reopened, undone, deleted; every yes stays on record", async () => {
  let at = files({ size: ruleOf("size") });
  const w = await words(ruleOf("size"));
  assert.equal((await stateOf(at, "size"))?.state, "draft");
  assert.deepEqual(await briefRuleIds(at), []);

  at = await yes(at, { kind: "accept", rule: "size", words: w });
  const rule = parseRule(JSON.parse(at["rules/size/rule.json"] as string));
  assert.deepEqual([rule.acceptedBy, rule.acceptedAt], [OWNER, AT]);
  assert.deepEqual(await briefRuleIds(at), ["size"]);
  assert.equal(at[GENERATED], await briefRulesSource(at), "the Brief's list is written with the yes");

  at = await yes(at, { kind: "sign", rule: "size", line: await lineOf(rule) }, given(LATER, { typed: " Size " }));
  const [line] = parseLines(JSON.parse(at["rules/size/lines.json"] as string)).lines;
  assert.deepEqual([line?.signedBy, line?.signedAt], [OWNER, "2026-12-10T21:00:00.000Z"]);
  assert.equal((await stateOf(at, "size"))?.state, "signed");
  assert.match(at[GENERATED] as string, /"signedBy":"made-up-owner"/);

  at = await yes(at, { kind: "off", rule: "size" });
  assert.equal((await stateOf(at, "size"))?.off, true);
  assert.equal((await stateOf(at, "size"))?.state, "signed", "off keeps it signed");
  assert.deepEqual(await briefRuleIds(at), []);
  at = await yes(at, { kind: "on", rule: "size" });
  assert.deepEqual(await briefRuleIds(at), ["size"]);

  at = await yes(at, { kind: "reopen", rule: "size" }, given(LATER));
  assert.match(at[GENERATED] as string, /briefReopened[^\n]*"size": "2026-12-10T13:00:00-08:00"/);

  at = await yes(at, { kind: "undo", rule: "size", words: w });
  assert.equal((await stateOf(at, "size"))?.state, "draft");
  assert.deepEqual(await briefRuleIds(at), []);

  at = await yes(at, { kind: "delete", rule: "size", words: w });
  assert.deepEqual(Object.keys(at).filter((p) => p.startsWith("rules/size/")), []);
  assert.deepEqual(kinds(at), ["accept size", "sign size", "off size", "on size", "reopen size", "undo size", "delete size"]);
});

test("only the owner's yes counts, whoever else gives it, and in a copy no one owns, none does", async () => {
  const at = files({ size: ruleOf("size") });
  const ask: Ask = { kind: "accept", rule: "size", words: await words(ruleOf("size")) };
  refused(await giveYes(at, ask, { by: "someone-else", at: AT }), /Only made-up-owner gives a yes here/);
  refused(await giveYes({ ...at, "config/owner.json": json({ github: null }) }, ask, given()), /No one owns this copy yet/);
  const { "config/owner.json": _o, ...none } = at;
  refused(await giveYes(none, ask, given()), /No one owns this copy yet/);
  refused(await convert(at, { rule: ruleOf("new"), labels: labelsOf() }, { by: "someone-else", at: AT }), /Only made-up-owner/);
  // GitHub reads big and small letters as one, and the record keeps the owner's own spelling.
  const r = await giveYes(at, ask, { by: "Made-Up-OWNER", at: AT });
  assert.ok(r.ok);
  assert.equal(parseRule(JSON.parse(r.files["rules/size/rule.json"] as string)).acceptedBy, OWNER);
});

test("where a yes was given is kept, when that was the hosted workbench, and nothing more is said of any other", async () => {
  const at = files({ size: accepted("size") });
  const last = async (more: object) => parseYeses(JSON.parse((await yes(at, { kind: "off", rule: "size" }, given(AT, more)))["rules/yeses.json"] as string)).yeses.at(-1);
  assert.equal((await last({ via: "hosted", proved: true }))?.via, "hosted");
  assert.ok(!("proved" in ((await last({ via: "hosted", proved: true })) ?? {})), "the server's word is not kept: the record's shape is frozen");
  assert.ok(!("via" in ((await last({})) ?? {})));
});

test("a rule someone else accepted is a draft, and a line someone else signed never opens", async () => {
  const rule = ruleOf("size", { acceptedBy: "someone-else", acceptedAt: AT });
  const theirs = { ...(await lineOf(rule)), signedBy: "someone-else", signedAt: "2026-12-10T20:00:00.000Z" };
  const at = files({ size: rule }, { "rules/size/lines.json": json({ version: 1, lines: [theirs] }) });
  const state = await stateOf(at, "size");
  assert.equal(state?.state, "draft");
  assert.equal(state?.acceptedBySomeoneElse, "someone-else");
  assert.deepEqual(await briefRuleIds(at), []);
  // Accepted by the owner too, it runs, and the line still does not open.
  const mine = await yes(at, { kind: "accept", rule: "size", words: await words(rule) });
  assert.equal((await stateOf(mine, "size"))?.state, "accepted");
  assert.doesNotMatch(mine[GENERATED] as string, /someone-else/);
  // Nor does someone else's off pause the owner's rule.
  const off = { ...mine, "rules/yeses.json": json({ kind: "lines-yeses", version: 1, yeses: [{ kind: "off", rule: "size", by: "someone-else", at: AT }] }) };
  assert.equal((await stateOf(off, "size"))?.off, false);
  // Before anyone owns the copy, the rule is listed to look at, and no line opens.
  const fresh = { ...at, "config/owner.json": json({ github: null }) };
  assert.deepEqual(await briefRuleIds(fresh), ["size"]);
  assert.match(await briefRulesSource(fresh), /rulesOwner: string \| null = null/);
  assert.match(await briefRulesSource(fresh), /lines: \[\] \} as const/);
});

test("a yes to words that changed since they were read is refused as stale, for accept, undo, and delete", async () => {
  const before = await words(ruleOf("size"));
  const changed = files({ size: accepted("size", { question: "Made up: now what is size?" }) });
  refused(await giveYes(files({ size: ruleOf("size", { question: "Made up: now what is size?" }) }), { kind: "accept", rule: "size", words: before }, given()), /changed since you read them/, true);
  refused(await giveYes(changed, { kind: "undo", rule: "size", words: before }, given()), /changed since you read them/, true);
  refused(await giveYes(changed, { kind: "delete", rule: "size", words: before }, given()), /changed since you read them/, true);
});

test("signing refuses: no name typed, another rule, changed words, another model, too few cases, a line that may not file, and a time out of order", async () => {
  const rule = accepted("size");
  const at = files({ size: rule, draft: ruleOf("draft") });
  const sign = async (more: object = {}, evidence: object = {}, how: Given = given(AT, { typed: "size" }), on: Files = at) => giveYes(on, { kind: "sign", rule: "size", line: await lineOf(rule, more, evidence) }, how);
  assert.ok((await sign()).ok);
  refused(await sign({}, {}, given()), /type the rule's name, size/);
  refused(await sign({}, {}, given(AT, { typed: "yes" })), /type the rule's name, size/);
  refused(await sign({ rule: "other" }), /other's, not size's/);
  refused(await sign({}, { questionFingerprint: `sha256:${"0".repeat(64)}` }), /changed after these lines were measured/, true);
  refused(await sign({ model: "made-up/model-2" }), /measured on made-up\/model-1/);
  refused(await sign({}, { aboveCall: { cases: 29, right: 29 } }), /29 cases sit above the call line, and it needs 30/);
  refused(await sign({}, { aboveFile: { cases: 99, right: 99 } }), /99 cases sit above the file line, and it needs 100/);
  refused(await sign({ zeroDataRetention: false }), /keeps what it is sent/);
  refused(await sign({ zeroDataRetention: false, exemptionSignedBy: "someone-else" }), /keeps what it is sent/);
  assert.ok((await sign({ zeroDataRetention: false, exemptionSignedBy: OWNER })).ok);
  refused(await sign({}, { measuredAt: "2026-12-10T21:00:00.000Z" }), /measured after this yes/);
  // The same second is not after: a yes is timed to the second, and a race to the thousandth.
  assert.ok((await sign({}, { measuredAt: "2026-12-10T20:00:00.984Z" })).ok);
  refused(await sign({}, { measuredAt: "2026-12-10T20:00:01.000Z" }), /measured after this yes/);
  refused(await sign({}, { measuredAt: "2026-12-10T10:00:00.000Z" }, given("2026-12-10T09:00:00-08:00", { typed: "size" })), /before size was accepted/);
  refused(await sign({ call: 0.99 }), /file line must sit at or above/);
  for (const [more, why] of [[{ undo: false }, /cannot be undone/], [{ outsideEffect: true }, /reaches outside/]] as const) {
    refused(await sign({}, {}, given(AT, { typed: "size" }), files({ size: accepted("size", more) })), why);
  }
  refused(await giveYes(at, { kind: "sign", rule: "draft", line: await lineOf(ruleOf("draft")) }, given(AT, { typed: "draft" })), /is a draft/);
  // Signed once, the same line is not signed again; a new line takes its place.
  const signed = await yes(at, { kind: "sign", rule: "size", line: await lineOf(rule) }, given(AT, { typed: "size" }));
  refused(await sign({}, {}, given(LATER, { typed: "size" }), signed), /signed already/);
  const r = await sign({ call: 0.85 }, {}, given(LATER, { typed: "size" }), signed);
  assert.ok(r.ok);
  assert.deepEqual(parseLines(JSON.parse(r.files["rules/size/lines.json"] as string)).lines.map((l) => l.call), [0.85]);
});

test("a yes that would change nothing is refused, in words: accepted already, off already, on already, no file line, a draft already", async () => {
  const at = files({ size: accepted("size"), draft: ruleOf("draft"), made: ruleOf("made", { madeUp: true }) });
  const w = await words(ruleOf("size"));
  refused(await giveYes(at, { kind: "accept", rule: "size", words: w }, given()), /accepted already/);
  refused(await giveYes(at, { kind: "on", rule: "size" }, given()), /on already/);
  refused(await giveYes(await yes(at, { kind: "off", rule: "size" }), { kind: "off", rule: "size" }, given()), /off already/);
  refused(await giveYes(at, { kind: "off", rule: "draft" }, given()), /nothing to turn off/);
  refused(await giveYes(at, { kind: "reopen", rule: "size" }, given()), /no signed file line/);
  refused(await giveYes(at, { kind: "undo", rule: "draft", words: await words(ruleOf("draft")) }, given()), /draft already/);
  refused(await giveYes(at, { kind: "accept", rule: "made", words: await words(ruleOf("made")) }, given()), /made-up/);
  refused(await giveYes(at, { kind: "off", rule: "nope" }, given()), /no rule nope/);
  refused(await giveYes(at, { kind: "off", rule: "../config" }, given()), /not a rule's name/);
  refused(await giveYes(at, { kind: "off", rule: "size" }, given("soon")), /no time/);
});

test("a signed line closes when the rule's words change, and opens again when they are put back and accepted", async () => {
  const rule = accepted("size");
  const signed = await yes(files({ size: rule }), { kind: "sign", rule: "size", line: await lineOf(rule) }, given(AT, { typed: "size" }));
  const reworded = { ...signed, "rules/size/rule.json": json(accepted("size", { question: "Made up: how big?" })) };
  assert.equal((await stateOf(reworded, "size"))?.state, "draft");
  assert.match(await briefRulesSource(reworded), /lines: \[\] \} as const/);
  assert.equal((await stateOf(signed, "size"))?.state, "signed");
});

test("what the record does not say, a file's own mark never makes so", async () => {
  const rule = accepted("size");
  const signed = await yes(files({ size: rule }), { kind: "sign", rule: "size", line: await lineOf(rule) }, given(AT, { typed: "size" }));
  assert.equal((await stateOf(signed, "size"))?.state, "signed");
  // Marked accepted and signed by hand, with no yes on record.
  const { "rules/yeses.json": _y, ...bare } = signed;
  assert.equal((await stateOf(bare, "size"))?.state, "draft");
  assert.deepEqual(await briefRuleIds(bare), []);
  // Accepted, then its words changed by hand: a draft, and it can be accepted again.
  const reworded = { ...signed, "rules/size/rule.json": json(accepted("size", { question: "Made up: how big?" })) };
  const now = await stateOf(reworded, "size");
  assert.deepEqual([now?.state, now?.changedSinceAccepted], ["draft", true]);
  const again = await yes(reworded, { kind: "accept", rule: "size", words: now?.words ?? "" }, given(LATER));
  assert.equal((await stateOf(again, "size"))?.state, "accepted");
  // A line changed by hand after it was signed never opens.
  for (const [from, to] of [['"call": 0.8', '"call": 0.01'], ['"file": 0.95', '"file": null'], ["made-up/model-1", "made-up/model-9"], ['"signedBy": "made-up-owner"', '"signedBy": "someone-else"'], [/sha256:[a-f0-9]{64}/.exec(signed["rules/size/lines.json"] as string)?.[0] ?? "", `sha256:${"0".repeat(64)}`]] as const) {
    const bent = { ...signed, "rules/size/lines.json": (signed["rules/size/lines.json"] as string).replaceAll(from, to).replace('"aboveFile": {\n          "cases": 120,\n          "right": 118\n        }', from.includes("file") ? '"aboveFile": null' : '"aboveFile": {\n          "cases": 120,\n          "right": 118\n        }') };
    assert.notEqual(bent["rules/size/lines.json"], signed["rules/size/lines.json"], from);
    assert.equal((await stateOf(bent, "size"))?.state, "accepted", from);
    assert.match(await briefRulesSource(bent), /lines: \[\] \} as const/);
  }
});

test("a yes from before the last of its kind is refused, so a fast clock never makes an Off that does nothing", async () => {
  const at = await yes(await yes(files({ size: accepted("size") }), { kind: "off", rule: "size" }), { kind: "on", rule: "size" }, given(LATER));
  refused(await giveYes(at, { kind: "off", rule: "size" }, given("2026-12-10T12:30:00-08:00")), /from before your last one/);
  assert.ok((await giveYes(at, { kind: "off", rule: "size" }, given(LATER))).ok, "at the same time, the later in the list stands");
  assert.ok((await giveYes(at, { kind: "undo", rule: "size", words: (await stateOf(at, "size"))?.words ?? "" }, given("2026-12-10T12:30:00-08:00"))).ok, "another kind of yes is not held to it");
});

test("the Brief's list is never written from a record that cannot be read: what is off would run again", async () => {
  const off = await yes(files({ size: accepted("size") }), { kind: "off", rule: "size" });
  for (const path of ["rules/yeses.json", "config/owner.json", "rules/brief.json", "rules/lists.json"]) {
    const broken = { ...off, [path]: "<<<<<<< HEAD\n{}" };
    await assert.rejects(briefRulesSource(broken), (e: Error) => e.name === "NotItsShape" && e.message.startsWith(path), path);
    const saved = await saveDraft(broken, { rule: ruleOf("new"), labels: labelsOf() });
    refused(saved, /cannot be read/);
  }
  // A byte-order mark, as Windows may write one, is read past.
  assert.equal((await readRuleset({ ...off, "config/owner.json": `\uFEFF${off["config/owner.json"]}` })).owner, OWNER);
});

test("off lasts through an undo and a new accept, and only on brings the rule back", async () => {
  let at = files({ size: accepted("size") });
  const w = await words(ruleOf("size"));
  for (const ask of [{ kind: "off", rule: "size" }, { kind: "undo", rule: "size", words: w }, { kind: "accept", rule: "size", words: w }] as const) at = await yes(at, ask);
  assert.deepEqual(await briefRuleIds(at), []);
  at = await yes(at, { kind: "on", rule: "size" });
  assert.deepEqual(await briefRuleIds(at), ["size"]);
});

test("a rule with no labels, or labels off the lists, is not accepted; a file that cannot be read is said, and never written over", async () => {
  const { "rules/size/labels.json": _l, ...none } = files({ size: ruleOf("size") });
  const ask: Ask = { kind: "accept", rule: "size", words: await words(ruleOf("size")) };
  refused(await giveYes(none, ask, given()), /no labels\.json/);
  refused(await giveYes(files({ size: ruleOf("size") }, { "rules/size/labels.json": json(labelsOf({ project: "elsewhere" })) }), ask, given()), /elsewhere, is not on the lists/);
  refused(await giveYes(files({ size: ruleOf("size") }, { "rules/yeses.json": "{}" }), ask, given()), /rules\/yeses\.json cannot be read/);
  const bad = files({ size: ruleOf("size") }, { "rules/broken/rule.json": "not json" });
  assert.deepEqual((await readRuleset(bad)).problems.map((p) => p.file), ["rules/broken/rule.json"]);
  assert.ok((await giveYes(bad, ask, given())).ok, "one broken rule never stops another");
});

test("a draft is saved with its labels, and a new project goes on the lists; saving over an accepted rule makes it a draft unless only its labels changed", async () => {
  const r = await saveDraft(files(), { rule: { ...ruleOf("size"), acceptedBy: OWNER, acceptedAt: AT }, labels: labelsOf({ project: "garden" }) });
  assert.ok(r.ok);
  assert.equal(parseRule(JSON.parse(r.files["rules/size/rule.json"] as string)).acceptedBy, null, "a draft never says it is accepted");
  assert.deepEqual(JSON.parse(r.files["rules/lists.json"] as string).projects, ["shop", "garden"]);

  const at = files({ size: accepted("size") });
  const moved = await saveDraft(at, { rule: ruleOf("size"), labels: labelsOf({ type: "flag" }) });
  assert.ok(moved.ok);
  assert.equal(parseRule(JSON.parse(moved.files["rules/size/rule.json"] as string)).acceptedBy, OWNER, "the same words");
  const reworded = await saveDraft(at, { rule: ruleOf("size", { question: "Made up: how big?" }), labels: labelsOf() });
  assert.ok(reworded.ok);
  assert.equal(parseRule(JSON.parse(reworded.files["rules/size/rule.json"] as string)).acceptedBy, null);
  const filing = await saveDraft(at, { rule: ruleOf("size", { undo: false }), labels: labelsOf() });
  assert.ok(filing.ok);
  assert.equal(parseRule(JSON.parse(filing.files["rules/size/rule.json"] as string)).acceptedBy, null, "what it may do changed");
  refused(await saveDraft(at, { rule: ruleOf("Not A Slug"), labels: labelsOf() }), /does not fit its shape/);
  refused(await saveDraft(at, { rule: ruleOf("size", { madeUp: true }), labels: labelsOf() }), /made up/);
});

test("one press saves a rule and accepts it, in one change, in a copy with nothing in it yet", async () => {
  const at = { "config/owner.json": json({ github: OWNER }) };
  const r = await convert(at, { rule: ruleOf("size"), labels: labelsOf() }, given());
  assert.ok(r.ok);
  assert.deepEqual(Object.keys(r.files).sort(), ["rules/lists.json", "rules/size/labels.json", "rules/size/rule.json", "rules/yeses.json"]);
  assert.equal((await stateOf(withChange(at, r.files), "size"))?.state, "accepted");
  assert.equal(r.message, `rules/size: accepted, by ${OWNER} at ${AT}`);
});

test("the one list: the Brief's rules first, by the order file, then what a rule does, then its id, then the rest, marked; and the code it writes runs", async () => {
  const at = files(
    { "a-1": accepted("a-1"), a1: accepted("a1"), zed: accepted("zed"), other: accepted("other"), elsewhere: accepted("elsewhere"), draft: ruleOf("draft") },
    {
      "rules/a1/labels.json": json(labelsOf({ type: "flag" })),
      "rules/other/labels.json": json(labelsOf({ workflow: "other" })),
      "rules/elsewhere/labels.json": json(labelsOf({ project: "garden" })),
      "rules/order.json": json({ kind: "lines-order", version: 1, about: "Made up.", orders: [{ project: "shop", workflow: "new-issues", rules: ["zed"] }] }),
    },
  );
  assert.deepEqual(await briefRuleIds(at), ["zed", "a-1", "a1"]);
  const source = await briefRulesSource(at);
  assert.match(source, /export const ruleFiles: readonly unknown\[\] = \[rule_zed, rule_a_1, rule_a1, rule_elsewhere, rule_other\]/, "a-1 and a1 do not collide, and the Brief's come first");
  assert.match(source, /export const briefRules: readonly string\[\] = \["zed","a-1","a1"\]/);
  assert.match(source, /"a1": "mark"/, "an old labels file's flag is mark");
  assert.deepEqual(await askedRuleIds(at), ["elsewhere", "other"]);
  assert.equal(new Set(source.match(/import (\w+)/g)).size, 5);
  // A yes given where there is no Brief writes no list of one.
  const { [GENERATED]: _g, ...noBrief } = at;
  const r = await giveYes(noBrief, { kind: "off", rule: "zed" }, given());
  assert.ok(r.ok);
  assert.deepEqual(Object.keys(r.files), ["rules/yeses.json"]);
  // A yes that leaves the list as it was leaves the file out, whatever its line ends.
  const fresh = { ...at, [GENERATED]: source.replaceAll("\n", "\r\n") };
  const same = await giveYes(fresh, { kind: "delete", rule: "draft", words: await words(ruleOf("draft")) }, given());
  assert.ok(same.ok);
  assert.deepEqual(Object.keys(same.files).sort(), ["rules/draft/labels.json", "rules/draft/rule.json", "rules/yeses.json"]);
});

test("from the web, every yes needs the server's word that it proved the owner by a number or an account's id, and not by a handle's letters", async () => {
  // A person who took a handle the owner gave up has the owner's letters. Only the server knows the number behind them.
  const unproved = [{ via: "hosted" }, { via: "hosted", proved: false }, { via: "hosted", proved: "true" }, { via: "hosted", proved: 1 }];
  const step = async (at: Files, ask: Ask, more: object = {}, when = LATER) => {
    for (const how of unproved) refused(await giveYes(at, ask, given(when, { ...more, ...how }) as Given), /counts only where Lines matched the owner by their GitHub number or their Lines account/);
    return yes(at, ask, given(when, { ...more, via: "hosted", proved: true }));
  };
  let at = files({ size: ruleOf("size") });
  const w = await words(ruleOf("size"));
  at = await step(at, { kind: "accept", rule: "size", words: w }, {}, AT);
  at = await step(at, { kind: "sign", rule: "size", line: await lineOf(parseRule(JSON.parse(at["rules/size/rule.json"] as string))) }, { typed: "size" });
  for (const kind of ["off", "on", "reopen"] as const) at = await step(at, { kind, rule: "size" });
  for (const kind of ["undo", "delete"] as const) at = await step(at, { kind, rule: "size", words: w });
  assert.deepEqual(kinds(at), ["accept size", "sign size", "off size", "on size", "reopen size", "undo size", "delete size"]);
  assert.ok(parseYeses(JSON.parse(at["rules/yeses.json"] as string)).yeses.every((y) => y.via === "hosted"));

  const draft = { rule: ruleOf("new"), labels: labelsOf() };
  for (const how of unproved) refused(await convert(files({}), draft, given(AT, how) as Given), /counts only where Lines matched/);
  assert.ok((await convert(files({}), draft, given(AT, { via: "hosted", proved: true }))).ok);
  // On a person's own machine, and from a saved answer, there is no server to say it: the lines command is as it was.
  assert.ok((await convert(files({}), draft, given(AT))).ok);
  // The check comes first: a stranger is told nothing of who owns the copy.
  const r = await giveYes(files({ size: ruleOf("size") }), { kind: "accept", rule: "size", words: w }, { by: "someone-else", at: AT, via: "hosted" });
  refused(r, /counts only where Lines matched/);
  assert.doesNotMatch(r.ok ? "" : r.why, /made-up-owner/);
});
