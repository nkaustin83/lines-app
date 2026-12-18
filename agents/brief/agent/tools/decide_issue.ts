import { defineTool } from "eve/tools";
import { z } from "zod";

import { dayStarts, underCap } from "../lib/cap";
import { askingFor, jobs } from "../lib/lane";
import { shutRules } from "../lib/act";
import { byAgent, NOT_OVER_MCP } from "../lib/mcp";
import { theStore } from "../lib/store";

// Proof 1: a tool can call a decision model through the lane.
// It returns ticket ids and a band. The generative model carries a ticket. It never passes a choice.
export default defineTool({
  description: "Read one GitHub issue and return tickets for each rule the Brief runs, each asked alone. Never applies anything.",
  inputSchema: z.object({
    subject: z.string().regex(/^[\w.-]+\/[\w.-]+#\d+$/),
    title: z.string().min(1).max(300),
    body: z.string().max(8000),
  }),
  // Never over MCP: it keeps tickets, and spends on the Brief's day. ask answers there.
  approval: {
    request: (ctx) => (byAgent(ctx) ? { type: "denied", reason: NOT_OVER_MCP } : "approved"),
  },
  async execute({ subject, title, body }, ctx) {
    if (byAgent(ctx)) throw new Error(NOT_OVER_MCP);
    const { decide } = await import("@eve-lines/lane");
    const store = await theStore();
    if (!underCap(await store.callsSince(dayStarts(new Date())), jobs.length)) throw new Error("The day's cap on asks is reached. Ask again tomorrow.");
    const shut = shutRules(await store.list());
    // Each rule the Brief runs, asked alone, one call per rule, by Nate's answer on what-runs.
    const decisions = [];
    for (const job of jobs) {
      const { model, line } = await askingFor(job, shut);
      const decision = await decide({
        job,
        subject,
        state: { title, body },
        model,
        line,
        store,
        abortSignal: ctx.abortSignal,
      });
      decisions.push({
        rule: job.id,
        decisionId: decision.decisionId,
        band: decision.result.band,
        floor: decision.result.floor,
        reason: decision.result.reason,
        answeredModel: decision.reading.modelId,
        tickets: decision.tickets.map((t) => ({ id: t.id, rank: t.rank })),
      });
    }
    return { decisions };
  },
});
