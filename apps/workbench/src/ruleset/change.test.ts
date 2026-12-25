// Undo, Turn off, and Turn on: each asks first, and only Nate's press does one.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseRule } from "@eve-lines/shapes";
import priority from "../../../../rules/priority/rule.json" with { type: "json" };
import { ASKS, changer } from "./change.ts";
import { type Change, changesOf, noLabels, type RulesetItem } from "./ruleset.ts";

const item = (more: Partial<RulesetItem> = {}): RulesetItem => ({ key: "rule:priority", rule: parseRule(priority), labels: noLabels(), state: "accepted", uncommitted: false, off: false, converted: false, noDelete: false, waiting: false, madeUp: false, needs: null, ...more });
const nate = { kind: "person", id: "nate", name: "Nate" } as const;
const setUp = (first: RulesetItem = item()) => {
  const wrote: Change[] = [];
  const at = { now: 1000, item: first as RulesetItem | undefined };
  const change = changer({ owner: "nate", find: () => at.item, write: async (_, what) => (wrote.push(what), "Done."), clock: () => at.now });
  return { change: (what: Change, yes: boolean, who: object = nate) => change("rule:priority", what, yes, who as never), wrote, at };
};

test("what each rule may have done to it", () => {
  assert.deepEqual(changesOf(item({ state: "draft" })), ["delete"]);
  assert.deepEqual(changesOf(item({ state: "gone", converted: true })), ["delete"]);
  assert.deepEqual(changesOf(item()), ["off"]);
  assert.deepEqual(changesOf(item({ state: "signed", off: true })), ["on"]);
  // A file line he signed may be reopened, on or off. With none signed, there is nothing to reopen.
  assert.deepEqual([changesOf(item({ state: "signed", fileLine: true })), changesOf(item({ state: "signed", off: true, fileLine: true })), changesOf(item({ fileLine: true }))], [["off", "reopen"], ["on", "reopen"], ["off"]]);
  // Taken in by the engine: Undo first, and then it is a draft, which may be deleted.
  assert.deepEqual(changesOf(item({ converted: true })), ["off", "undo"]);
  assert.deepEqual(changesOf(item({ converted: true, uncommitted: true })), ["off", "undo", "delete"]);
  // Converted over a rule that was there: deleting it would take that one's folder too.
  assert.deepEqual(changesOf(item({ converted: true, uncommitted: true, noDelete: true })), ["off", "undo"]);
});

for (const [what, first] of [["off", item()], ["on", item({ off: true })], ["undo", item({ converted: true })], ["delete", item({ state: "draft" })], ["reopen", item({ state: "signed", fileLine: true })]] as const) {
  test(`${what}: it asks first, and the yes does it`, async () => {
    const { change, wrote, at } = setUp(first);
    const ask = await change(what, false);
    assert.ok(ask.outcome === "asks" && ask.says.includes("priority"), JSON.stringify(ask));
    assert.deepEqual(wrote, []);
    at.now += 600;
    assert.deepEqual(await change(what, true), { outcome: "done", says: "Done." });
    assert.deepEqual(wrote, [what]);
  });

  test(`${what}: only Nate's press`, async () => {
    const { change, wrote, at } = setUp(first);
    for (const who of [{ kind: "person", id: "ana", name: "Ana" }, { kind: "agent", name: "eve", actingFor: "nate" }]) {
      assert.equal((await change(what, false, who)).outcome, "refused");
      at.now += 600;
      assert.equal((await change(what, true, who)).outcome, "refused");
    }
    assert.deepEqual(wrote, []);
  });
}

test("Turn off says its signed lines stay signed only of a rule that has one, in use or not", () => {
  const kept = "Turn off priority? It stays accepted, and its signed lines stay signed. Nothing runs it until you turn it on.";
  assert.equal(ASKS.off(item()), "Turn off priority? It stays accepted. Nothing runs it until you turn it on.");
  assert.equal(ASKS.off(item({ closedLines: [] })), "Turn off priority? It stays accepted. Nothing runs it until you turn it on.");
  assert.equal(ASKS.off(item({ state: "signed" })), kept);
  assert.equal(ASKS.off(item({ closedLines: [{ why: "too-few-cases" }] })), kept);
});

