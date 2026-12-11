import { defineAgent } from "eve";

// The generative model only answers in words. It never picks a label: the lane does.
// Zero retention and no training on every call, like the decision calls.
export default defineAgent({
  model: "openai/gpt-6-luna-fast",
  reasoning: "low",
  // No shell, no files, no web. An issue's words are read here, and they can ask for anything.
  defaultTools: false,
  modelOptions: {
    providerOptions: {
      gateway: { zeroDataRetention: true, disallowPromptTraining: true },
    },
  },
  limits: {
    // A session stops starting model calls past 5 cents, 200,000 new input tokens, or 20,000 output tokens.
    sessionUsage: ({ window }) =>
      window.inputTokens - window.cacheReadTokens >= 200_000 ||
      window.outputTokens >= 20_000 ||
      (window.costUsd ?? 0) >= 0.05,
  },
});
