import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { parseTicket, ticketJsonSchema, type Ticket } from "../src/index.ts";

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const example = read("../examples/ticket.made-up.json") as Ticket;

test("the ticket's shape is frozen: the schema equals frozen/ticket.schema.json", () => {
  assert.deepEqual(
    ticketJsonSchema(),
    read("../frozen/ticket.schema.json"),
    "The shape changed. A frozen shape changes only on purpose: run the freeze script in the same commit, and say in the commit what changed and which lane follows.",
  );
});

test("the made-up ticket parses and is marked made up; a ticket says rule, never job", () => {
  assert.equal(parseTicket(example).madeUp, true);
  assert.doesNotMatch(JSON.stringify(ticketJsonSchema()), /\bjobs?\b/i);
  assert.throws(() => parseTicket({ ...example, job: "made-up-size" }), /job/);
});

test("the shape refuses what a ticket must not be", () => {
  const bad = (change: Record<string, unknown>, why: RegExp) => assert.throws(() => parseTicket({ ...example, ...change }), why);
  bad({ id: "made-up-size" }, /a ticket id/);
  bad({ decisionId: "dec_1" }, /a decision id/);
  bad({ subject: "made-up-repo-1" }, /owner\/repo#number/);
  bad({ probability: 1.2 }, /probability/);
  bad({ floor: true }, /on the floor carries no numbers/);
  bad({ state: "applied" }, /names who applied it/);
  bad({ appliedBy: "made-up-person" }, /go together/);
  bad({ state: "undone", appliedBy: "made-up-person", appliedAt: "2026-12-08T20:01:00.000Z" }, /names who undid it/);
  bad({ rank: -1 }, /rank/);
  bad({ band: "maybe" }, /band/);
  assert.doesNotThrow(() =>
    parseTicket({ ...example, floor: true, probability: null, confidence: null, band: "unsure", rank: 10 }),
    "an ask floor makes a ticket for every option, ten and more",
  );
});
