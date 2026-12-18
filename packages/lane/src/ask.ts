// The one call to a decision model. The lane's decide makes it when the Brief runs, and a race makes it to measure. It
// never throws: a failure comes back by its name and status only, since a message can quote what was sent.
import { experimental_decide, RetryError, type Experimental_DecisionModel as DecisionModel, type Experimental_DecisionState as DecisionState } from "ai";

import { readChoice, readCost } from "./adapter.ts";
import type { Job, Reading } from "./types.ts";

export const NO_READING: Reading = { pick: null, probability: null, confidence: null, ranked: [], probabilities: {}, modelId: null };

export interface Asked {
  readonly reading: Reading;
  /** US dollars, as the gateway bills it. Null when it does not say, or the call failed. */
  readonly costUsd: number | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly ms: number;
  /** Null when a model answered. */
  readonly error: string | null;
}

export async function askModel({
  job,
  state,
  model,
  zeroDataRetention,
  abortSignal,
}: {
  readonly job: Pick<Job, "instructions" | "options">;
  readonly state: DecisionState;
  readonly model: DecisionModel;
  readonly zeroDataRetention: boolean;
  readonly abortSignal?: AbortSignal | undefined;
}): Promise<Asked> {
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  try {
    const result = await experimental_decide({
      model,
      state,
      questions: {
        pick: { type: "choice", instructions: job.instructions, criteria: { ...job.options } },
      },
      providerOptions: {
        gateway: { zeroDataRetention, disallowPromptTraining: true },
      },
      maxRetries: 1,
      abortSignal,
    });
    return {
      reading: readChoice(result.answers.pick, result.providerMetadata, result.response.modelId ?? null, "pick"),
      costUsd: readCost(result.providerMetadata),
      inputTokens: result.usage.inputTokens ?? null,
      outputTokens: result.usage.outputTokens ?? null,
      ms: ms(),
      error: null,
    };
  } catch (error) {
    return { reading: NO_READING, costUsd: null, inputTokens: null, outputTokens: null, ms: ms(), error: errorLabel(error) };
  }
}

/**
 * A failure by its name and status alone, never its message, which can quote what was sent. A call tried again fails as
 * a RetryError, which has no status of its own: it takes its last try's, so a rate limit, 429, reads as one.
 */
export function errorLabel(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const last = RetryError.isInstance(error) ? error.lastError : error;
  const status = (last as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" ? `${error.name} ${status}` : error.name;
}
