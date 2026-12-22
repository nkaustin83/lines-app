// A card marked Done, set aside for Later, or put first keeps that mark when its source could not be read. The base drops the marks of
// every card a feed does not hold, brief-marks.ts, and a feed cannot say that a source was not read. So on one failed read a person's
// Done was gone, and the next good load asked them again: found Dec 21, on the page. This store sits between the base and the browser.
// When the base would keep the marks without those cards, it puts them back, as they were. The page says what was not read: unreadIn,
// src/seam/needs.ts. Nothing about the cards themselves is kept, so no one else's name stays in this browser.
import type { Feed } from "@wxbase/contracts";
import type { KeyStore } from "@wxbase/shell";

import { type ShellNow, unreadIn } from "../seam/needs.ts";

type Kept = Record<string, unknown>;
const objectOf = (v: unknown): Kept | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Kept) : null);
const read = (raw: string | null): Kept | null => {
  try {
    return objectOf(JSON.parse(raw ?? "null"));
  } catch {
    return null;
  }
};

export type HeldMarks = {
  store: KeyStore;
  /** Told each feed before the base has it: which sources were not read, and which cards the feed holds all the same. */
  heard(now: ShellNow, feed: Feed): Feed;
  /** What could not be read, in words for the Brief, or null. */
  says(): string | null;
  listen(heard: () => void): () => void;
};

/** `key`: where the base keeps this person's marks, wx.lines.brief.<person>. Every other key passes by as it is. */
export function heldMarks(base: KeyStore, key: string): HeldMarks {
  let held = (_id: string): boolean => false;
  let says: string | null = null;
  const ears = new Set<() => void>();

  // Each of the base's marks is a list by card id, but for the one card put first, which is an id.
  const withHeld = (raw: string | null): string | null => {
    const was = read(base.getItem(key));
    if (!was) return raw;
    const now = read(raw) ?? {};
    let back = false;
    for (const [what, of] of Object.entries(was)) {
      const cards = objectOf(of);
      if (cards) {
        const there = objectOf(now[what]) ?? {};
        const lost = Object.entries(cards).filter(([id]) => held(id) && !(id in there));
        if (!lost.length) continue;
        now[what] = { ...there, ...Object.fromEntries(lost) };
        back = true;
      } else if (typeof of === "string" && held(of) && (now[what] ?? null) === null) {
        now[what] = of;
        back = true;
      }
    }
    return back ? JSON.stringify(now) : raw;
  };
  const keep = (raw: string | null) => {
    const all = withHeld(raw);
    if (all === null) base.removeItem(key);
    else base.setItem(key, all);
  };

  return {
    store: {
      getItem: (k) => base.getItem(k),
      setItem: (k, v) => (k === key ? keep(v) : base.setItem(k, v)),
      removeItem: (k) => (k === key ? keep(null) : base.removeItem(k)),
    },
    heard(now, feed) {
      const unread = unreadIn(now);
      const here = new Set(feed.cards.map((c) => c.id));
      // A card the feed holds is the person's to change, whatever else was not read.
      held = (id) => !here.has(id) && unread.starts.some((s) => id.startsWith(s));
      if (unread.says !== says) {
        says = unread.says;
        for (const e of ears) e();
      }
      return feed;
    },
    says: () => says,
    listen(e) {
      ears.add(e);
      return () => void ears.delete(e);
    },
  };
}
