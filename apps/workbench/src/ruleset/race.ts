// What a race is, to the page: what it would ask, what it cost, what it found, and how its lines read in words. Where one is
// run is given: the hosted workbench's server, or the lab's, which pretends.
import { costNothing } from "../refused.ts";
import type { Converted } from "./convert.ts";
import type { Form, SidedLine } from "./types.ts";

export type RaceModel = { id: string; usdPerInputToken: number; usdPerCall: number; zeroDataRetention: "all" | "some" | "none" };
export type RaceWant = { rule: string; models: readonly string[]; from: "issues" | "taps" | "labels" | "race"; most: number; /** The rule whose race the cases come from, when they come from one. */ of?: string | undefined };
export type RacePlan = { cases: number; /** How much of the closed issues was read, in the server's words. */ read?: string; byOption: Readonly<Record<string, number>>; models: readonly { id: string; calls: number; usd: number }[]; calls: number; estimateUsd: number; capUsd: number; /** Each model left out before any call, and why, in the engine's words. */ dropped?: readonly { id: string; why: string }[]; /** The server's own name for this plan, which a run names to race exactly its cases. */ plan?: string; /** Its type, when it is a Flag or a Rate. */ form?: Form; /** Its options in the rule's own order, lowest level first. */ options?: readonly string[]; /** Of another rule's race, how many cases could not be read again. */ leftOut?: number };
export type RaceLine = SidedLine & { /** What it was measured on: how many cases sit at or above each line. */ evidence?: { aboveCall: { cases: number; right: number }; aboveFile: { cases: number; right: number } | null } };
/** One side of a Flag, from one model: the cases it answered that way, and the lines they propose, or why none. */
export type RacedSide = { cases: number; right: number; rightRate: number | null; lowestRate: number | null; line: RaceLine | null; why: string | null; callWants: number | null; fileWants: number | null };
export type Side = "yes" | "no";
export const SIDES: readonly Side[] = ["yes", "no"];
/** A Rate's wrong answers, by how far and which way. Low is a level under the right one. */
export type Misses = { oneLow: number; oneHigh: number; moreLow: number; moreHigh: number };
/** The other rule whose cases these were, and how the two did on the ones both answered. */
export type SameAs = { rule: string; ranAt: string; left: number; models: readonly { id: string; cases: number; right: number; wasRight: number }[] };
export type RacedModel = { id: string; asked: number; failed: number; right: number; rightRate: number | null; lowestRate: number | null; spentUsd: number; line: RaceLine | null; why: string | null; /** A Flag's two sides. Its own line is null. */ sides?: Readonly<Record<Side, RacedSide>>; /** How many real yeses a sure no would have let past. */ letPast?: number | null; misses?: Misses };
export type Race = { id: string; rule: string; by: string; startedAt: string; endedAt: string | null; why: string | null; /** A race as it goes, numbers only, as the server keeps it. */ progress?: import("./race-track.tsx").RaceProgress | null; /** Why what it found may not be kept, in the server's words. Nothing is signed from one that is not. */ notKept?: string; run: { models: readonly RacedModel[]; spentUsd: number; /** Answers that came with no bill. */ unbilled?: number; capUsd: number; stopped: string | null; cases: Readonly<Record<string, number>>; ranAt?: string; form?: Form; levels?: readonly string[]; /** The answers it is never sure of, at any score. */ askOnly?: readonly string[]; sameAs?: SameAs } | null };
export type RaceLook = { models: readonly RaceModel[]; capUsd: number; mostUsd: number; repo: string | null; taps: boolean; can: boolean; /** Who looks may start one. A member may only read. */ may?: boolean; /** How many cases each rule has labeled by a person, wb-14. */ labeled?: Readonly<Record<string, number>>; /** The owner looks: they alone may list the issues a sure no would let past. */ owner?: boolean; /** Other rules whose race's cases this one could use, and how many. */ others?: readonly { rule: string; cases: number; ranAt: string; /** The models that race was run on. */ models?: readonly string[] }[]; races: readonly Race[] };
export type Refusal = { why: string };
/** A reason, as a sentence that ends. */
export const ends = (why: string): string => (/[.?!]$/.test(why) ? why : `${why}.`);

/** wb-14: what labeling a rule shows: its question and options, the counts so far, and the next closed issues with no label. */
export type LabelLook = { rule: string; form?: Form; question: string; options: readonly { id: string; sentence: string }[]; wayOut: string | null; repo: string; labeled: number; byOption: Readonly<Record<string, number>>; next: readonly { id: string; title: string; body: string }[] };
export type LabelDoor = {
  look(rule: string): Promise<LabelLook | Refusal>;
  /** A label, or null to take one back. */
  label(rule: string, subject: string, option: string | null): Promise<{ labeled: number } | Refusal>;
};

