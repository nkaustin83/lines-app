// The decision models the gateway lists, what each costs, and whether it keeps what it is sent. The list is public: reading
// it needs no key and sends nothing of anyone's.
import { WAYS, type AskedAs, type Form } from "@eve-lines/shapes";

import type { CaseFile } from "./cases.ts";

export interface RaceModel {
  readonly id: string;
  readonly usdPerInputToken: number;
  /** What each call costs besides, for a model priced by the call. */
  readonly usdPerCall: number;
  /** all: wherever it runs, nothing is kept. some: the gateway sends it only where nothing is kept. none: it keeps. */
  readonly zeroDataRetention: "all" | "some" | "none";
  /**
   * Whether a provider of it agrees not to train on what it is sent. all or some: the gateway sends it only where none
   * trains. none: no provider agrees, so it cannot race, since Lines asks that of every call. Unsaid: the list does not say,
   * and the race goes on, with the gateway as the guard.
   */
  readonly noTraining?: "all" | "some" | "none" | undefined;
}

/**
 * The models known not to answer a yes or no, or a scale, with a probability for each answer, and which ways they do
 * answer. The gateway's list does not say. None today: on Dec 18, 2026, scripts/probe-forms.mjs asked the eleven it lists as
 * keeping nothing wherever they run, and each answered both. A model not here is asked a rule's own way.
 */
export const ANSWERS_ONLY: Readonly<Record<string, readonly AskedAs[]>> = {};

/**
 * How a race asks one model a rule: the rule's own way, or as a choice where the model is known not to answer it. Settled
 * before the race states its cost, and kept in each line's evidence, so the rule is asked that same way when it runs. By
 * Nate's order of Dec 18, item 2, and the orchestrator's call g.
 */
export const wayFor = (form: Form, model: string, only: typeof ANSWERS_ONLY = ANSWERS_ONLY): AskedAs =>
  WAYS[form].find((way) => !Object.hasOwn(only, model) || only[model]?.includes(way)) ?? "choice";

const number = (value: unknown) => (typeof value === "string" || typeof value === "number" ? Number(value) : 0) || 0;

/** The gateway's decision models. */
export async function listModels(send: typeof fetch = fetch): Promise<RaceModel[]> {
  let body: { data?: { id: string; type: string; pricing?: Record<string, unknown>; zdr?: string; no_training?: string }[] };
  try {
    const response = await send("https://ai-gateway.vercel.sh/v1/models", { redirect: "error" });
    if (!response.ok) throw new Error(String(response.status));
    body = (await response.json()) as typeof body;
  } catch {
    throw new Error("The gateway's list of models could not be read.");
  }
  return (body.data ?? [])
    .filter((m) => m.type === "evaluation")
    .map((m): RaceModel => ({
      id: m.id,
      usdPerInputToken: number(m.pricing?.input),
      usdPerCall: number(m.pricing?.request),
      // Anything it does not say in these words is read as keeping.
      zeroDataRetention: m.zdr === "all" || m.zdr === "some" ? m.zdr : "none",
      // Training as the list says it. Unsaid is left unsaid, and goes on: every call still asks that nothing is trained
      // on, so the gateway refuses one with no provider that agrees. Only a list that says none drops a model first.
      noTraining: m.no_training === "all" || m.no_training === "some" || m.no_training === "none" ? m.no_training : undefined,
    }));
}

/**
 * Why a model cannot race at all, or null. Nate's rule: no training on any call, an exception's included, ruled again
 * Dec 17 as dec17-laya-training. A model the gateway lists with no provider that agrees is dropped before any call.
 */
export function trains(model: RaceModel): string | null {
  if (model.noTraining !== "none") return null;
  return `${model.id} can't race: Lines asks every model not to train on what it is sent, and the Gateway lists no provider for ${model.id} that agrees. Pick another model.`;
}

/**
 * Why a model may not be raced, or null. Nate's rule: zero retention on every call. A model without it runs only by an
 * exception the owner signed, kept with the rule's lines, and only on cases marked public or made up.
 */
export function mayRace(model: RaceModel, from: CaseFile["from"], exceptions: readonly string[]): string | null {
  if (model.zeroDataRetention !== "none") return null;
  if (!exceptions.includes(model.id)) return `${model.id} keeps what it is sent. It runs only by an exception you make for this rule, kept with its lines, and only on public or made-up cases. From a terminal: lines except <rule> --model ${model.id}.`;
  if (from === "private") return `${model.id} keeps what it is sent, so it may read only public or made-up cases, and these are private.`;
  return null;
}
