// Only Nate accepts. Planning's word, passed on by Nate, Dec 8: "Lines' seam refuses any Accept that is not mine,
// once Accept can do anything. Hold it with a check." Every call in Lines' seam that can Accept asks this first, and
// does nothing unless the answer is ok. The boundaries check, rule 11, fails a seam's decide that does not ask it.
// The owner is config/owner.json's, the one place that names them: a GitHub handle, or a Lines account, which is how an owner
// who claimed Lines by email is written (C12 break 7). A person's id in the workbench is how they are signed in, and the two
// are matched as the server matches them, sameSigner. An agent acting for the owner is not them: Accept is their act.

/** Who asks to accept: the seam's Actor. Only a person has an id. */
import { sameSigner } from "@eve-lines/shapes";

export type Who = { readonly kind: string; readonly id?: string | undefined };

export type AcceptVerdict = { readonly ok: true } | { readonly ok: false; readonly why: string };

export function mayAccept(who: Who, owner: string | undefined): AcceptVerdict {
  if (!owner) return { ok: false, why: "Nobody can accept yet: Lines has no owner set. Nothing changed." };
  if (who.kind !== "person") return { ok: false, why: "Only a person accepts. An agent, a model, a rule, or the app cannot. Nothing changed." };
  if (who.id !== owner && !sameSigner(who.id, owner)) return { ok: false, why: "Only Lines' owner can accept. Nothing changed." };
  return { ok: true };
}
