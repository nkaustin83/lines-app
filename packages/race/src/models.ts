// The decision models the gateway lists, what each costs, and whether it keeps what it is sent. The list is public: reading
// it needs no key and sends nothing of anyone's.
import type { CaseFile } from "./cases.ts";

export interface RaceModel {
  readonly id: string;
  readonly usdPerInputToken: number;
  /** What each call costs besides, for a model priced by the call. */
  readonly usdPerCall: number;
  /** all: wherever it runs, nothing is kept. some: the gateway sends it only where nothing is kept. none: it keeps. */
  readonly zeroDataRetention: "all" | "some" | "none";
}

const number = (value: unknown) => (typeof value === "string" || typeof value === "number" ? Number(value) : 0) || 0;

/** The gateway's decision models. */
export async function listModels(send: typeof fetch = fetch): Promise<RaceModel[]> {
  let body: { data?: { id: string; type: string; pricing?: Record<string, unknown>; zdr?: string }[] };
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
    }));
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
