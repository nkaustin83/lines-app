// The words a person reads when the Gateway refuses a model call: the orchestrator's call, dec17-refused-words, from
// Nate's words of Dec 17: "A model call the Gateway refuses: say it in words a stranger can act on, not
// "GatewayInternalServerError 403"." The workbench keeps the same words for the web app. Neither may import the other,
// so each keeps a copy, and refused.test.ts holds the two the same.
import type { CallLogEntry, Store } from "@eve-lines/lane";

/** A 403 to a call that asked for zero data retention, as every call of Lines' own does. */
export const ZDR_REFUSED =
  "The model call was refused. Lines asks every model to keep nothing (zero data retention). On a Vercel Hobby team, that needs bought AI Gateway credit; free credit does not count. See Money: https://github.com/nkaustin83/lines-app#money";

/** Any other refusal, by the lane's label for it, `<name> <status>`, the orchestrator's amendment: never the Gateway's message. */
export const REFUSED = (status: number | string): string => `The model call was refused (${status}). Nothing was spent.`;

/** A timeout or the Gateway's own 5xx, by the lane's label, `<name> <status>`, or the name alone: the orchestrator's addition. */
export const UNANSWERED = (status: number | string) => `The model did not answer (${status}). Try again in a minute.`;

/**
 * The status of a refusal, from the lane's label for a failed call, `<name> <status>`: a 4xx alone. Null for a failure
 * that is no refusal, as a timeout or the Gateway's own 5xx, which say what they said before. The lane keeps the name and
 * status alone, never the Gateway's message, since a message can quote what was sent.
 */
export function statusOf(error: string | null | undefined): number | null {
  const found = /\s(4\d\d)$/.exec(error ?? "");
  return found === null ? null : Number(found[1]);
}

/** What a refused call says to a person, by the lane's label for it, or null when the failure is no refusal. */
export function refusedWords(error: string | null | undefined, zeroDataRetention: boolean): string | null {
  const status = statusOf(error);
  if (status === null) return null;
  return status === 403 && zeroDataRetention ? ZDR_REFUSED : REFUSED(error!.trim());
}

/** What the calls of one run say to a person, if any was refused: the zero retention one first, since it says what to do. */
export function refusalOf(calls: readonly Pick<CallLogEntry, "outcome" | "error" | "zeroDataRetention">[]): string | null {
  const refused = calls.flatMap((call) => {
    const words = call.outcome === "error" ? refusedWords(call.error, call.zeroDataRetention) : null;
    return words === null ? [] : [words];
  });
  return refused.find((words) => words === ZDR_REFUSED) ?? refused[0] ?? null;
}

/** What any failed call says to a person, by the lane's label for it: refused, or not answered. */
export function failedWords(error: string, zeroDataRetention: boolean): string {
  return refusedWords(error, zeroDataRetention) ?? UNANSWERED(error.trim());
}

/** The store as it was, but each call it logs is also handed to `seen`, so a run can say what was refused. */
export function watching<S extends Pick<Store, "logCall">>(store: S, seen: (entry: CallLogEntry) => void): S {
  return new Proxy(store, {
    get(target, key) {
      if (key === "logCall") {
        return (entry: CallLogEntry) => {
          seen(entry);
          return target.logCall(entry);
        };
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}
