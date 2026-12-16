// The apply tool itself: a yes counts only from the owner. Nate's pick 18: "Only me. Anyone else's tap does nothing and says why."
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import "./agent-imports.ts";
import { newDecisionId, newTicketId, TicketStore, type Ticket } from "@eve-lines/lane";

const OWNER = "slack:T0LINES:U0NATE";
const STRANGER = "slack:T0LINES:U0OTHER";
const dir = mkdtempSync(join(tmpdir(), "lines-apply-"));
process.env.LINES_STORE_DIR = dir;
process.env.LINES_SPIKE = "1";
const tool = (await import("../agent/tools/apply.ts")).default as any;
const store = new TicketStore(dir);

function likely(): Ticket {
  const ticket: Ticket = {
    id: newTicketId(), decisionId: newDecisionId(), rule: "type", subject: "made-up/sandbox#20", pick: "bug", rank: 0, probability: 0.7,
    confidence: null, band: "likely", floor: false, undo: true, outsideEffect: false, modelId: "mock/decision-1", createdAt: new Date().toISOString(), state: "open",
  };
  store.put(ticket);
  return ticket;
}
const yes = (principalId: string) => tool.approval.response({ response: { decision: "approve", principal: { principalId } } });
const run = (ticket: Ticket, principalId: string) => tool.execute({ ticketId: ticket.id }, { approval: { responder: { principalId } } });

test("someone else's yes on an approval card is refused, and says why", async () => {
  process.env.LINES_OWNER = OWNER;
  // It reads the owner as the setup page may have kept it, so it answers later.
  const answer = await yes(STRANGER);
  assert.equal(answer.status, "rejected");
  assert.match(answer.reason, /Only the owner/);
  assert.equal((await yes(OWNER)).status, "allowed");
});

test("even past the card, someone else's yes applies nothing", async () => {
  process.env.LINES_OWNER = OWNER;
  const ticket = likely();
  await assert.rejects(run(ticket, STRANGER), /Only the owner/);
  assert.equal(store.get(ticket.id)?.state, "open");
  await run(ticket, OWNER);
  assert.equal(store.get(ticket.id)?.appliedBy, OWNER);
});

test("the card names what a yes would do, though a database answers later", async () => {
  const ticket = likely();
  assert.equal(tool.approval.prompt({ input: { ticketId: ticket.id } }), `Apply the ticket ${ticket.id}?`, "before the ticket is read");
  assert.equal(await tool.approval.request({ toolInput: { ticketId: ticket.id } }), "user-approval");
  assert.equal(tool.approval.prompt({ input: { ticketId: ticket.id } }), 'Add "bug" to made-up/sandbox#20?');
});

test("with no owner set, no yes counts", async () => {
  delete process.env.LINES_OWNER;
  const ticket = likely();
  assert.equal((await yes(OWNER)).status, "rejected");
  await assert.rejects(run(ticket, OWNER), /no owner set/);
  assert.equal(store.get(ticket.id)?.state, "open");
});
