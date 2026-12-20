import { defineTool } from "eve/tools";
import { z } from "zod";

import { keepAsk, mayAsk } from "../../../../apps/workbench/server/asks.ts";
import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { shutFor } from "../lib/act";
import { askRules } from "../lib/ask-rules";
import { type Asks, oneAsk } from "../lib/asks";
import { askingFor } from "../lib/lane";
import { askDescription, askerOf, askRule, byAgent, notOn, ONLY_OVER_MCP } from "../lib/mcp";
import { thePool, theStore } from "../lib/store";
import { whyNotReal } from "../lib/where";

const ids = askRules.map((r) => r.job.id);
const asks: Asks = { may: async (who) => await mayAsk(thePool(), who), keep: async (who, row) => await keepAsk(thePool(), who, row) };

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
    const who = askerOf(ctx);
    if (who === null) throw new Error(ONLY_OVER_MCP);
    const found = askRules.find((r) => r.job.id === rule);
    return await oneAsk(who, rule, found?.job.id ?? null, asks, async (ended) => {
      if (found === undefined) {
        ended({ model: null, outcome: "not on", costUsd: 0 });
        return notOn(rule, ids);
      }
      // A real model is asked in the production deployment alone, as the race and the chat are. A preview, whose address the same
      // sign-in may reach, spends nothing. LINES_DECISION_MODEL is for tests: a mock, or none.
      if (whyNotReal(process.env) !== null && settingOf(process.env, "LINES_DECISION_MODEL") === undefined) return await askRule(found.job, { title, body }, { model: null, line: null }, undefined, ended);
      // A file line the undo guard shut asks again here too, as in the Brief. Only this rule's last filings are read for it.
      const shut = await shutFor(found.job.id, await theStore());
      return await askRule(found.job, { title, body }, await askingFor(found.job, shut), ctx.abortSignal, ended);
    });
  },
});
