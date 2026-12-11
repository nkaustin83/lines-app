import { defineExtension } from "eve/extension";
import { z } from "zod";

/** What was decided, handed to the agent's own code. */
export interface Decided {
  /** What it is about, as the agent named it, such as owner/repo#12. */
  readonly about: string;
  /** The rule's option: the one a person said yes to. */
  readonly pick: string;
}

export default defineExtension({
  config: z.object({
    /** The rule's rule.json. */
    rule: z.record(z.string(), z.unknown()),
    /** The rule's lines.json, once its owner has signed it. Without it, the rule asks, with every option. */
    lines: z.record(z.string(), z.unknown()).optional(),
    /** What to do with the pick. It may run twice if it fails part way, so make it safe to repeat. */
    act: z.custom<(decided: Decided) => Promise<void> | void>((value) => typeof value === "function", "act must be a function"),
    /** Another decision model, for a test. The signed line names the one that counts. */
    model: z.custom<never>().optional(),
  }),
});
