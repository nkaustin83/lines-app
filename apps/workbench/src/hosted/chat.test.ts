// The hosted chat: what it sends this Lines' server, and what it does with the answer. The server and eve are made up.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Rule } from "@eve-lines/shapes";
import { EVE_DRAFTED_BY } from "../agent/eve-draft.ts";
import { emptyRule } from "../drafts/rule-draft.ts";
import type { RulesDoor } from "../ruleset/rules-door.ts";
import { noLabels, type RulesetItem } from "../ruleset/ruleset.ts";
import { ZDR_REFUSED } from "../refused.ts";
import { CHAT, chatThink, shownInPane, type Turn, turnsToSend } from "./chat.ts";

const none = new AbortController().signal;
const rule = (id: string, sentence = "Old."): Rule => ({ ...emptyRule("ana, by hand"), id, question: "Pick whether this issue is stale.", options: [{ id: "stale", sentence }, { id: "not-stale", sentence: "New." }] });
const item = (key: string, r: Rule, state = "draft"): RulesetItem => ({ key, rule: r, labels: { ...noLabels(), project: r.id ? "shop" : null }, state, needs: null }) as never;
type Says = Record<string, unknown>;

const setUp = (how: { items?: RulesetItem[]; writing?: string | null; mine?: boolean; waits?: string; meanwhile?: (items: RulesetItem[]) => void } = {}) => {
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
    now: () => ({ items, waits: how.waits ?? null }) as never,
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
  // The chat pane, as the base keeps it: the ask goes on first, then what comes back. Null is no chat open.
  let pane: Turn[] | null = [];
  const think = chatThink({ fetch: get, door, mine: how.mine ?? true, shown: () => pane });
  const ask = async (words: string, answer?: Says | Response | Error, signal = none) => {
    if (answer) answers.push(answer);
    pane?.push({ by: "person", text: words });
    const got = await think({ words } as never, signal).catch((e: unknown) => {
      pane?.push({ by: "agent", text: e instanceof Error ? e.message : String(e) });
      throw e;
    });
    const says = (got as { says: string } | null)?.says;
    if (says) pane?.push({ by: "agent", text: says });
    return says;
  };
  return { ask, sent, did, items, newChat: () => void (pane = []), noChat: () => void (pane = null) };
};
/** The day's total is on one line, and no sum leaves its last word alone on one. */
const COST = "This ask cost 0.04\u00a0cents. Today:\u00a00.2\u00a0cents.";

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

test("an ask to accept counts no draft while the rules have not been read", async () => {
  for (const waits of ["reading", "unread"]) assert.equal(await setUp({ waits }).ask("accept all drafts"), "Only your press of Convert accepts a rule, so I cannot.");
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
  for (const bad of [new TypeError("offline"), new Response("<html>", { status: 502 }), Response.json({}, { status: 500 })])
    // No answer changed a draft, and none says that nothing was spent: a model may have been asked, and only its answer lost.
    await assert.rejects(ask("hello", bad), (e: Error) => (assert.equal(e.message.replaceAll("\u00a0", " "), "The chat did not answer. Your drafts are as they were. The ask may have cost all the same. Check that you are online, and ask again."), true));
  await ask("hello", { says: "Hi." });
  assert.deepEqual([sent.at(-1)!.turns.length, did], [1, []]);
});

test("a model call the Gateway refused is said in words a stranger can act on, never by the error's name: dec17-refused-words", async () => {
  const { ask } = setUp();
  const label = ["Gateway", "InternalServerError"].join("") + " 403";
  const got = await ask("hello", Response.json({ why: `The chat's model did not answer: ${label}.` }, { status: 502 })).catch((e: Error) => e.message);
  assert.equal(got, `The chat's model did not answer. ${ZDR_REFUSED}`);
  assert.doesNotMatch(String(got), /Error/);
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

// Dec 11: New chat cleared the pane, and the next ask still carried what was said before it.
test("after New chat, the next ask carries nothing said before it; with no chat open, an ask carries nothing", async () => {
  const { ask, sent, newChat, noChat } = setUp();
  await ask("Why does priority ask so often?", { says: "No line of it is signed." });
  await ask("And type?", { says: "Type has one." });
  assert.deepEqual(sent[1]!.turns.map((t) => t.text), ["Why does priority ask so often?", "No line of it is signed.", "And type?"]);
  newChat();
  await ask("Draft a rule for stale issues", { says: "Here." });
  assert.deepEqual(sent[2]!.turns, [{ by: "person", text: "Draft a rule for stale issues" }]);
  noChat();
  await ask("And one for spam", { says: "Here." });
  assert.deepEqual(sent[3]!.turns, [{ by: "person", text: "And one for spam" }]);
});

test("eve hears back its own words, not Lines' around them", async () => {
  const { ask, sent } = setUp();
  await ask("Draft a rule for stale issues", { says: "Here is one.", draft: rule("stale"), changes: false });
  await ask("Plainer", { says: "Done." });
  assert.deepEqual(sent[1]!.turns.map((t) => [t.by, t.text]), [["person", "Draft a rule for stale issues"], ["agent", "Here is one."], ["person", "Plainer"]]);
});

test("the pane is read as the base draws it", () => {
  const li = (who: string, words: string) => ({ getAttribute: () => who, children: [{ textContent: who === "you" ? "You" : "eve" }, { textContent: words }] });
  const pane = { querySelectorAll: () => [li("you", "hello"), li("agent", "Hi.")] };
  assert.deepEqual(shownInPane({ querySelector: () => pane } as never)(), [{ by: "person", text: "hello" }, { by: "agent", text: "Hi." }]);
  assert.equal(shownInPane({ querySelector: () => null } as never)(), null);
});
