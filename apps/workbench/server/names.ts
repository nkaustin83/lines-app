// A person's name, as somebody else is shown it: the orchestrator's order of Dec 20. A person types their own name, and some type their
// email address. A name with an "@" in it may be one, and with the "@" taken out it can still be read. So no part of it is shown: their
// GitHub handle is, or "Lines account" and the last four characters of their account's id, which tell two of them apart.
//
// It imports nothing and names no address, so the signed-in page and the setup page take it without a route they do not call.

/** The "@", and the two wide forms of it that some keyboards write. */
const AT_SIGN = /[@\uFE6B\uFF20]/u;
export const hasAt = (name: unknown): boolean => typeof name === "string" && AT_SIGN.test(name);
/** What a person is told who types one, at Create an account and on the setup page. */
export const NAME_HAS_AT = 'Other people in this Lines see your name, so it cannot be an email address. Write it without an "@".';

/** A person with no name to show. */
export const NO_NAME = "Lines account";

/** A name, cleaned as packages/shapes' linesSigner cleans it: control characters become spaces, runs of spaces fold, and it is cut to 80 characters. Empty where it has an "@". */
export const plainName = (name: unknown): string => (typeof name === "string" && !hasAt(name) ? [...name.replace(/\p{Cc}/gu, " ").replace(/\s+/gu, " ").trim()].slice(0, 80).join("").trim() : "");

/** What somebody else is shown for a person. */
export const shownName = ({ id, login, name }: { readonly id?: unknown; readonly login?: unknown; readonly name?: unknown }): string =>
  plainName(name) || (typeof login === "string" && login) || (typeof id === "string" && id ? `${NO_NAME} ${id.slice(-4)}` : NO_NAME);

/** The account's id in a signer's form, "lines:" + the id + one space + the name, or null for a GitHub handle. */
export const linesIdOf = (signer: unknown): string | null => (typeof signer === "string" ? (/^lines:(\S+) /.exec(signer)?.[1] ?? null) : null);
/** A signer with no name in it, for one kept when such a name went in with its "@" as a space: the signer alone does not show it. */
export const unnamed = (signer: string): string => ((id) => (id ? `lines:${id} ${NO_NAME}` : signer))(linesIdOf(signer));

/** Who drafted a rule by hand, as the rule carries it: to the owner, into git, to everyone who reads Rules, and to an application that reads. */
export const byHand = (shown: string): string => `${shown}, by hand`;
/** The one signed in, as whoever drafts by hand. The server holds it too, in drafts.ts and hosted.ts. */
export const drafterOf = ({ handle, github, name }: { readonly handle: string; readonly github?: string | null; readonly name?: string }): string => byHand(shownName({ id: linesIdOf(handle), login: github, name }));
/** The same as a draft holds it already. One with an "@" may be an address, and it does not say whose, so it names no one. */
export const draftedBy = (kept: string): string => (hasAt(kept) ? byHand(NO_NAME) : kept);
