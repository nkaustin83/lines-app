// The two kinds of access an application may hold, and the words for them. It imports nothing and names no address, so the signed-in page
// takes it without taking a route it does not call: scripts/check-hosted.mjs.

/** The two kinds of access an application may hold. */
export type Kind = "ask" | "read";
export const SCOPE_OF: Readonly<Record<Kind, string>> = { ask: "lines.ask", read: "lines.read" };

/** Lines' own app in the terminal, by the name every Lines knows it by: terminal-app.ts. It reads, and can be let do nothing else. */
export const TERMINAL_ID = "lines-terminal";
export const TERMINAL_NAME = "Lines in the terminal";
/** A name as a person's eye takes it: its letters and numbers alone, with no capitals, accents, spaces, dashes or marks that do not show. */
const asRead = (name: string): string => name.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Another application that calls itself what Lines' own app is called, alone or with more around it. */
export const takesOurName = ({ clientId, name }: { clientId: string; name: string }): boolean => clientId !== TERMINAL_ID && asRead(name).includes(asRead(TERMINAL_NAME));
export const NOT_OURS = "This is not Lines' own terminal app. It only uses the same name.";

/** A list the sign-in server may keep as a list or as its JSON. */
export const listOf = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  if (typeof v === "string") {
    try {
      return listOf(JSON.parse(v));
    } catch {
      return [];
    }
  }
  return [];
};
/** Which kind an Allow is for, by the scopes it was given with, or null for neither, or both. */
export function kindOf(scopes: unknown): Kind | null {
  const of = listOf(scopes);
  const [ask, read] = [of.includes(SCOPE_OF.ask), of.includes(SCOPE_OF.read)];
  return ask === read ? null : ask ? "ask" : "read";
}

/** What a person is told when something asks for more than reading in the terminal app's name. */
export const TERMINAL_ONLY_READS = "Lines in the terminal only reads, and this request in its name asked for something else, so Lines gave nothing. If you did not just open Lines in your terminal, another program asked.";
/** What a person is told when one application would hold two kinds of access. */
export const BOTH_AT_ONCE = "This application asked to read your Lines and to ask its rules at once. Lines gives one application one kind of access, so it gave none. Start again from the application, and have it ask for one.";
export const HAS_OTHER: Readonly<Record<Kind, string>> = {
  read: "This application can already ask your rules, and Lines gives one application one kind of access. To let it read instead, disconnect it in Settings, Integrations, then connect it again.",
  ask: "This application can already read your Lines, and Lines gives one application one kind of access. To let it ask your rules instead, disconnect it in Settings, Integrations, then connect it again.",
};
