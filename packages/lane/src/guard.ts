// The undo guard. Nate's ruling, Dec 7: a file line closes by itself when Undo gets too common, 3 undos in the last 20,
// and only he reopens it. Planning's word, Dec 10, on the runs lane's ask: "A function from the store's tickets to the
// rules whose file line is shut, planted at 3 undos in the last 20. Runs flips act.ts after."
//
// A Flag's file line the guard shuts is the yes side's. A sure no does nothing, so there is no undo of one to count, and its
// line stays as the owner signed it.
import { doesNothing } from "@eve-lines/shapes";

import { isFlagLines } from "./band.ts";
import type { FlagLines, Line, Ticket } from "./types.ts";

/** How many of the app's last filings the guard reads, and how many undone among them shut the file line. */
export const UNDO_GUARD = { last: 20, undos: 3 } as const;

/** Who filed it: the app files as an actor whose id starts lines:, as the morning Brief does. A person never counts. */
const filedByApp = (t: Ticket) => !doesNothing(t) && (t.state === "applied" || t.state === "undone") && typeof t.appliedBy === "string" && t.appliedBy.startsWith("lines:");

/**
 * The app's newest filings of one rule, oldest first, out of these tickets: what shutFileLines counts for it. Of two filed at
 * the same time, the one written later is the newer. PostgresStore asks its database the same thing.
 */
export function lastFilings(tickets: readonly Ticket[], rule: string, { since, last = UNDO_GUARD.last }: { readonly since?: string | undefined; readonly last?: number | undefined } = {}): Ticket[] {
  const after = since === undefined ? Number.NaN : Date.parse(since);
  const at = (t: Ticket) => Date.parse(t.appliedAt ?? "");
  const filed = tickets.filter((t) => t.rule === rule && filedByApp(t) && !(at(t) <= after)).sort((a, b) => at(a) - at(b));
  return filed.slice(Math.max(0, filed.length - last));
}

/** A rule's line with its file line shut: it still suggests, and files nothing. A Flag's yes side alone. */
export function fileLineShut<T extends Line | FlagLines>(line: T): T {
  if (isFlagLines(line)) return line.yes === null ? line : { ...line, yes: { ...line.yes, file: null } };
  return { ...line, file: null };
}

/**
 * The rules whose file line is shut: of the app's last 20 filings for a rule, 3 or more were undone. `reopened` holds,
 * for a rule Nate reopened, the time he did: only filings after it count, so his reopen stands until Undo gets too
 * common again.
 */
export function shutFileLines(tickets: readonly Ticket[], reopened: Readonly<Record<string, string>> = {}): string[] {
  const byRule = new Map<string, Ticket[]>();
  for (const t of tickets.filter(filedByApp)) {
    const since = reopened[t.rule];
    if (since !== undefined && Date.parse(t.appliedAt ?? "") <= Date.parse(since)) continue;
    byRule.set(t.rule, [...(byRule.get(t.rule) ?? []), t]);
  }
  const shut: string[] = [];
  for (const [rule, filed] of byRule) {
    const last = [...filed].sort((a, b) => Date.parse(a.appliedAt ?? "") - Date.parse(b.appliedAt ?? "")).slice(-UNDO_GUARD.last);
    if (last.filter((t) => t.state === "undone").length >= UNDO_GUARD.undos) shut.push(rule);
  }
  return shut.sort();
}
