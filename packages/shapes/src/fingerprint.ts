// The fingerprint of a rule's words, as the model sees them: its question and every option with its sentence. Built
// once, here, so a page and Node make the same one. Planning's word, Dec 9: "The canonical string that
// questionFingerprint hashes moves to packages/shapes, and the lane imports it." Node hashes it with node:crypto, in
// the lane; a page hashes the same string with crypto.subtle, here. A test holds them equal for the four rules.
//
// A Sort's string is the one it always was, byte for byte, so no fingerprint on record moves. A Flag's and a Rate's say
// their form, so the same words asked another way are other words. A Rate's keeps its levels in order, since their order is
// part of what it asks.
import { formOf, type Form, type Rule } from "./rule.ts";

/** The words a model is asked: the question, and each option's sentence by its id. */
export interface Asked {
  readonly instructions: string;
  readonly options: Readonly<Record<string, string>>;
  /** Absent means a Sort. */
  readonly form?: Form | undefined;
  /**
   * The options as an ordered list. A record puts names that look like numbers in number order, so levels named 3, 2, 1
   * would come back 1, 2, 3. A Rate needs it.
   */
  readonly list?: readonly { readonly id: string; readonly sentence: string }[] | undefined;
}

/** The options in the rule's own order. Throws for a Rate with no list: its order would be a guess. */
export function optionList(asked: Pick<Asked, "options" | "form" | "list">): readonly { readonly id: string; readonly sentence: string }[] {
  if (asked.list !== undefined) return asked.list;
  if (asked.form === "rate") throw new Error("A Rate's levels need their ordered list.");
  return Object.entries(asked.options).map(([id, sentence]) => ({ id, sentence }));
}

/** The one string a fingerprint hashes: the question, and the options sorted by id, as JSON. A Rate's stay in order. */
export function questionCanonical(asked: Asked): string {
  const { instructions } = asked;
  const form = formOf(asked);
  if (form === "rate") return JSON.stringify({ form, instructions, options: optionList(asked).map((o) => [o.id, o.sentence]) });
  const options = Object.keys(asked.options)
    .sort()
    .map((key) => [key, asked.options[key]]);
  return JSON.stringify(form === "sort" ? { instructions, options } : { form, instructions, options });
}

/** A rule's words, as the model is asked them. */
export function askedOf(rule: Pick<Rule, "question" | "options" | "form">): Asked {
  return {
    instructions: rule.question,
    options: Object.fromEntries(rule.options.map((o) => [o.id, o.sentence])),
    ...(formOf(rule) === "sort" ? {} : { form: rule.form }),
    list: rule.options,
  };
}

/** The fingerprint of a rule's words, made with crypto.subtle, which a page on localhost and Node both have. */
export async function wordsFingerprint(rule: Pick<Rule, "question" | "options" | "form">): Promise<string> {
  const bytes = new TextEncoder().encode(questionCanonical(askedOf(rule)));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `sha256:${hex}`;
}
