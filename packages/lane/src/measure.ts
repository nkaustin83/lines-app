// The measuring-only path. A race asks a draft rule's words of the models on the older cases, so Nate accepts words he
// has seen measured. Planning's word, passed on by Nate, Dec 9: "It runs a draft for the race alone. It refuses a
// made-up rule. A boundaries rule holds that only scripts/ reaches it, never agents/ or apps/."
// The lane's index does not export it: a script imports this file by its path, and the boundaries check holds the rest.
import { parseRule } from "@eve-lines/shapes";

import { jobOfRule } from "./rule.ts";
import type { Job } from "./types.ts";

/** A rule's job, to be measured and never run, and whether it is a draft. Throws on a made-up rule. */
export function measureFromRule(input: unknown): { job: Job; draft: boolean } {
  const rule = parseRule(input);
  if (rule.madeUp) throw new Error(`The rule ${rule.id} is made up. A made-up rule is never measured.`);
  return { job: jobOfRule(rule), draft: rule.acceptedBy === null };
}
