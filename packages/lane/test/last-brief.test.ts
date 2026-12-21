import assert from "node:assert/strict";
import { test } from "node:test";

import { lastBrief, NO_BRIEF, type Ticket } from "../src/index.ts";

const dec = (n: number) => `dec_${String(n).padStart(24, "0")}`;
let id = 0;
const ticket = (n: number, more: Partial<Ticket> = {}): Ticket => ({ id: `tkt_${String(++id).padStart(24, "0")}`, decisionId: dec(n), rule: "type", subject: `made-up/shop#${n}`, pick: "bug", rank: 0, probability: 0.8, confidence: null, band: "likely", floor: false, undo: true, outsideEffect: false, modelId: "made-up/one", createdAt: "2026-12-21T14:00:00.000Z", state: "open", ...more }) as Ticket;
const of = (...tickets: Ticket[]) => lastBrief({ at: "2026-12-21T14:00:00.000Z", repo: "made-up/shop", waiting: 0, cards: [...new Set(tickets.map((t) => t.decisionId))].map((decisionId) => ({ rule: "type", subject: tickets.find((t) => t.decisionId === decisionId)!.subject, decisionId })) }, tickets);
const one = (...tickets: Ticket[]) => { const b = of(...tickets); return [b.items[0]?.became, b.items[0]?.pick, b.filed, b.waits]; };
const other = { pick: "docs", rank: 1 } as const;

test("a card waits until a person answers it, and then says how", () => {
  assert.deepEqual(one(ticket(1), ticket(1, other)), ["waits", "bug", 0, 1]);
  assert.deepEqual(one(ticket(1, { state: "applied", appliedBy: "someone" }), ticket(1, { ...other, state: "superseded" })), ["yes", "bug", 0, 0]);
  assert.deepEqual(one(ticket(1, { state: "superseded" }), ticket(1, { ...other, state: "applied", appliedBy: "someone" })), ["picked", "docs", 0, 0]);
  assert.deepEqual(one(ticket(1, { floor: true, band: "unsure" })), ["waits", null, 0, 1]);
  assert.deepEqual(one(ticket(1, { floor: true, band: "unsure", state: "applied", appliedBy: "someone" })), ["picked", "bug", 0, 0], "with none suggested, theirs is a pick and no yes");
});

test("a Flag's answer is a yes or a no, whichever was suggested, and its sure no waits for no one", () => {
  const flag = { form: "flag", rule: "is-bug" } as const;
  assert.equal(one(ticket(1, { ...flag, pick: "yes", state: "applied", appliedBy: "someone" }))[0], "yes");
  assert.equal(one(ticket(1, { ...flag, pick: "yes", state: "superseded" }), ticket(1, { ...flag, pick: "no", rank: 1, state: "applied", appliedBy: "someone" }))[0], "no");
  const sure = of(ticket(1, { ...flag, pick: "no", band: "sure" }));
  assert.deepEqual([sure.sureNo, sure.items.length, sure.waits], [1, 0, 0]);
});

test("what Lines filed stays counted as filed when it is undone, and no undone card waits", () => {
  assert.deepEqual(one(ticket(1, { state: "applied", appliedBy: "lines:brief", band: "sure" })), ["filed", "bug", 1, 0]);
  assert.deepEqual(one(ticket(1, { state: "undone", appliedBy: "lines:brief", band: "sure" })), ["undone", "bug", 1, 0]);
  assert.deepEqual(one(ticket(1, { state: "undone", appliedBy: "someone" }))[0], "undone");
});

test("the counts are of every card and the list of the first thirty, and with no Brief there is nothing", () => {
  const many = of(...Array.from({ length: 40 }, (_, i) => ticket(i + 1)));
  assert.deepEqual([many.asked, many.waits, many.items.length], [40, 40, 30]);
  assert.deepEqual(lastBrief(undefined, []), NO_BRIEF);
});
