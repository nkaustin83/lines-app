// How the Brief acts on a signed line, apart from eve, so a test can hold it.
import { fileLineShut, shutFileLines, UNDO_GUARD, type FlagLines, type Line, type Store, type Ticket } from "@eve-lines/lane";

import { briefReopened } from "./brief-rules.generated.ts";

/**
 * The undo guard, wired Dec 10. Nate's Dec 7 ruling: a file line closes by itself when Undo gets too common, 3 undos
 * in the last 20, and only he reopens it. The lane counts them: shutFileLines. Set this to false and no file line
 * files at all.
 */
export const UNDO_GUARD_BUILT = true;

/** The rules whose file line the guard has shut. Only Nate reopens one, and the count starts again at the time he did. */
export function shutRules(tickets: readonly Ticket[], reopened: Readonly<Record<string, string>> = briefReopened): ReadonlySet<string> {
  return new Set(shutFileLines(tickets, reopened));
}

/**
 * The same for one rule alone, from no more of the store than it takes: that rule's last 20 filings by the app since its
 * reopen. The guard counts them itself, so the answer is the one shutRules gives for that rule from every ticket.
 */
export async function shutFor(rule: string, store: Pick<Store, "lastFilings">, reopened: Readonly<Record<string, string>> = briefReopened): Promise<ReadonlySet<string>> {
  return shutRules(await store.lastFilings(rule, { since: reopened[rule] }), reopened);
}

/**
 * Of the app's last 20 filings for each rule, how many were taken back, read as the guard reads them: what Lines filed by
 * itself, since the owner last reopened the rule. A card says it, so the owner sees the count before it shuts.
 */
export function undosCounted(tickets: readonly Ticket[], reopened: Readonly<Record<string, string>> = briefReopened): ReadonlyMap<string, number> {
  const filed = new Map<string, Ticket[]>();
  for (const t of tickets) {
    if ((t.state !== "applied" && t.state !== "undone") || !t.appliedBy?.startsWith("lines:")) continue;
    const since = reopened[t.rule];
    if (since !== undefined && Date.parse(t.appliedAt ?? "") <= Date.parse(since)) continue;
    filed.set(t.rule, [...(filed.get(t.rule) ?? []), t]);
  }
  const at = (t: Ticket) => Date.parse(t.appliedAt ?? "");
  return new Map([...filed].map(([rule, of]) => [rule, of.toSorted((a, b) => at(a) - at(b)).slice(-UNDO_GUARD.last).filter((t) => t.state === "undone").length]));
}

/**
 * A signed line as the Brief acts on it. With its file line shut, it acts as a call line: it marks the pick likely, and asks.
 * A Flag's yes side alone shuts: a sure no files nothing, so there is no undo of one to count.
 */
export function asActed<T extends Line | FlagLines>(line: T, shut: ReadonlySet<string>): T {
  return UNDO_GUARD_BUILT && !shut.has(line.job) ? line : fileLineShut(line);
}
