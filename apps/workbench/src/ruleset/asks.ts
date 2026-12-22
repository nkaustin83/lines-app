// What a card, or a row in a float, asks Lines to open: People, a draft sent to the owner, or a rule's race. Nate's shell order, Dec 16,
// Part 0: a person waiting "opens People", a draft sent to him "opens the draft", a race's proposed lines "opens the race panel". The
// base goes to Rules and hands its surface one word, the open of a placeRef: door 20. It opens, and presses nothing: the yes, Convert and
// the signing stay their own presses there.
import type { SettingsPages } from "../shell/settings-pages.ts";

/** What Rules is asked to show: a rule's race at its sign box, or the row of a draft sent to the owner. */
export type Ask = { readonly what: "race"; readonly rule: string } | { readonly what: "draft"; readonly id: string };

export const PEOPLE = "people";
export const raceWord = (rule: string): string => `race-${rule}`;
export const draftWord = (id: string): string => `sent-${id}`;
export function askOf(word: string): Ask | null {
  const [, what, id] = /^(race|sent)-(.+)$/.exec(word) ?? [];
  if (!what || !id) return null;
  return what === "race" ? { what, rule: id } : { what: "draft", id };
}

/** Holds what was asked until Rules is there to take it, once: the base calls before it has drawn the place it goes to. */
export type Asks = { ask(a: Ask): void; take(): Ask | null; listen(heard: () => void): () => void };
export function askStore(): Asks {
  let next: Ask | null = null;
  const ears = new Set<() => void>();
  return {
    ask(a) {
      next = a;
      for (const e of ears) e();
    },
    take() {
      const a = next;
      next = null;
      return a;
    },
    listen(heard) {
      ears.add(heard);
      return () => void ears.delete(heard);
    },
  };
}

/** Rules' own open, for the base. People is a page of Settings, over whatever place is under it. */
export const opensIn = (asks: Asks, pages: SettingsPages | null) => (word: string): void => {
  if (word === PEOPLE) return pages?.open("people");
  // A Settings page over Rules goes, or what was asked for would be under it. One the move to Rules has left is let go of first, so
  // closing it does not step Back out of Rules.
  pages?.moved();
  pages?.close();
  const ask = askOf(word);
  if (ask) asks.ask(ask);
};

export const NOT_THERE = "That draft is not among the ones sent to you now. It may have been taken in to write, converted, or deleted.";
