// What a race is, to the page: what it would ask, what it cost, what it found, and how its lines read in words. Where one is
// run is given: the hosted workbench's server, or the lab's, which pretends.
import type { Converted } from "./convert.ts";

export type RaceModel = { id: string; usdPerInputToken: number; usdPerCall: number; zeroDataRetention: "all" | "some" | "none" };
export type RaceWant = { rule: string; models: readonly string[]; from: "issues" | "taps" | "labels"; most: number };
export type RacePlan = { cases: number; byOption: Readonly<Record<string, number>>; models: readonly { id: string; calls: number; usd: number }[]; calls: number; estimateUsd: number; capUsd: number; /** Each model left out before any call, and why, in the engine's words. */ dropped?: readonly { id: string; why: string }[]; /** The server's own name for this plan, which a run names to race exactly its cases. */ plan?: string };
export type RaceLine = { call: number; file: number | null };
export type RacedModel = { id: string; asked: number; failed: number; right: number; rightRate: number | null; lowestRate: number | null; spentUsd: number; line: RaceLine | null; why: string | null };
export type Race = { id: string; rule: string; by: string; startedAt: string; endedAt: string | null; why: string | null; /** A race as it goes, numbers only, as the server keeps it. */ progress?: import("./race-track.tsx").RaceProgress | null; run: { models: readonly RacedModel[]; spentUsd: number; capUsd: number; stopped: string | null; cases: Readonly<Record<string, number>> } | null };
export type RaceLook = { models: readonly RaceModel[]; capUsd: number; mostUsd: number; repo: string | null; taps: boolean; can: boolean; /** Who looks may start one. A member may only read. */ may?: boolean; /** How many cases each rule has labeled by a person, wb-14. */ labeled?: Readonly<Record<string, number>>; races: readonly Race[] };
export type Refusal = { why: string };

/** wb-14: what labeling a rule shows: its question and options, the counts so far, and the next closed issues with no label. */
export type LabelLook = { rule: string; question: string; options: readonly { id: string; sentence: string }[]; wayOut: string | null; repo: string; labeled: number; byOption: Readonly<Record<string, number>>; next: readonly { id: string; title: string; body: string }[] };
export type LabelDoor = {
  look(rule: string): Promise<LabelLook | Refusal>;
  /** A label, or null to take one back. */
  label(rule: string, subject: string, option: string | null): Promise<{ labeled: number } | Refusal>;
};

export type RaceDoor = {
  look(): Promise<RaceLook | Refusal>;
  plan(want: RaceWant): Promise<RacePlan | Refusal>;
  run(want: RaceWant, go: { estimateUsd: number; capUsd: number; typed: string; plan?: string | undefined }): Promise<Race | Refusal>;
  sign(race: Race, model: string, typed: string): Promise<Converted>;
};

/** Money, in the words a person says it in. */
export function money(usd: number): string {
  if (usd === 0) return "nothing";
  if (usd < 0.0001) return "under a hundredth of a cent";
  if (usd < 1) {
    const cents = usd * 100;
    const n = Number(cents < 1 ? cents.toPrecision(2) : cents.toFixed(1));
    return `${n} ${n === 1 ? "cent" : "cents"}`;
  }
  return `$${usd.toFixed(2)}`;
}
export const percent = (rate: number | null): string => (rate === null ? "none" : `${Math.floor(rate * 100)}%`);
const score = (n: number): string => String(Number(n.toFixed(3)));

/** What two lines come to, said plainly. */
export function linesInWords({ call, file }: RaceLine): string {
  const asks = `Below ${score(call)}, it asks you.`;
  return file === null ? `${asks} From ${score(call)} up, it suggests an answer, and you decide. It never files by itself.` : `${asks} From ${score(call)} up, it suggests an answer. From ${score(file)} up, it files by itself, and you can undo it.`;
}

/** A cap to begin with: the admin's own when the race fits well under it, and otherwise room for what it may really cost. */
export const capToBegin = ({ estimateUsd, capUsd }: Pick<RacePlan, "estimateUsd" | "capUsd">): number => (estimateUsd * 2 <= capUsd ? capUsd : Math.ceil(estimateUsd * 200) / 100);

/** A typed amount of dollars, or null. */
export function dollars(typed: string): number | null {
  const t = typed.trim().replace(/^\$/, "");
  return /^\d{0,3}(\.\d{1,4})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
}

/** The newest race of a rule that found something. */
export const lastOf = (races: readonly Race[], rule: string): Race | null => races.find((r) => r.rule === rule && r.run !== null) ?? null;
