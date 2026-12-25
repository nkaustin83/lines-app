// What the chat's agent is told of a Lines: its rules, how each has done, its races' counts, and the last Brief.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { Ticket } from "@eve-lines/lane";
import { readRuleset } from "@eve-lines/rules";
import { wordsFingerprint } from "@eve-lines/shapes";

import { linesState, rulesAsBuilt, rulesNow } from "../agent/lib/chat-state.ts";

const RULE = { kind: "lines-rule", version: 1, id: "kind-of", question: "Pick what this issue is.", options: [{ id: "bug", sentence: "Something is broken." }, { id: "idea", sentence: "Something new." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "a test", acceptedBy: "ana", acceptedAt: "2026-12-10T10:00:00-08:00" };
const words = await wordsFingerprint(RULE as never);
const FILES = {
  "config/owner.json": JSON.stringify({ github: "ana" }),
  "rules/kind-of/rule.json": JSON.stringify(RULE),
  "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [{ kind: "accept", rule: "kind-of", by: "ana", at: RULE.acceptedAt, words }] }),
};
const hex = (n: number) => String(n).padStart(24, "0");
const ticket = (n: number, more: Partial<Ticket> = {}): Ticket => ({ id: `tkt_${hex(n)}`, decisionId: `dec_${hex(n)}`, rule: "kind-of", subject: `made-up/sandbox#${n}`, pick: "bug", rank: 0, probability: 0.93, confidence: null, band: "sure", floor: false, undo: true, outsideEffect: false, modelId: "made-up/model-1", createdAt: "2026-12-11T00:00:00.000Z", state: "open", ...more });
const did = { appliedAt: "2026-12-11T00:00:01.000Z" };
const TICKETS = [
  ticket(1, { state: "applied", appliedBy: "lines:morning-brief", ...did }),
  ticket(2, { state: "undone", appliedBy: "lines:morning-brief", ...did, undoneBy: "slack:T0:U0OWNER", undoneAt: "2026-12-11T00:00:02.000Z" }),
  ticket(3, { state: "applied", band: "likely", appliedBy: "slack:T0:U0OWNER", ...did }),
  ticket(4, { band: "unsure", floor: true, probability: null, modelId: null }),
];
const card = (n: number) => ({ rule: "kind-of", subject: `made-up/sandbox#${n}`, decisionId: `dec_${hex(n)}` });
const from = {
  rules: async () => rulesNow(await readRuleset(FILES)),
  races: async () => [{ rule: "kind-of", started_at: "2026-12-11T00:00:00.000Z", ended_at: "2026-12-11T00:01:00.000Z", why: null, run: { estimateUsd: 0.01, spentUsd: 0.009, stopped: null, models: [{ id: "made-up/sure", asked: 200, failed: 1, right: 190, rightRate: 0.95, line: { call: 0.5, file: 0.9 }, why: null }] } }],
  store: async () => ({ list: () => TICKETS, briefs: () => [{ at: "2026-12-11T00:00:00.000Z", repo: "made-up/sandbox", waiting: 2, cards: [card(1), card(2), card(3), card(4), { rule: "kind-of", subject: "made-up/sandbox#5", decisionId: null, labeled: true as const }] }] }),
};

test("it tells the rules, how each has done, the races' counts, and the last Brief", async () => {
  const state = (await linesState(from)) as any;
  assert.deepEqual([state.rules.owner, state.rules.rules[0].id, state.rules.rules[0].state, state.rules.rules[0].signedLine], ["ana", "kind-of", "accepted", null]);
  assert.deepEqual(state.theBrief.soFar["kind-of"], { asked: 4, sure: 2, likely: 1, unsure: 1, onItsFloor: 1, became: { "filed by Lines": 1, undone: 1, "picked by a person": 1, "waiting for a person": 1 } });
  assert.equal(state.theBrief.last.issuesLeftForTheNext, 2);
  assert.deepEqual(state.theBrief.last.cards.map((c: any) => [c.issue, c.is]), [["#1", "filed by Lines"], ["#2", "undone"], ["#3", "picked by a person"], ["#4", "waiting for a person"], ["#5", "already labeled"]]);
  assert.deepEqual(state.lastRaces[0].models[0].proposedLines, { callLine: 0.5, fileLine: 0.9 });
  assert.doesNotMatch(JSON.stringify(state), /U0OWNER|tkt_|dec_/, "and no one's Slack id, and no ticket's");
});

test("a rule asked twice about one issue counts once, by its newest card, and another rule or another issue is its own", async () => {
  const again = (n: number, of: number, more: Partial<Ticket> = {}) => ticket(n, { subject: `made-up/sandbox#${of}`, ...more });
  const soFar = async (...tickets: Ticket[]) => ((await linesState({ ...from, store: async () => ({ list: () => tickets, briefs: () => [] }) })) as any).theBrief.soFar;
  const waits = ticket(4, { band: "unsure", floor: true, probability: null, modelId: null });
  const likely = { band: "likely" as const };
  // Each card has a ticket for each option: two, here, of one decision.
  const second = again(9, 4, { ...likely, decisionId: again(8, 4).decisionId, pick: "idea", rank: 1 });
  assert.deepEqual(await soFar(waits, again(8, 4, likely), second), { "kind-of": { asked: 1, sure: 0, likely: 1, unsure: 0, onItsFloor: 0, became: { "waiting for a person": 1 } } });
  // Where the newest was answered, none waits.
  const yes = { ...likely, state: "applied" as const, appliedBy: "slack:T0:U0OWNER", ...did };
  assert.deepEqual((await soFar(waits, again(8, 4, yes)))["kind-of"].became, { "picked by a person": 1 });
  const apart = await soFar(waits, again(8, 5), again(10, 4, { rule: "size" }));
  assert.deepEqual([apart["kind-of"].asked, apart.size.asked], [2, 1]);
});

test("what cannot be read is said to be, and the rest is still told", async () => {
  const broken = async () => {
    throw new Error("quoted words");
  };
  const state = (await linesState({ ...from, rules: broken, races: broken })) as any;
  assert.deepEqual([state.rules, state.lastRaces], ["Lines could not read this now.", "Lines could not read this now."]);
  assert.equal(state.theBrief.posted, 1);
  const none = (await linesState({ ...from, store: async () => ({ list: () => [], briefs: () => [] }) })) as any;
  assert.deepEqual(none.theBrief, { soFar: {}, posted: 0, last: null });
});

test("one who may not read the rules' repo is told the rules that run, as they were deployed", () => {
  const line = { rule: "kind-of", model: "made-up/sure", call: 0.5, file: 0.9, zeroDataRetention: true, signedBy: "ana", signedAt: "2026-12-11T00:00:00.000Z", evidence: { cases: 200, rightRate: 0.95, aboveCall: { cases: 190, right: 185 }, aboveFile: { cases: 150, right: 149 } } };
  const { rules, note } = rulesAsBuilt([RULE as never, { ...RULE, id: "other" } as never], [line as never], "ana", ["kind-of"]);
  assert.deepEqual(rules.map((r) => [r.id, r.type, r.runs, r.signedLine?.fileLine ?? null]), [["kind-of", "Sort", "in the Brief, on new GitHub issues", 0.9], ["other", "Sort", "only when asked", null]]);
  assert.match(note, /last deploy/);
});

test("each rule's type, its sides, its levels in order, and where it runs", () => {
  const side = (answer: string, file: number) => ({ rule: "is-odd", answer, model: "made-up/sure", call: 0.6, file, zeroDataRetention: true, signedBy: "ana", signedAt: "2026-12-18T00:00:00.000Z", evidence: { cases: 200, rightRate: 0.95, aboveCall: { cases: 190, right: 185 }, aboveFile: { cases: 150, right: 149 } } });
  const flag = { ...RULE, id: "is-odd", form: "flag", options: [{ id: "yes", sentence: "It is." }, { id: "no", sentence: "It is not." }] };
  const rate = { ...RULE, id: "how-odd", form: "rate", options: ["3", "2", "1"].map((id) => ({ id, sentence: `Level ${id}.` })) };
  const told = (lines: object[]) => rulesAsBuilt([flag as never, rate as never], lines as never, "ana", []).rules as any[];
  const [odd, how] = told([side("no", 0.9)]);
  assert.deepEqual([odd.type, odd.runs, odd.signedLines.no.fileLine, odd.signedLines.yes], ["Flag", "only when asked", 0.9, "not signed, so it always asks about this answer"]);
  assert.equal(told([])[0].signedLines, null, "with neither side signed");
  assert.deepEqual([how.type, how.options.map((o: any) => o.id), how.signedLine], ["Rate", ["3", "2", "1"], null]);
});

test("a Flag's sure no waits for no one, a person's no has no label, and a race says each side", async () => {
  const flag = { rule: "is-odd", form: "flag" as const };
  const tickets = [ticket(1, { ...flag, pick: "no" }), ticket(2, { ...flag, pick: "no", band: "unsure", state: "applied", appliedBy: "slack:T0:U0OWNER", ...did }), ticket(3, { ...flag, pick: "yes", state: "applied", appliedBy: "lines:morning-brief", ...did })];
  const cards = [1, 2, 3].map((n) => ({ ...card(n), rule: "is-odd" }));
  const proposal = (line: object | null) => ({ cases: 100, right: 96, rightRate: 0.96, lowestRate: 0.9, line, why: line === null ? "Too few cases." : null, callWants: 0, fileWants: null });
  const run = { estimateUsd: 0.01, spentUsd: 0.009, stopped: null, models: [{ id: "made-up/sure", asked: 200, failed: 0, right: 190, rightRate: 0.95, line: null, why: null, sides: { yes: proposal({ call: 0.6, file: 0.9 }), no: proposal(null) }, letPast: 2 }] };
  const state = (await linesState({ ...from, races: async () => [{ rule: "is-odd", run }], store: async () => ({ list: () => tickets, briefs: () => [{ at: "2026-12-18T00:00:00.000Z", repo: "made-up/sandbox", waiting: 0, cards }] }) })) as any;
  assert.deepEqual(state.theBrief.last.cards.map((c: any) => [c.is, c.picked, c.label]), [["a sure no, so no one was asked", null, null], ["picked by a person", "no", null], ["filed by Lines", "yes", "is-odd"]]);
  assert.deepEqual(state.theBrief.soFar["is-odd"].became, { "a sure no, so no one was asked": 1, "picked by a person": 1, "filed by Lines": 1 });
  const [model] = state.lastRaces[0].models;
  assert.deepEqual([model.sides.yes.proposedLines, model.sides.no.proposedLines, model.sides.no.noLinesBecause, model.realYesesASureNoWouldLetPast], [{ callLine: 0.6, fileLine: 0.9 }, null, "Too few cases.", 2]);
  assert.equal("proposedLines" in model, false, "a Flag has no one line");
});

test("it only reads", () => {
  const source = readFileSync(new URL("../agent/lib/chat-state.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\.(put|saveBrief|saveCase|logCall|write)\(/);
});
