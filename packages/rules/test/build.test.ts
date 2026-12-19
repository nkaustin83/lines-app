// Whether the running build holds a rule as the repo has it now. Each yes is given, and the build is the list that yes wrote.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseRule, wordsFingerprint } from "@eve-lines/shapes";

import { buildHolds, GENERATED, giveYes, readRuleset, saveDraft, type Ask, type Files, type RunningBuild } from "../src/index.ts";
import { withChange } from "../src/files.ts";
import { accepted, files, given, labelsOf, lineOf, ruleOf } from "./made-up.ts";

const FLAG = { form: "flag", options: [{ id: "yes", sentence: "It is." }, { id: "no", sentence: "It is not." }] } as const;
const SIGN = "2026-12-10T13:00:00-08:00";
/** The build a deploy of these files would be: what their generated list exports, with each rule's file read as it was then. */
function deployed(at: Files): RunningBuild {
  const source = at[GENERATED] as string;
  const ids = [...source.matchAll(/from "\.\.\/\.\.\/\.\.\/\.\.\/rules\/([a-z0-9-]+)\/rule\.json"/g)].map((m) => m[1] as string);
  return {
    ruleFiles: ids.map((id) => JSON.parse(at[`rules/${id}/rule.json`] as string)),
    briefRules: JSON.parse(/briefRules: readonly string\[\] = (\[.*\]);/.exec(source)?.[1] as string),
    briefLines: new Function(`return ${/export const briefLines = (\{[\s\S]*\}) as const;/.exec(source)?.[1]}`)(),
  };
}
async function yes(at: Files, ask: Ask, how = given()): Promise<Files> {
  const r = await giveYes(at, ask, how);
  assert.ok(r.ok, r.ok ? "" : r.why);
  return withChange(at, r.files);
}
const stateOf = async (at: Files, id: string) => (await readRuleset(at)).rules.find((r) => r.id === id) ?? null;
const holds = async (build: RunningBuild, at: Files, id = "is-bug") => buildHolds(build, id, await stateOf(at, id));

test("after each yes the old build does not hold the rule, and the next one does; another rule's yes holds nothing up", async () => {
  const draft = ruleOf("is-bug", FLAG as never);
  const words = await wordsFingerprint(parseRule(draft));
  const side = (answer: "yes" | "no") => lineOf(draft, { answer }, { askedAs: "boolean" });
  let at: Files = await yes(files({ "is-bug": draft, size: accepted("size"), other: ruleOf("other") }), { kind: "accept", rule: "other", words: await wordsFingerprint(parseRule(ruleOf("other"))) });
  assert.equal(await holds(deployed(at), at), true, "a draft is held when the build leaves it out");

  const steps: [string, Ask, object?][] = [
    ["accept", { kind: "accept", rule: "is-bug", words }],
    ["sign both", { kind: "sign", rule: "is-bug", lines: [await side("yes"), await side("no")] }, given(SIGN, { typed: "is-bug" })],
    ["sign one", { kind: "sign", rule: "is-bug", lines: [await side("yes")] }, given("2026-12-10T14:00:00-08:00", { typed: "is-bug" })],
    ["off", { kind: "off", rule: "is-bug" }],
    ["on", { kind: "on", rule: "is-bug" }],
    ["undo", { kind: "undo", rule: "is-bug", words }],
    ["accept again", { kind: "accept", rule: "is-bug", words }, given("2026-12-10T15:00:00-08:00")],
  ];
  for (const [what, ask, how] of steps) {
    const old = deployed(at);
    at = await yes(at, ask, (how ?? given()) as never);
    assert.equal(await holds(old, at), false, `${what}: the build from before it`);
    assert.equal(await holds(deployed(at), at), true, `${what}: the build that carries it`);
    assert.equal(await holds(old, at, "size"), true, `${what}: size did not change`);
  }

  const old = deployed(at);
  const moved = await saveDraft(at, { rule: JSON.parse(at["rules/is-bug/rule.json"] as string), labels: labelsOf({ runs: "asked" }) });
  assert.ok(moved.ok);
  at = withChange(at, moved.files);
  assert.deepEqual([await holds(old, at), await holds(deployed(at), at)], [false, true], "moved out of the Brief");

  const before = deployed(at);
  at = await yes(at, { kind: "delete", rule: "is-bug", words }, given("2026-12-10T16:00:00-08:00"));
  assert.deepEqual([buildHolds(before, "is-bug", await stateOf(at, "is-bug")), buildHolds(deployed(at), "is-bug", null)], [false, true]);
});

test("a build holds a rule whatever order its file's fields are in, and never one it cannot read", async () => {
  const at = await yes(files({ size: ruleOf("size") }), { kind: "accept", rule: "size", words: await wordsFingerprint(parseRule(ruleOf("size"))) });
  const build = deployed(at);
  const [file] = build.ruleFiles as [Record<string, unknown>];
  assert.equal(await holds({ ...build, ruleFiles: [Object.fromEntries(Object.entries(file).reverse())] }, at, "size"), true);
  assert.equal(await holds({ ...build, ruleFiles: [{ ...file, question: 7 }] }, at, "size"), false);
  assert.equal(await holds({ ...build, ruleFiles: [null] }, at, "size"), false);
});
