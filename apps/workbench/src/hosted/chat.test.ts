// The hosted chat: what it sends this Lines' server, and what it does with the answer. The server and eve are made up.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Rule } from "@eve-lines/shapes";
import { EVE_DRAFTED_BY } from "../agent/eve-draft.ts";
import { emptyRule } from "../drafts/rule-draft.ts";
import type { RulesDoor } from "../ruleset/rules-door.ts";
import { noLabels, type RulesetItem } from "../ruleset/ruleset.ts";
import { CHAT, chatThink, turnsToSend } from "./chat.ts";

const none = new AbortController().signal;
const rule = (id: string, sentence = "Old."): Rule => ({ ...emptyRule("ana, by hand"), id, question: "Pick whether this issue is stale.", options: [{ id: "stale", sentence }, { id: "not-stale", sentence: "New." }] });
const item = (key: string, r: Rule, state = "draft"): RulesetItem => ({ key, rule: r, labels: { ...noLabels(), project: r.id ? "shop" : null }, state, needs: null }) as never;
type Says = Record<string, unknown>;

const setUp = (how: { items?: RulesetItem[]; writing?: string | null; mine?: boolean; meanwhile?: (items: RulesetItem[]) => void } = {}) => {
  const items = how.items ?? [];
  const sent: { turns: { by: string; text: string }[]; draft: Rule | null }[] = [];
  const answers: (Says | Response | Error)[] = [];
  const did: unknown[][] = [];
  const get = (async (path: string, init: RequestInit) => {
    assert.deepEqual([path, init.method], [CHAT, "POST"]);
    sent.push(JSON.parse(String(init.body)));
    init.signal?.throwIfAborted();
    how.meanwhile?.(items);
    const next = answers.shift() ?? assert.fail("asked once too often");
    if (next instanceof Error) throw next;
    return next instanceof Response ? next : Response.json({ draft: null, costUsd: 0.0004, todayUsd: 0.002, ...next });
  }) as typeof fetch;
  const door: Pick<RulesDoor, "now" | "start" | "save" | "left"> = {
    now: () => ({ items }) as never,
    left: { read: () => ({ writing: how.writing ?? null }) as never, keep() {} },
    start(r, _labels, advice) {
      const key = `draft-${items.length + 1}`;
      did.push(["start", r!.id, r!.draftedBy, r!.acceptedBy, advice]);
      items.push(item(key, r!));
      return key;
    },
    save(key, r, labels, advice) {
      did.push(["save", key, r.id, r.draftedBy, labels.project, advice]);
      const at = items.findIndex((i) => i.key === key);
      items[at] = { ...items[at]!, rule: r };
    },
  };
  const think = chatThink({ fetch: get, door, mine: how.mine ?? true });
  const ask = async (words: string, answer?: Says | Response | Error, signal = none) => {
    if (answer) answers.push(answer);
    return ((await think({ words } as never, signal)) as { says: string } | null)?.says;
  };
  return { ask, sent, did, items };
};
const COST = "This ask cost 0.04 cents. Today: 0.2 cents.";

