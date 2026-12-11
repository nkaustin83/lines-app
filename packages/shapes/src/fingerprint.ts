// The fingerprint of a rule's words, as the model sees them: its question and every option with its sentence. Built
// once, here, so a page and Node make the same one. Planning's word, Dec 9: "The canonical string that
// questionFingerprint hashes moves to packages/shapes, and the lane imports it." Node hashes it with node:crypto, in
// the lane; a page hashes the same string with crypto.subtle, here. A test holds them equal for the four rules.
import type { Rule } from "./rule.ts";

/** The words a model is asked: the question, and each option's sentence by its id. */
export interface Asked {
  readonly instructions: string;
  readonly options: Readonly<Record<string, string>>;
}

/** The one string a fingerprint hashes: the question, and the options sorted by id, as JSON. */
export function questionCanonical(asked: Asked): string {
  const options = Object.keys(asked.options)
    .sort()
    .map((key) => [key, asked.options[key]]);
  return JSON.stringify({ instructions: asked.instructions, options });
}

/** A rule's words, as the model is asked them. */
export function askedOf(rule: Pick<Rule, "question" | "options">): Asked {
  return { instructions: rule.question, options: Object.fromEntries(rule.options.map((o) => [o.id, o.sentence])) };
}

/** The fingerprint of a rule's words, made with crypto.subtle, which a page on localhost and Node both have. */
export async function wordsFingerprint(rule: Pick<Rule, "question" | "options">): Promise<string> {
  const bytes = new TextEncoder().encode(questionCanonical(askedOf(rule)));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `sha256:${hex}`;
}
