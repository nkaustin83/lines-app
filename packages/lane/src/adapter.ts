import { optionList } from "@eve-lines/shapes";

import type { AskedAs, Job, Reading } from "./types.ts";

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
 * A share taken from another, such as one less it, as the number it is meant to be. In floating point 1 - 0.07 is
 * 0.9299999999999999, just under a line at 0.93 it should meet. Nine places mends that for any model, and lifts none over
 * a line it did not reach, as rounding to two would.
 */
export const share = (x: number): number => Math.round(x * 1e9) / 1e9;

/**
 * A Flag's reading, from how likely yes is. The side that is likelier answered, with its own likelihood, and yes at exactly
 * half: the orchestrator's call, Dec 18. 0.36 for yes is a no at 0.64, and is said that way everywhere.
 */
function flagReading(yes: number | null, confidence: number | null, modelId: string | null): Reading {
  if (yes === null) return { pick: null, probability: null, confidence, ranked: [], probabilities: {}, modelId };
  const probabilities = { yes, no: share(1 - yes) };
  const ranked = yes >= 0.5 ? (["yes", "no"] as const) : (["no", "yes"] as const);
  return { pick: ranked[0], probability: probabilities[ranked[0]], confidence, ranked, probabilities, modelId };
}

const within = (p: unknown): number | null => (typeof p === "number" && p >= 0 && p <= 1 ? p : null);

/** A yes or no. TypeSafe sends no confidence with one, which is no missing number. */
export function readBoolean(answer: unknown, providerMetadata: unknown, modelId: string | null, questionId: string): Reading {
  return flagReading(field(answer, "type") === "boolean" ? within(field(answer, "probability")) : null, vendorConfidence(providerMetadata, questionId, 1), modelId);
}

/**
 * A level on a scale: the likeliest level, and how likely it is. A tie goes to the lower one. With a place and no
 * probability for each level, the probability is missing, so the rule keeps its floor: a place alone never files.
 */
export function readScore(answer: unknown, levels: readonly string[], providerMetadata: unknown, modelId: string | null, questionId: string): Reading {
  const score = field(answer, "type") === "score" ? field(answer, "score") : undefined;
  const place = typeof score === "number" && Number.isFinite(score) ? score : null;
  const given = levels.flatMap((id, i) => {
    const p = field(answer, "type") === "score" ? within(field(field(answer, "probabilities"), String(i))) : null;
    return p === null ? [] : [[id, p] as const];
  });
  const confidence = vendorConfidence(providerMetadata, questionId, given.length);
  if (given.length !== levels.length) return { pick: null, probability: null, confidence, ranked: [], probabilities: {}, place, modelId };
  const ranked = [...given].sort((a, b) => b[1] - a[1]);
  const [pick, probability] = ranked[0] as readonly [string, number];
  return { pick, probability, confidence, ranked: ranked.map(([id]) => id), probabilities: Object.fromEntries(given), place, modelId };
}

/** Any rule's answer, however it was asked. A Flag asked as a choice of yes and no is read as a Flag all the same. */
export function readAnswer(job: Pick<Job, "options" | "form" | "list">, askedAs: AskedAs, answer: unknown, providerMetadata: unknown, modelId: string | null, questionId: string): Reading {
  if (askedAs === "boolean") return readBoolean(answer, providerMetadata, modelId, questionId);
  if (askedAs === "score") return readScore(answer, optionList(job).map((o) => o.id), providerMetadata, modelId, questionId);
  const reading = readChoice(answer as ChoiceAnswer | undefined, providerMetadata, modelId, questionId);
  return job.form === "flag" && reading.pick !== null ? flagReading(within(reading.probabilities["yes"]), reading.confidence, modelId) : reading;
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