export type RaceDoor = {
  /** With the rule a panel is for, the other races whose cases it could use too. A page watching a race asks with none. */
  look(rule?: string, /** Ends the read, for one that waits no longer. */ signal?: AbortSignal): Promise<RaceLook | Refusal>;
  plan(want: RaceWant): Promise<RacePlan | Refusal>;
  run(want: RaceWant, go: { estimateUsd: number; capUsd: number; typed: string; plan?: string | undefined }): Promise<Race | Refusal>;
  /** `sides` is which sides of a Flag are signed. A Sort and a Rate name none. */
  sign(race: Race, model: string, typed: string, sides?: readonly Side[]): Promise<Converted>;
  /** For the owner alone: the issues whose real yes a sure no would have let past. */
  missed?(race: string, model: string): Promise<{ issues: readonly string[] } | Refusal>;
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
/**
 * What was spent, as sure only where Lines can know it. A call that failed, or came back with no bill, may have cost something, and so may
 * one that was cut off.
 */
export const spentAtLeast = (usd: number): string => (usd > 0 ? `${money(usd)} or more` : "not known");
type Told = { unbilled?: number; models: readonly { failed?: number; refused?: number; unbilled?: number; why?: string | null }[] };
/** How many of a model's failed calls the Gateway said no to, which cost nothing. Where nobody counted them, a race's why names its first call alone. */
export const refusedOf = (m: Told["models"][number]): number => m.refused ?? (costNothing(m.why ?? "") ? 1 : 0);
export const costIsSure = (of: Told): boolean => !of.unbilled && of.models.every((m) => (m.failed ?? 0) <= refusedOf(m) && !m.unbilled);
export const spentWords = (of: Told & { spentUsd: number }): string => (costIsSure(of) ? money(of.spentUsd) : spentAtLeast(of.spentUsd));

const NOT_CALLED = /Nothing was called\.$/;
/** What to say of a race that ended with nothing to show, and whether models may have been called for it. */
export function lostWords(race: Pick<Race, "why" | "progress">): { why: string; called: boolean } {
  const why = race.why ?? "It ended.";
  if (NOT_CALLED.test(why)) return { why, called: false };
  const usd = race.progress?.spentUsd ?? 0;
  return { why: `${why} What it found is not kept. ${usd > 0 ? `It spent ${spentAtLeast(usd)}.` : "What it spent is not known."} Racing again costs again.`, called: true };
}
export const percent = (rate: number | null): string => (rate === null ? "none" : `${Math.floor(rate * 100)}%`);
const all = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/**
 * How the other rule's answers were read, in one sentence, or null where they were read as they are. Its right rate here is by this reading,
 * so it may not be the rate its own lines were signed on.
 */
export function readAsWords(rule: string, read: Readonly<Record<string, string>> | undefined, form: Form | undefined): string | null {
  const pairs = Object.entries(read ?? {});
  if (!pairs.length) return null;
  const to = (answer: string) => pairs.filter(([, t]) => t === answer).map(([from]) => from);
  const is = (answer: string) => `${all(to(answer))} ${to(answer).length === 1 ? "is" : "are"} ${answer}`;
  if (form === "flag") return `${rule}'s answers are read as yes or no here: ${to("yes").length ? `${is("yes")}${to("no").length ? `, ${to("no").length === 1 ? is("no") : "the rest are no"}` : ""}` : is("no")}.`;
  return `${rule}'s answers are read as this rule's here: ${[...new Set(pairs.map(([, t]) => t))].map(is).join(", ")}.`;
}

/** The lines a raced model proposes: one, or one for each side of a Flag that has them, yes first. */
export const linesOfModel = (m: Pick<RacedModel, "line" | "sides">): readonly RaceLine[] => (m.sides ? SIDES.flatMap((s) => (m.sides?.[s].line ? [{ ...m.sides[s].line, answer: s }] : [])) : m.line ? [m.line] : []);

/** Whether a box that asks for a yes holds one: in any letters, with any space around it. */
export const saysYes = (typed: string): boolean => typed.trim().toLowerCase() === "yes";

/** The models, those the other rule was measured on first: only they can be set side by side with it. The rest stay in their order. */
export const measuredFirst = <M extends { id: string }>(models: readonly M[], measured: readonly string[] | undefined): readonly M[] => [...models.filter((m) => measured?.includes(m.id)), ...models.filter((m) => !measured?.includes(m.id))];

/**
 * What a rule's report says of the answers it is never sure of, as its form does, or null where there are none. Its way out is left out,
 * since picking that already hands the case to a person.
 */
export function neverSure(never: readonly string[] | undefined, wayOut: string | null, { mine, asked }: { /** The owner reads it, whom alone the Brief asks. */ mine: boolean; asked: boolean }): string | null {
  const ids = (never ?? []).filter((id) => id !== wayOut);
  if (!ids.length) return null;
  return asked ? `It is never sure of ${all(ids)}, at any score. At most, it answers ${all(ids)} as likely.` : `${all(ids)} only ${ids.length === 1 ? "asks" : "ask"} ${mine ? "you" : "the owner"}, at any score: it never files ${ids.length === 1 ? "it" : "them"} by itself.`;
}

/** A cap to begin with: the admin's own when the race fits well under it, and otherwise room for what it may really cost. */
export const capToBegin = ({ estimateUsd, capUsd }: Pick<RacePlan, "estimateUsd" | "capUsd">): number => (estimateUsd * 2 <= capUsd ? capUsd : Math.ceil(estimateUsd * 200) / 100);

/** A typed amount of dollars, or null. */
export function dollars(typed: string): number | null {
  const t = typed.trim().replace(/^\$/, "");
  return /^\d{0,3}(\.\d{1,4})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
}

/** The model whose lines a person would sign first: of those a race found lines for, the one right most often. */
export const bestToSign = <M extends Pick<RacedModel, "line" | "sides" | "rightRate">>(models: readonly M[]): M | null => models.filter((m) => linesOfModel(m).length).sort((a, b) => (b.rightRate ?? 0) - (a.rightRate ?? 0))[0] ?? null;
/** The newest race of a rule that found something. */
export const lastOf = (races: readonly Race[], rule: string): Race | null => races.find((r) => r.rule === rule && r.run !== null) ?? null;
/** A race of a rule that is going now, that a page can show. */
export const goingOf = (races: readonly Race[], rule: string): Race | null => races.find((r) => r.rule === rule && r.endedAt === null) ?? null;
/** Whether opening a rule's race has one to show: going, or the newest that found something. */
export const opensOn = (races: readonly Race[], rule: string): boolean => Boolean(goingOf(races, rule)?.progress) || lastOf(races, rule) !== null;
