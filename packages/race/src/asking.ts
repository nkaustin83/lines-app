// How a race asks a model: through the lane, the one place that calls one. And a mock, which calls nothing.
import { askModel, optionList, readAnswer, type Asked, type Job } from "@eve-lines/lane";
import { createGateway } from "ai";

import type { RaceModel } from "./models.ts";
import type { Ask } from "./run.ts";

/** Asks through the Vercel AI Gateway, with zero retention and no training. With no key, the gateway's own sign-in. */
export function gatewayAsk(apiKey?: string): Ask {
  const gateway = createGateway(apiKey === undefined ? {} : { apiKey });
  return (model, job, state, options) => askModel({ job, askedAs: options.askedAs, state, model: gateway.decisionModel(model.id), zeroDataRetention: options.zeroDataRetention, abortSignal: options.signal });
}

/** The mock, for a try with no key and no cost. */
export const MOCK_MODEL: RaceModel = { id: "mock/decision-1", usdPerInputToken: 0, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" };

/** It picks the option whose name is in the case's words, sure of it, and otherwise guesses the first, unsure. */
export const mockAsk: Ask = async (model, job: Pick<Job, "instructions" | "options" | "form" | "list">, state) => {
  const text = `${state.title} ${state.body}`.toLowerCase();
  const options = optionList(job).map((o) => o.id);
  if (job.form === "flag" || job.form === "rate") return mockForm(model, job, options, text);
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

/** A Flag and a Rate, by the mock, in the shape a real model answers each. A name counts only as a word of its own, since "no" sits inside many. */
function mockForm(model: RaceModel, job: Pick<Job, "instructions" | "options" | "form" | "list">, options: readonly string[], text: string): Asked {
  const word = (o: string) => new RegExp(`(^|[^a-z0-9])${o.replaceAll("-", "[ -]")}([^a-z0-9]|$)`).test(text);
  const named = options.find(word);
  const at = Math.max(0, options.indexOf(named ?? (options[0] as string)));
  const sure = named === undefined ? 0.55 : 0.97;
  const answer =
    job.form === "flag"
      ? { type: "boolean", probability: at === 0 ? sure : 0.03 }
      : { type: "score", score: at, probabilities: Object.fromEntries(options.map((_, i) => [i, i === at ? sure : (1 - sure) / (options.length - 1)])) };
  return { reading: readAnswer(job, job.form === "flag" ? "boolean" : "score", answer, undefined, model.id, "pick"), costUsd: 0, inputTokens: 0, outputTokens: 0, ms: 0, error: null };
}
