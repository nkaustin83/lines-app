// The Brief's daily cap. The morning's asks and the chat's count together, from the call log. A visitor's try never
// counts: its own cap is the monthly budget on the Gateway key it spends.
import type { CallLogEntry } from "@eve-lines/lane";

import { zone } from "./where.ts";

/** Nate's rule: a run under 5 cents states its cost and goes. So a day's asks stay under 5 cents. The count is a second stop, for calls whose cost never came back. */
export const DAY_CAP = { usd: 0.05, calls: 200 } as const;

/** True for a call a visitor's try made. */
export function isTry(call: CallLogEntry): boolean {
  return call.visitor === true;
}

/** The admin's own day, as 2026-12-10. */
export function dayOf(at: string | Date, timeZone = zone()): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return day.format(typeof at === "string" ? new Date(at) : at);
}

/** From when to read the call log, to count today: a day is at most 25 hours, when the clocks go back. */
export function dayStarts(now: Date): string {
  return new Date(now.getTime() - 25 * 3600_000).toISOString();
}

export function askedOn(calls: readonly CallLogEntry[], today: string, timeZone = zone()): { readonly calls: number; readonly usd: number; readonly unpriced: number } {
  const of = calls.filter((call) => !isTry(call) && dayOf(call.at, timeZone) === today);
  return {
    calls: of.length,
    usd: of.reduce((sum, call) => sum + (call.costUsd ?? 0), 0),
    unpriced: of.filter((call) => call.outcome !== "error" && call.costUsd === null).length,
  };
}

/** True when `more` calls may still be made today. */
export function underCap(calls: readonly CallLogEntry[], more: number, now = new Date()): boolean {
  const today = askedOn(calls, dayOf(now));
  return today.usd < DAY_CAP.usd && today.calls + more <= DAY_CAP.calls;
}
