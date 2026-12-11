import { defineAgent } from "eve";

// The workbench's drafting agent, wb-eve. Nate's words, Dec 8: "It runs on my machine only. The hosted page has no route
// that starts a model call. Its draft must parse as rule.json's frozen shape. Every call goes through the gateway with zero
// retention and no training, with a usage cap like the Brief's agent."
//
// The Brief's model and settings, agents/brief/agent/agent.ts. A draft is a proposal at build time: it never runs, and
// only Nate accepts. The agent has no tools: it reads the ask and answers with a draft, nothing else.
export default defineAgent({
  model: "openai/gpt-6-luna-fast",
  reasoning: "low",
  defaultTools: false,
  modelOptions: {
    providerOptions: {
      gateway: { zeroDataRetention: true, disallowPromptTraining: true },
    },
  },
  limits: {
    // The Brief's cap: a session stops starting model calls past 5 cents, 200,000 new input tokens, or 20,000 output tokens.
    sessionUsage: ({ window }) =>
      window.inputTokens - window.cacheReadTokens >= 200_000 ||
      window.outputTokens >= 20_000 ||
      (window.costUsd ?? 0) >= 0.05,
  },
});
