// How the Brief acts on a signed line, apart from eve, so a test can hold it.
import { shutFileLines, type Line, type Ticket } from "@eve-lines/lane";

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

/** A signed line as the Brief acts on it. With its file line shut, it acts as a call line: it marks the pick likely, and asks. */
export function asActed(line: Line, shut: ReadonlySet<string>): Line {
  return UNDO_GUARD_BUILT && !shut.has(line.job) ? line : { ...line, file: null };
}