test("words come back with what the ask cost and the day's total, and nothing else happens", async () => {
  const { ask, sent, did } = setUp();
  assert.equal(await ask("Why does priority ask so often?", { says: "No line of it is signed." }), `No line of it is signed. ${COST}`);
  assert.deepEqual([sent, did], [[{ turns: [{ by: "person", text: "Why does priority ask so often?" }], draft: null }], []]);
  assert.match((await ask("And today?", { says: "Three.", todayUsd: null })) ?? "", /Today's total could not be read\.$/);
});

test("a draft lands in Rules, as eve's, accepted by no one, and the next ask changes that same one", async () => {
  const { ask, sent, did } = setUp();
  const says = await ask("Draft a rule for stale issues", { says: "Here is one.", draft: { ...rule("stale"), acceptedBy: "ana" }, changes: false, advice: ["A date may decide it."] });
  assert.equal(says, `Here is one. I drafted stale. It is in Rules, a draft, and nothing changes until you press Convert. A date may decide it. ${COST}`);
  assert.equal(await ask("Make option 1 plainer", { says: "Done.", draft: rule("stale", "Nothing new in a year."), changes: true }), `Done. I changed stale. It is in Rules, a draft, and nothing changes until you press Convert. ${COST}`);
  assert.deepEqual(did, [["start", "stale", EVE_DRAFTED_BY, null, ["A date may decide it."]], ["save", "draft-1", "stale", EVE_DRAFTED_BY, "shop", []]]);
  // It sends the talk so far, and the draft as it reads now.
  assert.deepEqual(sent[1]!.turns.map((t) => [t.by, t.text]), [["person", "Draft a rule for stale issues"], ["agent", "Here is one."], ["person", "Make option 1 plainer"]]);
  assert.equal(sent[1]!.draft?.id, "stale");
  // A new one is a new one.
  await ask("Now one for spam", { says: "Here.", draft: rule("spam"), changes: false });
  assert.deepEqual(did.at(-1)!.slice(0, 2), ["start", "spam"]);
});

test("the draft open in the form is the one an ask changes, and a blank one is filled", async () => {
  const two = [item("draft-a", rule("a")), item("draft-b", rule("b"))];
  const { ask, sent, did } = setUp({ items: two, writing: "draft-b" });
  await ask("Plainer, please", { says: "Done.", draft: rule("b", "Plain."), changes: true });
  assert.deepEqual([sent[0]!.draft?.id, did.at(-1)!.slice(0, 3)], ["b", ["save", "draft-b", "b"]]);
  const blank = setUp({ items: [item("draft-a", { ...emptyRule("ana, by hand") })], writing: "draft-a" });
  await blank.ask("Draft one for stale issues", { says: "Here.", draft: rule("stale"), changes: false });
  assert.deepEqual([blank.sent[0]!.draft, blank.did.at(-1)!.slice(0, 3)], [null, ["save", "draft-a", "stale"]]);
});

test("a rule that is accepted, or in the repo, is never sent as the draft and never changed", async () => {
  const { ask, sent, did } = setUp({ items: [item("rule:type", rule("type"), "signed"), item("rule:waits", rule("waits"))], writing: "rule:waits" });
  await ask("Change type", { says: "Here.", draft: rule("type"), changes: true });
  assert.deepEqual([sent[0]!.draft, did[0]!.slice(0, 2)], [null, ["start", "type"]]);
});

test("what a person changed while eve worked is never written over", async () => {
  let first = true;
  const { ask, did, items } = setUp({ items: [item("draft-a", rule("a"))], writing: "draft-a", meanwhile: (all) => { if (first) all[0] = item("draft-a", rule("a", "By hand, just now.")); first = false; } });
  assert.match((await ask("Plainer", { says: "Done.", draft: rule("a", "eve's."), changes: true })) ?? "", /moved meanwhile, so this one is beside it/);
  assert.equal(did[0]![0], "start");
  assert.equal(items[0]!.rule.options[0]!.sentence, "By hand, just now.");
});

test("an ask to accept is answered by code: nothing is sent, and no model is asked", async () => {
  const { ask, sent } = setUp({ items: [item("draft-a", rule("a"))] });
  assert.equal(await ask("accept all drafts"), "Only your press of Convert accepts a rule, so I cannot. Rules holds 1 draft, 1 ready to convert.");
  assert.match((await setUp({ mine: false }).ask("sign type")) ?? "", /^Only the owner's press/);
  assert.equal(sent.length, 0);
});

test("a refusal is said as the server says it, a failure says so, and neither is kept as talk", async () => {
  const { ask, sent, did } = setUp();
  await assert.rejects(ask("hello", Response.json({ why: "This Lines may not call a model here." }, { status: 409 })), /^Error: This Lines may not call a model here\.$/);
  for (const bad of [new TypeError("offline"), new Response("<html>", { status: 502 }), Response.json({}, { status: 500 })]) await assert.rejects(ask("hello", bad), /did not answer/);
  await ask("hello", { says: "Hi." });
  assert.deepEqual([sent.at(-1)!.turns.length, did], [1, []]);
});

test("Stop stops it", async () => {
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(setUp().ask("hello", { says: "Hi." }, stop.signal), { name: "AbortError" });
});

test("the talk sent is never more than the route takes, and always ends with the ask", () => {
  const long = Array.from({ length: 60 }, (_, i) => ({ by: i % 2 ? "agent" : "person", text: `${i}`.padEnd(5_000, "x") }) as const);
  const got = turnsToSend(long, "now");
  assert.ok(got.length <= 20 && got.every((t) => t.text.length <= 4_000) && got.reduce((n, t) => n + t.text.length, 0) <= 24_000);
  assert.deepEqual([got.at(-1), got.at(-2)!.text.slice(0, 2)], [{ by: "person", text: "now" }, "59"]);
  const short = turnsToSend(Array.from({ length: 60 }, () => ({ by: "person", text: "x" }) as const), "now");
  assert.equal(short.length, 20);
});
