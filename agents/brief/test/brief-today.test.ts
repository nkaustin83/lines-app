// The last Brief's figure for the hosted page: when it ran, filed by Lines, asked of a person, and each issue by its name alone.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { BriefRecord, Ticket } from "@eve-lines/lane";

import { briefToday } from "../agent/lib/brief-today.ts";

const hex = (n: number) => String(n).padStart(24, "0");
const ticket = (n: number, more: Partial<Ticket> = {}): Ticket => ({ id: `tkt_${hex(n)}${more.rank ?? ""}`, decisionId: `dec_${hex(n)}`, rule: "kind-of", subject: `made-up/sandbox#${n}`, pick: "bug", rank: 0, probability: 0.93, confidence: null, band: "sure", floor: false, undo: true, outsideEffect: false, modelId: "made-up/model-1", createdAt: "2026-12-11T00:00:00.000Z", state: "open", ...more });
const did = { appliedAt: "2026-12-11T00:00:01.000Z" };
const TICKETS = [
  ticket(1, { state: "applied", appliedBy: "lines:morning-brief", ...did }),
  // Filed by Lines, then undone by a person: it was filed, never asked.
  ticket(2, { state: "undone", appliedBy: "lines:morning-brief", ...did, undoneBy: "slack:T0:U0OWNER", undoneAt: "2026-12-11T00:00:02.000Z" }),
  ticket(3, { state: "applied", band: "likely", appliedBy: "slack:T0:U0OWNER", ...did }),
  ticket(4, { band: "unsure", floor: true, probability: null, modelId: null }),
  // Picked by a person, then undone: it was asked.
  ticket(6, { state: "undone", appliedBy: "slack:T0:U0OWNER", ...did, undoneBy: "slack:T0:U0OWNER", undoneAt: "2026-12-11T00:00:02.000Z" }),
  // A second option of 1's decision, below the top.
  ticket(1, { rank: 1, pick: "idea", probability: 0.05 }),
];
const card = (n: number) => ({ rule: "kind-of", subject: `made-up/sandbox#${n}`, decisionId: `dec_${hex(n)}` });
const OLD: BriefRecord = { at: "2026-12-10T14:00:00.000Z", repo: "made-up/sandbox", waiting: 0, cards: [card(9)] };
const LAST: BriefRecord = { at: "2026-12-11T14:00:00.000Z", repo: "made-up/sandbox", waiting: 2, cards: [card(1), card(2), card(3), card(4), { rule: "kind-of", subject: "made-up/sandbox#5", decisionId: null, labeled: true }, card(6)] };
const kept = (briefs: BriefRecord[], tickets: Ticket[] = TICKETS) => async () => ({ list: () => tickets, briefs: () => briefs });

test("the last Brief: when, filed by Lines, asked of a person, and each issue by its name", async () => {
  const today = await briefToday(kept([OLD, LAST]));
  assert.equal(today.at, LAST.at, "the newest Brief, never an older one");
  assert.deepEqual([today.filed, today.asked], [2, 3]);
  assert.deepEqual(today.items, [
    { subject: "made-up/sandbox#1", rule: "kind-of", pick: "bug", filed: true },
    { subject: "made-up/sandbox#2", rule: "kind-of", pick: "bug", filed: true },
    { subject: "made-up/sandbox#3", rule: "kind-of", pick: "bug", filed: false },
    { subject: "made-up/sandbox#4", rule: "kind-of", pick: null, filed: false },
    { subject: "made-up/sandbox#6", rule: "kind-of", pick: "bug", filed: false },
  ]);
});

test("a Flag's sure no is neither filed nor asked, and in no item, and a filed yes is said by the label it put on", async () => {
  const flag = { rule: "is-odd", form: "flag" as const };
  const cards = [1, 2, 3].map((n) => ({ ...card(n), rule: "is-odd" }));
  const today = await briefToday(kept([{ ...LAST, cards }], [
    ticket(1, { ...flag, pick: "no" }), ticket(1, { ...flag, pick: "yes", rank: 1, probability: 0.07 }),
    ticket(2, { ...flag, pick: "yes", state: "applied", appliedBy: "lines:morning-brief", ...did }),
    ticket(3, { ...flag, pick: "no", band: "likely" }),
  ]));
  assert.deepEqual([today.filed, today.asked, today.sureNo], [1, 1, 1]);
  assert.deepEqual(today.items, [{ subject: "made-up/sandbox#2", rule: "is-odd", pick: "is-odd", filed: true }, { subject: "made-up/sandbox#3", rule: "is-odd", pick: "no", filed: false }]);
});

test("no Brief yet is said as none, with nothing counted", async () => {
  assert.deepEqual(await briefToday(kept([])), { at: null, filed: 0, asked: 0, sureNo: 0, items: [] });
});

test("an issue is named by its repo and number alone: nothing else of a ticket reaches the page", async () => {
  const today = await briefToday(kept([LAST], TICKETS.map((t) => ({ ...t, title: "Secret words from a stranger" }) as Ticket)));
  assert.doesNotMatch(JSON.stringify(today), /Secret|words|tkt_|dec_|probability|model/);
  for (const item of today.items) assert.deepEqual(Object.keys(item), ["subject", "rule", "pick", "filed"]);
});

test("a store that cannot be read throws, for the route to say so", async () => {
  await assert.rejects(briefToday(async () => ({ list: () => { throw new Error("down"); }, briefs: () => [] })), /down/);
});
