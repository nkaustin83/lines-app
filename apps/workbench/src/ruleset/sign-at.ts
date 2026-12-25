// An address that opens one rule at its sign box: /admin.html?sign=type. The terminal app opens it, by Nate's Pick 1 of Dec 20: "one key
// opens that place on the web, and I give the yes there, signed in." It opens the box and presses nothing. It carries a rule's name and
// nothing else, so nothing in an address can fill what the owner types.
export const SIGN = "sign";
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The rule an address asks for: its name; "" for one no rule could have; or null where it asks for none, or carries anything else. */
export function signAsked(search: string): string | null {
  const q = [...new URLSearchParams(search)];
  const [only] = q;
  if (q.length !== 1 || only?.[0] !== SIGN) return null;
  return only[1].length <= 64 && SLUG.test(only[1]) ? only[1] : "";
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const KEPT = "lines.sign-at";
/** Keeps what an address asked for through a sign-in, in this tab alone, and gives it once. */
export const signAt = (store: Store) => ({
  keep: (rule: string) => store.setItem(KEPT, rule),
  /** Another errand of this tab's takes its place. */
  drop: () => store.removeItem(KEPT),
  take(): string | null {
    const rule = store.getItem(KEPT);
    store.removeItem(KEPT);
    return rule;
  },
});

export const NO_SUCH = (rule: string): string => (rule ? `There is no rule named ${rule} here.` : "That address names no rule.");
/** `mine`: the owner reads it, who alone accepts. An address may be opened by anyone who is let in. */
export const STILL_DRAFT = (rule: string, mine: boolean): string => `${rule} is a draft, so it has no lines to sign. ${mine ? "Accept it first, then race it." : "The owner accepts it first, and then it can be raced."}`;
export const ONLY_OWNER = "Only this Lines' owner signs a rule's lines.";
export const NO_RACE = (rule: string): string => `No race of ${rule} has run here, so there is nothing to sign yet. Race it first.`;
export const NO_LINES = "This race proposes no lines, so there is nothing to sign.";
export const SIGNED_ALREADY = "The lines of this race are signed already.";
