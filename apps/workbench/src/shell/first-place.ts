// Where a page opens. The base opens on Needs you when the address names no place. A visitor has no yes to give, so to them that page is
// empty: they open on Rules, with the rules to read and Sign in. The orchestrator's word, Dec 20. An address that names a place is kept.
export type At = { readonly location: { readonly href: string }; readonly history: Pick<History, "state" | "replaceState"> };

/** Puts Rules in the address, before the base reads it. `whatever` is for an errand that is in Rules, like a rule to sign. */
export function opensOnRules(w: At, whatever = false): void {
  const url = new URL(w.location.href);
  if (url.searchParams.has("layout") && !whatever) return;
  url.searchParams.set("layout", "canvas");
  url.searchParams.delete("of");
  if (whatever) url.searchParams.delete("settings");
  w.history.replaceState(w.history.state, "", url.href);
}