test("a yes within half a second of the ask asks again", async () => {
  const { change, wrote, at } = setUp();
  await change("off", false);
  at.now += 17;
  assert.equal((await change("off", true)).outcome, "asks");
  assert.deepEqual(wrote, []);
});

test("on a clock that runs slow, a yes that waited long enough by a watch asks again, says why, and is taken the next time", async () => {
  const { change, wrote, at } = setUp();
  await change("off", false);
  // 600 ms by a watch, and 400 by this clock.
  at.now += 400;
  const got = await change("off", true);
  assert.ok(got.outcome === "asks" && got.says.startsWith("That press came within half a second of the ask, so it asks again. Turn off priority?"), JSON.stringify(got));
  assert.deepEqual(wrote, []);
  at.now += 500;
  assert.equal((await change("off", true)).outcome, "done");
});

test("a press after a Cancel asks afresh: only the yes is a yes", async () => {
  const { change, wrote, at } = setUp();
  for (let i = 0; i < 3; i++) {
    assert.equal((await change("off", false)).outcome, "asks");
    at.now += 600;
  }
  assert.deepEqual(wrote, []);
});

test("a yes to one thing is not a yes to another, nor to a rule that changed since", async () => {
  const { change, wrote, at } = setUp(item({ converted: true }));
  await change("off", false);
  at.now += 600;
  const again = await change("undo", true);
  assert.ok(again.outcome === "asks" && again.says.startsWith("Something else was pressed since this was asked, so it asks again. It is still a rule. Send priority back to a draft?"), JSON.stringify(again));
  at.now += 600;
  at.item = item({ converted: true, rule: { ...parseRule(priority), question: "Pick again." } });
  const other = await change("undo", true);
  assert.ok(other.outcome === "asks" && other.says.startsWith("The rule changed while you read this, so it asks again. It is still a rule. Send priority back to a draft?"), JSON.stringify(other));
  assert.deepEqual(wrote, []);
});

test("a draft of one's own is a person's to delete and no one else's, and nothing but its Delete is", async () => {
  const wrote: Change[] = [];
  const looked: string[] = [];
  let now = 1000;
  const change = changer({ owner: "nate", own: (k) => k === "draft-1", find: (k) => (looked.push(k), item({ key: k, state: "draft" })), write: async (_, what) => (wrote.push(what), "Done."), clock: () => now });
  const bo = { kind: "person", id: "bo", name: "Bo" } as const;
  assert.equal((await change("draft-1", "delete", false, bo)).outcome, "asks");
  now += 600;
  assert.deepEqual(await change("draft-1", "delete", true, bo), { outcome: "done", says: "Done." });
  looked.length = 0;
  for (const [key, what, who] of [["draft-1", "delete", { kind: "agent", name: "eve", actingFor: "bo" }], ["draft-1", "off", bo], ["rule:half", "delete", bo], ["sent:1", "delete", bo]] as const) assert.equal((await change(key, what, false, who as never)).outcome, "refused", `${key} ${what}`);
  assert.deepEqual([wrote, looked], [["delete"], []], "refused before the rule is looked for");
});

test("what a rule cannot do is refused in words", async () => {
  const { change, at } = setUp();
  assert.deepEqual(await change("on", false), { outcome: "refused", why: "Only a rule that is off can be turned on. Nothing changed." });
  assert.deepEqual(await change("undo", false), { outcome: "refused", why: "Only a rule you converted can go back to a draft. Nothing changed." });
  at.item = item({ state: "draft" });
  assert.deepEqual(await change("off", false), { outcome: "refused", why: "Only an accepted rule that is on can be turned off. Nothing changed." });
  at.item = item({ state: "signed", converted: true });
  assert.deepEqual(await change("delete", false), { outcome: "refused", why: "An accepted rule goes back to a draft first, by Undo. Then it can be deleted. Nothing changed." });
  at.item = undefined;
  assert.equal((await change("off", false)).outcome, "refused");
});
