// The one call to a model that answers in words: the chat's, which helps a person draft a rule. Build time only. It has no
// tools, it picks no option of a rule, and nothing it says reaches a card or runs. Like askModel, it never throws: a failure
// comes back by its name and status only, since a message can quote what was sent.
import { generateText, jsonSchema, type LanguageModel, NoObjectGeneratedError, Output } from "ai";

import { readCost } from "./adapter.ts";

export interface Worded {
  /** What it answered, in the schema's shape, or null when it did not. A caller checks it. */
  readonly value: unknown;
  /** US dollars, as the gateway bills it. Null when it does not say, or the call failed. */
  readonly costUsd: number | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly ms: number;
  /** Null when a model answered. */
  readonly error: string | null;
}

export async function askWords({
  model,
  instructions,
  messages,
  schema,
  maxOutputTokens,
  abortSignal,
}: {
  readonly model: LanguageModel;
  readonly instructions: string;
  readonly messages: readonly { readonly role: "user" | "assistant"; readonly content: string }[];
  /** The answer's shape, as JSON Schema. */
  readonly schema: object;
  readonly maxOutputTokens: number;
  readonly abortSignal?: AbortSignal | undefined;
}): Promise<Worded> {
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  try {
    const result = await generateText({
      model,
      instructions,
      messages: messages.map((m) => ({ ...m })),
      output: Output.object({ schema: jsonSchema(schema as never) }),
      reasoning: "low",
      maxOutputTokens,
      // Once, so one ask is billed once.
      maxRetries: 0,
      providerOptions: { gateway: { zeroDataRetention: true, disallowPromptTraining: true } },
      abortSignal,
    });
    return { value: result.output, costUsd: readCost(result.providerMetadata), inputTokens: result.usage.inputTokens ?? null, outputTokens: result.usage.outputTokens ?? null, ms: ms(), error: null };
  } catch (error) {
    // It answered, out of shape, so it was billed: what it used says about how much.
    const usage = NoObjectGeneratedError.isInstance(error) ? error.usage : undefined;
    const status = (error as { statusCode?: unknown } | null)?.statusCode;
    const name = error instanceof Error ? error.name : "unknown";
    return { value: null, costUsd: null, inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null, ms: ms(), error: typeof status === "number" ? `${name} ${status}` : name };
  }
}
