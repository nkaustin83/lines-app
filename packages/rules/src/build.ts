// Whether the build that is running holds a rule as the repo has it now. A yes on the web is a commit, and the next deploy
// carries it, so for a moment the page knows more than the ask tool and the Brief do. The orchestrator's call, Dec 18, for
// Nate's order of that day: after Sign, the page says Lines is updating until this is true, and a race waits for it after
// an accept. It asks about one rule, so another rule's change never holds this one up.
import { parseRule, type SignedLine } from "@eve-lines/shapes";

import type { RuleState } from "./ruleset.ts";

/** What a build was made with: brief-rules.generated.ts's own exports, handed over as they are. */
export interface RunningBuild {
  readonly ruleFiles: readonly unknown[];
  readonly briefRules: readonly string[];
  readonly briefLines: { readonly lines: readonly unknown[] };
}

/** A value with its keys in order, so two that say the same are the same text. */
const text = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) => (v !== null && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/**
 * True when the running build holds this rule as `state` has it: the same file, with the same accept; in the Brief or
 * only when asked, as it is now; and the same signed lines, every side of a Flag. For a rule that should not run, a draft
 * or one that is off, it is true when the build has left it out. `state` is null for a rule that is deleted, whose `id` is given.
 */
export function buildHolds(build: RunningBuild, id: string, state: RuleState | null): boolean {
  const held = build.ruleFiles.find((r) => (r as { id?: unknown } | null)?.id === id);
  const runs = state !== null && state.state !== "draft" && !state.off && state.labels !== null;
  if (!runs) return held === undefined;
  if (held === undefined) return false;
  let same: boolean;
  try {
    same = text(parseRule(held)) === text(state.rule);
  } catch {
    return false;
  }
  const lines = build.briefLines.lines.filter((l) => (l as SignedLine | null)?.rule === id);
  return same && build.briefRules.includes(id) === state.inBrief && text(lines) === text(state.lines);
}
