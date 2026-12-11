// A draft's weak spots, in plain words, before it leaves. Planning's word, by Nate's pick of "Drafts in your rules' form",
// Dec 9: a check in code on the draft, shown on it. It advises. It never blocks Convert by itself.
//
// Only what code can tell for sure: the question does not start "Pick", a way out not held for a person, and two options
// with the same sentence. Whether an option's id says what its sentence says is a matter of words, so it stays for Nate's
// look, and nothing here guesses at it.

/** The fields the check reads, as rule.json has them. */
export type DraftWords = {
  readonly question: string;
  readonly options: readonly { readonly id: string; readonly sentence: string }[];
  readonly wayOut: string | null;
  readonly askOnly: readonly string[];
};

/** Each weak spot in plain words, or none. */
export function weakSpots(rule: DraftWords): string[] {
  const out: string[] = [];
  // A blank question is not yet written, so it is not a weak spot: a blank A new rule says nothing.
  if (rule.question.trim() && !/^Pick\b/.test(rule.question.trim())) {
    out.push("The question does not start \"Pick\", as type's does: it names the case, like \"Pick the one label that best fits this GitHub issue.\"");
  }
  if (rule.wayOut !== null && !rule.askOnly.includes(rule.wayOut)) {
    out.push(`The way out, ${rule.wayOut}, is not held for a person: a signed line could pick it without asking. Tick it in "Options that only ask".`);
  }
  const seen = new Map<string, string>();
  for (const o of rule.options) {
    const key = o.sentence.trim();
    if (!key) continue;
    const first = seen.get(key);
    if (first !== undefined) out.push(`Two options, ${first} and ${o.id}, have the same sentence, so a card cannot tell them apart.`);
    else seen.set(key, o.id);
  }
  return out;
}
