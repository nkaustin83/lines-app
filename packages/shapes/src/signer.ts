// Who gave a yes or signed a line: a GitHub handle, as before, or a Lines account. The orchestrator's order of Dec 16,
// C7, under Nate's words to it, Dec 16, kept in the order: sign-in is no longer GitHub alone.
//
// A Lines account is written "lines:" + its id + one space + its display name, to the end of the string:
//   lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Dana Reyes
// The id is Better Auth's user id, which never changes, and it is the key: two signers are one when their ids match. The
// name is a label the person may change. A handle never holds ":", so the two forms never blur. An email address never
// goes in git: the name refuses "@", and the boundaries check refuses an address in a rule's folder or rules/yeses.json.
import { z } from "zod";

/** A GitHub handle. GitHub reads big and small letters as one. */
export const GITHUB_HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
/** The fixed prefix of a Lines account. */
export const LINES_PREFIX = "lines:";
const ID = /^[A-Za-z0-9]{1,64}$/;
const NAME_MAX = 80;
/** "@" as it is typed, and its small and wide forms. */
const AT = /[@\uFE6B\uFF20]/u;
/** A Lines account, whole: the prefix, the id, one space, and a name of 1 to 80 characters with no control character, no "@", and no space at either end. */
export const LINES_ACCOUNT = /^lines:([A-Za-z0-9]{1,64}) ([^\s@\p{Cc}](?:[^@\p{Cc}]{0,78}[^\s@\p{Cc}])?)$/u;
/** Either form, as one pattern, so the frozen JSON schemas carry it. */
export const SIGNER = new RegExp(`(?:${GITHUB_HANDLE.source})|(?:${LINES_ACCOUNT.source})`, "u");

export type Signer = { readonly kind: "github"; readonly handle: string } | { readonly kind: "lines"; readonly id: string; readonly name: string };

/** What a signer's words say, or null when they are neither form. */
export function parseSigner(text: string): Signer | null {
  if (GITHUB_HANDLE.test(text)) return { kind: "github", handle: text };
  const m = LINES_ACCOUNT.exec(text);
  if (!m) return null;
  const [, id, name] = m as unknown as [string, string, string];
  return { kind: "lines", id, name };
}

/** The key two signers share when they are one person: a handle in small letters, or an account's id. */
export function signerKey(text: string): string | null {
  const s = parseSigner(text);
  if (s === null) return null;
  return s.kind === "github" ? `github:${s.handle.toLowerCase()}` : `${LINES_PREFIX}${s.id}`;
}

/** Whether two signers are one person. Neither may be null or unreadable. */
export function sameSigner(a: string | null | undefined, b: string | null | undefined): boolean {
  if (a == null || b == null) return false;
  const ka = signerKey(a);
  return ka !== null && ka === signerKey(b);
}

/**
 * A Lines account in its written form. A name with an "@" in it, or one of its wide forms, may be an address, since a person types their
 * own, and with the "@" taken out it can still be read. So none of it is written: such an account is "Lines account". Any other name is
 * cleaned: control characters dropped, runs of spaces folded, cut to 80 characters. It throws only when the id is not one, or nothing is
 * left of the name. The orchestrator's order of Dec 20. What is in git already is not rewritten, and reads as it did.
 */
export function linesSigner(id: string, name: string): string {
  if (!ID.test(id)) throw new Error("A Lines account's id is 1 to 64 letters and digits.");
  if (AT.test(name)) return `${LINES_PREFIX}${id} Lines account`;
  const clean = [...name.replace(/\p{Cc}/gu, " ").replace(/\s+/gu, " ").trim()].slice(0, NAME_MAX).join("").trim();
  if (clean === "") throw new Error("A Lines account needs a display name.");
  return `${LINES_PREFIX}${id} ${clean}`;
}

/** A signer, in either form. */
export const signer = z.string().regex(SIGNER, 'a GitHub handle, or a Lines account written "lines:<id> <name>"');

/** An email address, wherever it sits in a text. */
export const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
