import type { Reading } from "./types.ts";

/** The answer shapes `experimental_decide` can return for a choice question. */
type ChoiceAnswer =
  | { type: "choice"; choice: string; probabilities?: Record<string, number> }
  | { type: "refusal" }
  | { type: string };

/**
 * One adapter. It reads any vendor's choice answer into a pick, its
 * probability, and its confidence. No job file reads a vendor field.
 *
 * - No distribution: the probability is missing. Never default to 1.
 * - A refusal: every number is missing.
 * - A language-model fallback sends a confidence of zero and an empty list.
 *   That zero means missing, so it reads as null.
 */
export function readChoice(
  answer: ChoiceAnswer | undefined,
  providerMetadata: unknown,
  modelId: string | null,
  questionId: string,
): Reading {
  const missing: Reading = { pick: null, probability: null, confidence: null, ranked: [], probabilities: {}, modelId };
  if (answer === undefined || answer.type !== "choice" || !("choice" in answer)) return missing;

  const probabilities = "probabilities" in answer ? answer.probabilities : undefined;
  const entries = probabilities ? Object.entries(probabilities) : [];
  const finite = entries.filter(([, p]) => typeof p === "number" && Number.isFinite(p));
  const ranked = [...finite].sort((a, b) => b[1] - a[1]).map(([option]) => option);
  const probability = probabilities?.[answer.choice];

  return {
    pick: answer.choice,
    probability: typeof probability === "number" && Number.isFinite(probability) ? probability : null,
    confidence: vendorConfidence(providerMetadata, questionId, entries.length),
    ranked,
    probabilities: Object.fromEntries(finite),
    modelId,
  };
}

/**
 * Confidence sits in each vendor's own metadata and can be missing. Each is a map from question id to a number, under
 * the vendor's own name. Read live, and pinned in `test/fixtures/decision-shapes.json`:
 * - typesafe-ai/jev-1.14.0, Dec 7: `{ typesafe: { confidence: { pick: 1 } } }`
 * - openai/gpt-6-luna-decisions and google/gemini-decision-1, Dec 8, by the probe: `openai.confidence` and `google.confidence`.
 */
const VENDORS = ["typesafe", "openai", "google"] as const;

function vendorConfidence(providerMetadata: unknown, questionId: string, distributionSize: number): number | null {
  let value: unknown = null;
  for (const vendor of VENDORS) {
    const found = field(field(field(providerMetadata, vendor), "confidence"), questionId);
    if (found !== undefined && found !== null) {
      value = found;
      break;
    }
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  // A language-model fallback: zero confidence and no distribution. Read as missing.
  if (value === 0 && distributionSize === 0) return null;
  return value;
}

/**
 * The cost of one call in US dollars, as the gateway reports it. Null when absent.
 * Read live on Dec 7: `gateway.cost` is a decimal string, such as "0.000017346".
 */
export function readCost(providerMetadata: unknown): number | null {
  const cost = field(field(providerMetadata, "gateway"), "cost");
  const value = typeof cost === "string" ? Number(cost) : cost;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function field(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}
