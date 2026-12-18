// How a race asks a model: through the lane, the one place that calls one. And a mock, which calls nothing.
import { askModel, type Asked, type Job } from "@eve-lines/lane";
import { createGateway } from "ai";

import type { RaceModel } from "./models.ts";
import type { Ask } from "./run.ts";

/** Asks through the Vercel AI Gateway, with zero retention and no training. With no key, the gateway's own sign-in. */
export function gatewayAsk(apiKey?: string): Ask {
  const gateway = createGateway(apiKey === undefined ? {} : { apiKey });
  return (model, job, state, options) => askModel({ job, state, model: gateway.decisionModel(model.id), zeroDataRetention: options.zeroDataRetention, abortSignal: options.signal });
}

/** The mock, for a try with no key and no cost. */
export const MOCK_MODEL: RaceModel = { id: "mock/decision-1", usdPerInputToken: 0, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" };

/** It picks the option whose name is in the case's words, sure of it, and otherwise guesses the first, unsure. */
export const mockAsk: Ask = async (model, job: Pick<Job, "instructions" | "options">, state) => {
  const text = `${state.title} ${state.body}`.toLowerCase();
  const options = Object.keys(job.options);
  const named = options.find((o) => text.includes(o.replaceAll("-", " ")) || text.includes(o));
  const pick = named ?? options[0] ?? null;
  const probability = named ? 0.97 : 0.55;
  const asked: Asked = {
    reading: { pick, probability, confidence: null, ranked: options, probabilities: Object.fromEntries(options.map((o) => [o, o === pick ? probability : (1 - probability) / Math.max(1, options.length - 1)])), modelId: model.id },
    costUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    ms: 0,
    error: null,
  };
  return asked;
};
