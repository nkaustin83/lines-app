// The dock, for Rules. A rule asked for there lands in Rules as a draft, and the dock says so, so it covers no other place:
// until 0.7.5 the base put a plug's draft over the whole stage, door 15. And an ask to accept is answered by code, with no model: only
// Nate's press of Convert accepts a rule. Nate, Dec 9: "use the dock to create a rule and then convert that dock draft rule
// into their ruleset".
import type { Rule } from "@eve-lines/shapes";
import type { Think } from "@wxbase/seam";

import { EVE_DRAFTED_BY } from "../agent/eve-draft.ts";
import type { EveDrafts } from "../agent/eve-plug.ts";
import { formOf } from "./drafts.ts";
import { insightsOf } from "./insight.ts";
import { noLabels, type RulesetItem } from "./ruleset.ts";
import { TYPE_WORDS, typeOf } from "./types.ts";

const ASKS_TO_ACCEPT = /^\s*(please\s+|can you\s+|could you\s+|would you\s+|now\s+)*(accept|convert|approve|sign)\b/i;

type Given = {
  /** Asks eve for a rule. */
  eve: EveDrafts;
  drafts: () => readonly RulesetItem[];
  start: (rule: Rule, advice: readonly string[]) => void;
  /** eve's own words, in the dock and beside the draft. In the lab first. */
  eveSays: boolean;
};

/** What an ask to accept is answered with, by code and with no model. Null when it is not one. */
export function acceptSays(words: string, /** Null while the rules have not been read, so no draft is counted. */ all: readonly Pick<RulesetItem, "needs">[] | null, mine = true): string | null {
  if (!ASKS_TO_ACCEPT.test(words)) return null;
  const never = `Only ${mine ? "your" : "the owner's"} press of Convert accepts a rule, so I cannot.`;
  if (!all) return never;
  const ready = all.filter((d) => !d.needs).length;
  const waits = all.length ? `Rules holds ${all.length} ${all.length === 1 ? "draft" : "drafts"}, ${ready} ready to convert.` : "Rules holds no drafts now.";
  return `${never} ${waits}`;
}

export const rulesThink = ({ eve, drafts, start, eveSays }: Given): Think => async (ask, signal) => {
  const code = acceptSays(ask.words, drafts());
  if (code) return { says: code };
  const got = await eve(ask.words, signal);
  if (!got) return null;
  const rule = formOf(got.fields, EVE_DRAFTED_BY);
  const advice = eveSays ? got.advice : [];
  start(rule, advice);
  const again = insightsOf(rule, noLabels(), null, true).filter((i) => i.rethink);
  const lines = `${again.length ? ` Think about this first. ${again.map((i) => i.says).join(" ")}` : ""}${advice.length ? ` eve says: ${advice.join(" ")}` : ""}`;
  return { says: `I drafted ${rule.id || "a rule"}, a ${TYPE_WORDS[typeOf(rule)]}. It is in Rules, a draft, and nothing changes until you press Convert.${lines}` };
};
