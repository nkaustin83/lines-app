// The dock's plug for eve, wb-eve. Only in development: main.tsx plugs it in only when import.meta.env.DEV, so a built
// page has no plug and no route that starts a model call, and scripts/check-hosted.mjs fails a build that has one. Vite's
// dev server passes /eve to the eve dev server on this machine, vite.config.ts.
//
// eve is a generative model, so its draft lands in Rules as a draft, ruleset/dock.ts, and nothing it sends accepts a rule.
// Only the ask's words go to eve: no record from the tray, and no case. Its advice on the draft reaches the dock, by Nate's
// yes on wb-eve-insight, Dec 10. Until then no word eve wrote did.
import { adviceFromAgent, RULE_DRAFT_OUTPUT, ruleFromAgent } from "./eve-draft.ts";

/** Lines' own words when eve drafted nothing. */
export const EVE_UNREAD = "eve drafts rules only, and could not tell what rule that asks for. Try: draft a rule that asks whether an issue says how to make the problem happen again. Nothing changed.";

/** Lines' own words when eve could not be reached, or stopped without a draft. */
export const EVE_FAILED = "eve could not draft it. Is it running on this machine? Start it with pnpm agent, in apps/workbench. Nothing changed.";

/** What eve answers an ask for a rule with: the rule's fields, and what it says of them. Null when it drafted nothing. */
export type EveDrafts = (words: string, signal: AbortSignal) => Promise<{ fields: Record<string, unknown>; advice: string[] } | null>;

/** One ask, one session: eve reads only the ask's words and answers with one draft or none. */
export function eveDrafts(baseUrl: string): EveDrafts {
  return async (words, signal) => {
    const { Client } = await import("eve/client");
    const client = new Client({ baseUrl });
    const { session, delivery } = await client.sessions.create({ message: words, outputSchema: RULE_DRAFT_OUTPUT });
    // The dock's Stop cancels the turn on eve's side too, so nothing goes on spending.
    const stop = () => void session.cancel().catch(() => undefined);
    signal.addEventListener("abort", stop, { once: true });
    try {
      const result = await delivery.result({ signal });
      if (result.status === "failed") throw new Error(EVE_FAILED);
      const fields = ruleFromAgent(result.data);
      return fields === null ? null : { fields, advice: adviceFromAgent(result.data) };
    } finally {
      signal.removeEventListener("abort", stop);
      void session.end({ reason: "One draft for one ask." }).catch(() => undefined);
    }
  };
}
