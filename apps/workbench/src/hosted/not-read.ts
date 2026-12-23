// The Brief's own line for what Lines could not read just now. The base takes that line from the place, its brief.stale, and not from the
// feed, so the page is told each time a feed is read. What a person marked Done, Later or first on a card that was not read is the base's
// to keep: the feed names those cards, notRead, in src/seam/needs.ts.
import { type ShellNow, unreadIn } from "../seam/needs.ts";

export type NotRead = {
  /** Told what each feed was made from. */
  heard(now: ShellNow): void;
  /** What could not be read, in words for the Brief, or null. */
  says(): string | null;
  listen(heard: () => void): () => void;
};

export function notRead(): NotRead {
  let says: string | null = null;
  const ears = new Set<() => void>();
  return {
    heard(now) {
      const next = unreadIn(now).says;
      if (next === says) return;
      says = next;
      for (const e of ears) e();
    },
    says: () => says,
    listen(e) {
      ears.add(e);
      return () => void ears.delete(e);
    },
  };
}
