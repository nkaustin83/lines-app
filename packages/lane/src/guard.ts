// The undo guard. Nate's ruling, Dec 7: a file line closes by itself when Undo gets too common, 3 undos in the last 20,
// and only he reopens it. Planning's word, Dec 10, on the runs lane's ask: "A function from the store's tickets to the
// rules whose file line is shut, planted at 3 undos in the last 20. Runs flips act.ts after."
import type { Ticket } from "./types.ts";

/** How many of the app's last filings the guard reads, and how many undone among them shut the file line. */
export const UNDO_GUARD = { last: 20, undos: 3 } as const;

/** Who filed it: the app files as an actor whose id starts lines:, as the morning Brief does. A person never counts. */
const filedByApp = (t: Ticket) => (t.state === "applied" || t.state === "undone") && typeof t.appliedBy === "string" && t.appliedBy.startsWith("lines:");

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
