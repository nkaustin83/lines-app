// Who owns a copy: the one change to config/owner.json, made the same way by `lines init` and by the setup page, so the
// two paths never drift. Nate's order of Dec 16, Phase D, D4: the setup page replaces lines init on the button path.
import { parseOwner, sameSigner } from "@eve-lines/shapes";

import { briefRulesSource } from "./brief.ts";
import { GENERATED, OWNER, type Files } from "./files.ts";
import { readRuleset } from "./ruleset.ts";

/** Who will own the copy: a GitHub handle, a Lines account, or both. */
export interface NewOwner {
  readonly github: string | null;
  readonly lines?: string;
}

export type OwnerChange =
  | { readonly ok: true; readonly files: Record<string, string>; readonly message: string }
  | { readonly ok: false; readonly why: string; readonly same?: true };

const ABOUT = "The one person whose yes counts here, by GitHub handle.";
const ABOUT_BOTH = "The one person whose yes counts here, by GitHub handle or Lines account.";

/**
 * The files that make `owner` this copy's owner: config/owner.json, and the Brief's list of rules when the repo holds it.
 * Nothing to write when it names them already. When it names someone else, it refuses, naming them, unless `replace` is
 * given: lines init gives it only after its owner types the new handle. The rules someone else accepted then read as
 * drafts, by readRuleset, with no file of their own. No email address is ever written: the shapes refuse one.
 */
export async function ownerChange(files: Files, owner: NewOwner, { replace = false }: { readonly replace?: boolean } = {}): Promise<OwnerChange> {
  if (owner.github === null && owner.lines === undefined) return { ok: false, why: "No owner was named: a GitHub handle, a Lines account, or both." };
  const doc = { about: owner.lines === undefined ? ABOUT : ABOUT_BOTH, github: owner.github, ...(owner.lines === undefined ? {} : { lines: owner.lines }) };
  try {
    parseOwner(doc);
  } catch {
    return { ok: false, why: `${owner.github ?? owner.lines} is not a GitHub handle or a Lines account.` };
  }
  const set = await readRuleset(files);
  const now = set.ownerSigners;
  const forms = [owner.github, owner.lines].filter((s): s is string => typeof s === "string");
  const theirs = now.length > 0 && forms.some((f) => now.some((o) => sameSigner(f, o)));
  if (theirs && forms.every((f) => now.some((o) => sameSigner(f, o))) && now.every((o) => forms.some((f) => sameSigner(f, o)))) {
    return { ok: false, why: `${set.owner} owns this copy already.`, same: true };
  }
  if (now.length > 0 && !theirs && !replace) return { ok: false, why: `This copy is ${set.owner}'s. Only they, or lines init on their machine, may hand it on.` };
  const text = `${JSON.stringify(doc, null, 2)}\n`;
  const next = { ...files, [OWNER]: text };
  const change: Record<string, string> = { [OWNER]: text };
  if (files[GENERATED] !== undefined) change[GENERATED] = await briefRulesSource(next);
  return { ok: true, files: change, message: `${owner.github ?? owner.lines} owns this copy` };
}
