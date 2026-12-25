import { appMayApply, isTicketId, type Actor } from "@eve-lines/lane";
import { defineTool } from "eve/tools";
import { z } from "zod";

import { shutRules } from "../lib/act";
import { labelIssue } from "../lib/label";
import { labelOf } from "../lib/lane";
import { byAgent, NOT_OVER_MCP } from "../lib/mcp";
import { linesEnvFresh } from "../lib/outside";
import { mayApply } from "../lib/owner";
import { theStore } from "../lib/store";

// eve wants a card's words at once, and a database answers later. So the rule that reads the ticket leaves its words here,
// and the card picks them up. If they are not here, the card names the ticket alone.
const words = new Map<string, string>();

// Proof 2: the approval rule reads the stored ticket and answers from its band.
// Sure, with Undo: approved, no person. Anything else: a person's yes.
export default defineTool({
  description: "Apply one ticket. Takes a ticket id and nothing else.",
  inputSchema: z.object({ ticketId: z.string() }),
  approval: {
    request: async (ctx) => {
      // Never over MCP: a person's agent files nothing.
      if (byAgent(ctx)) return { type: "denied", reason: NOT_OVER_MCP };
      const { toolInput } = ctx;
      const id = (toolInput as { ticketId?: unknown } | undefined)?.ticketId;
      if (!isTicketId(id)) return { type: "denied", reason: "apply takes a ticket id and nothing else." };
      const store = await theStore();
      const ticket = await store.get(id);
      if (ticket === undefined) return { type: "denied", reason: "No such ticket." };
      if (ticket.state !== "open") return { type: "denied", reason: `This ticket is ${ticket.state}.` };
      // A ticket can be sure from before the guard shut its rule's file line. It asks now.
      const shut = shutRules(await store.list()).has(ticket.rule);
      const label = labelOf(ticket);
      words.set(id, label === null ? `Say ${ticket.pick} to ${ticket.rule} for ${ticket.subject}? No label goes on.` : `Add "${label}" to ${ticket.subject}?`);
      // A Flag's no, however sure, is never approved by itself: appMayApply says so, since there is nothing to file.
      return appMayApply(ticket) && !shut ? "approved" : "user-approval";
    },
    // Only the owner answers. Nate's Dec 7 ruling: anyone else's yes does nothing and says why.
    response: async ({ response }) => {
      const verdict = mayApply(response.principal.principalId, (await linesEnvFresh("LINES_OWNER")).LINES_OWNER);
      return verdict.ok ? { status: "allowed" } : { status: "rejected", reason: verdict.why };
    },
    prompt: ({ input }) => words.get(input.ticketId) ?? `Apply the ticket ${input.ticketId}?`,
  },
  async execute({ ticketId }, ctx) {
    if (byAgent(ctx)) throw new Error(NOT_OVER_MCP);
    const { apply } = await import("@eve-lines/lane");
    const responder = ctx.approval?.responder;
    if (responder) {
      const verdict = mayApply(responder.principalId, (await linesEnvFresh("LINES_OWNER")).LINES_OWNER);
      if (!verdict.ok) throw new Error(verdict.why);
    }
    const actor: Actor = responder
      ? { kind: "person", id: responder.principalId }
      : { kind: "app", id: "lines:signed-line" };
    const ticket = await apply(await theStore(), ticketId, actor, (t) => labelIssue(t, "add-label"));
    return { ticketId: ticket.id, state: ticket.state, appliedBy: ticket.appliedBy };
  },
});
