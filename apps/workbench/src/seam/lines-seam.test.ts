import assert from "node:assert/strict";
import { test } from "node:test";

import { readRules } from "../rules/read-rules.ts";
import { RULES_LIST } from "../rules/rule-views.ts";
import { linesSeam } from "./lines-seam.ts";

const OWNER = "made-up-owner";
const AT = "2026-12-09T01:00:00-06:00";
const rule = { kind: "lines-rule", version: 1, id: "made-up-size", question: "Made up.", acceptedBy: "someone", acceptedAt: AT };
const asks = (who: object) => ({ request: { action: "anything", targets: [{ app: "lines", type: "rule", id: "made-up-size" }], inputs: {} }, caller: { who, how: "click", where: "web" } }) as never;

test("the seam does nothing, and anyone but the owner is told only the owner could", async () => {
  const seam = linesSeam({ owner: OWNER, now: () => AT });
  for (const who of [{ kind: "person", id: "someone-else", name: "Someone" }, { kind: "agent", name: "eve", actingFor: OWNER }]) {
    const o = await seam.act(asks(who));
    assert.equal(o.outcome, "refused", JSON.stringify(who));
    if (o.outcome === "refused") assert.match(String(o.why), /^Only .*Nothing changed\.$/);
  }
  assert.deepEqual(await seam.act(asks({ kind: "person", id: OWNER, name: "Owner" })), { outcome: "refused", why: "Lines does nothing here yet. Nothing changed." });
});

test("a decide asks mayAccept before it says there is nothing to decide", async () => {
  const seam = linesSeam({ owner: OWNER, now: () => AT });
  await assert.rejects(seam.decide("p1", true, { kind: "person", id: "someone-else", name: "Someone" }), /Only Lines' owner/);
  await assert.rejects(seam.decide("p1", true, { kind: "person", id: OWNER, name: "Owner" }), /no proposal p1/);
});

test("every read answers truthfully that there is nothing yet", async () => {
  const seam = linesSeam({ owner: OWNER, now: () => AT });
  assert.deepEqual(await seam.feed(), { app: "lines", asOf: AT, cards: [] });
  assert.deepEqual(await seam.search({ words: "x", who: { kind: "person", id: OWNER, name: "Owner" }, per: 5 }), { kinds: [], hits: [] });
  assert.deepEqual(await seam.heard({ kind: "person", id: OWNER, name: "Owner" }), { talk: [], named: [], threads: [] });
  assert.deepEqual(await seam.glance(), []);
  assert.deepEqual(await seam.runs(), []);
  assert.equal((await seam.post({} as never)).posted, false);
  await assert.rejects(seam.resolve({ app: "lines", type: "rule", id: "nope" }), /Lines has no rule nope yet/);
});

test("Rules: the seam resolves the rule files it was given, read only, and still says no to what it lacks", async () => {
  const rules = readRules({ "rules/made-up-size/rule.json": JSON.stringify({ ...rule, options: [{ id: "small", sentence: "Small." }, { id: "large", sentence: "Large." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "A test", acceptedBy: null, acceptedAt: null, madeUp: true }) });
  const seam = linesSeam({ owner: OWNER, rules: () => ({ rules, readAt: AT }), now: () => AT });
  const list = await seam.resolve(RULES_LIST);
  assert.deepEqual(
    list.sections[0]?.rows.map((r) => [r.label, r.value]),
    [["made-up-size", "A draft, not accepted"]],
  );
  assert.equal((await seam.resolve({ app: "lines", type: "rule", id: "made-up-size" })).title, "Made up.");
  await assert.rejects(seam.resolve({ app: "lines", type: "rule", id: "nope" }), /Lines has no rule nope yet/);
});

test("a rule's float has its labels, says both marks, and reads the rules as they are now", async () => {
  const read = (question: string) => readRules({ "rules/made-up-size/rule.json": JSON.stringify({ ...rule, question, options: [{ id: "small", sentence: "Small." }, { id: "large", sentence: "Large." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "A test" }) });
  let rules = read("Before.");
  const seam = linesSeam({ owner: OWNER, rules: () => ({ rules, readAt: AT, how: "in your Lines folder", more: () => ({ uncommitted: true, off: true, labels: [{ label: "Project", value: "Eve" }] }) }) });
  const at = { app: "lines", type: "rule", id: "made-up-size" };
  const v = await seam.resolve(at);
  assert.deepEqual(v.badges.map((b) => b.label), ["Accepted", "Not committed yet", "Off"]);
  assert.ok(v.sections.some((x) => x.rows.some((r) => r.label === "Project" && r.value === "Eve")));
  assert.equal(v.evidence[0]?.source, "rules/made-up-size/rule.json, in your Lines folder");
  rules = read("After.");
  assert.equal((await seam.resolve(at)).title, "After.");
});
