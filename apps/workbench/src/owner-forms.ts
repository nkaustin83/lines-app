// The owner, by config/owner.json: a GitHub handle, a Lines account in the engine's form, or both. C12 break 7, planning's call,
// Dec 17: an owner who claimed Lines by email is written { github: null, lines: "lines:<id> <name>" } (packages/rules/src/owner.ts),
// and the page read the handle alone, so such an owner could never accept. Two forms are one person as the server's roleOf and
// packages/rules read them: sameSigner, a Lines account by its id, a handle by its letters as one.
import { sameSigner } from "@eve-lines/shapes";

import { unnamed } from "../server/names.ts";

/** Every form config/owner.json names the owner by, the handle first. */
export const ownerFormsOf = (file: { readonly github?: unknown; readonly lines?: unknown } | null | undefined): string[] =>
  [file?.github, file?.lines].filter((f): f is string => typeof f === "string" && f !== "");

/** Whether a signer is the owner, by any of their forms. */
export const isOwnerForm = (forms: readonly string[], signer: string | null | undefined): boolean => forms.some((f) => f === signer || sameSigner(f, signer));

/** The owner's own form for the person signed in as `handle`, else the first form, else "" for no owner. */
export const ownerFormFor = (forms: readonly string[], handle: string | null | undefined): string => forms.find((f) => f === handle || sameSigner(f, handle)) ?? forms[0] ?? "";

/**
 * Who the hosted page takes as the owner, and as whom the person signed in acts: the owner's own form when it is them, else their
 * handle. One the server says is the owner, as the setup page kept them (LINES_OWNER_ACCOUNT), is the owner here too, before a
 * redeploy carries their config/owner.json. `me` is also what this browser keeps their things under, so a Lines account is there by its
 * id alone, whatever its name is or was: own-keys.ts.
 */
export function pageOwner({ owners, handle, role }: { owners: readonly string[]; handle: string; role: string }): { forms: readonly string[]; owner: string; me: string } {
  const forms = role === "owner" && !isOwnerForm(owners, handle) ? [...owners, handle] : owners;
  const owner = ownerFormFor(forms, handle);
  return { forms, owner, me: unnamed(owner !== "" && isOwnerForm([owner], handle) ? owner : handle) };
}
