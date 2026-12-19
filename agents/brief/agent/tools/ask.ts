import { defineTool } from "eve/tools";
import { z } from "zod";

import { shutFor } from "../lib/act";
import { askRules } from "../lib/ask-rules";
import { askingFor } from "../lib/lane";
import { askDescription, askRule, byAgent, notOn, ONLY_OVER_MCP } from "../lib/mcp";
import { theStore } from "../lib/store";
import { whyNotReal } from "../lib/where";

const ids = askRules.map((r) => r.job.id);

export default defineTool({
  // With no price here: the MCP channel puts the prices in when it is asked for the tool list, lib/ask-rules.ts.
  description: askDescription(askRules, new Map()),
  inputSchema: z.strictObject({
    rule: z.string().trim().min(1).max(200).describe("The rule's name, as the description lists it."),
    title: z.string().trim().min(1).max(300).describe("The issue's title, as written."),
    body: z.string().max(8000).default("").describe("The issue's body, as written. It may be empty."),
  }),
  approval: {
    request: (ctx) => (byAgent(ctx) ? "approved" : { type: "denied", reason: ONLY_OVER_MCP }),
  },
  async execute({ rule, title, body }, ctx) {
    if (!byAgent(ctx)) throw new Error(ONLY_OVER_MCP);
    const found = askRules.find((r) => r.job.id === rule);
    if (found === undefined) return notOn(rule, ids);
    // A real model is asked in the production deployment alone, as the race and the chat are. A preview, whose address the same
    // sign-in may reach, spends nothing. LINES_DECISION_MODEL is for tests: a mock, or none.
    if (whyNotReal(process.env) !== null && process.env.LINES_DECISION_MODEL === undefined) return await askRule(found.job, { title, body }, { model: null, line: null });
    // A file line the undo guard shut asks again here too, as in the Brief. Only this rule's last filings are read for it.
    const shut = await shutFor(found.job.id, await theStore());
    return await askRule(found.job, { title, body }, await askingFor(found.job, shut), ctx.abortSignal);
  },
});
