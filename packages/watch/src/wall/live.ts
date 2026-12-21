// What keeps the pit wall live, and what stops it. One read every five seconds, and none while it is paused: a window nobody looks at must
// not keep costing its owner. A terminal cannot say whether someone looks, so it goes by time. The orchestrator's numbers, Dec 20, 2026.
import type { BriefShown } from "../brief/page.ts";
import type { SignRule } from "../sign/page.ts";
import { withWaits, type Ask, type Day, type WallRule } from "./day.ts";

export const READ_MS = 5_000;
/** With no key and no new ask for this long it pauses. Neon's database sleeps after as long again. */
export const QUIET_MS = 5 * 60_000;
/** With no key for this long it pauses too, however many asks come. */
export const NO_KEY_MS = 2 * 60 * 60_000;

/** An ask's row as it was kept, with the row's own id, so one that is read twice is one. */
export interface Row extends Omit<Ask, "seen"> {
  readonly id: string;
}
export interface Read {
  readonly rules: readonly WallRule[];
  readonly rows: readonly Row[];
  /** What the Sign screen shows, where this source knows it. */
  readonly signs?: readonly SignRule[];
  /** The last Brief. A source may leave it out of a read, and then the one before it stands. */
  readonly brief?: BriefShown;
}
/** Where a day is read from. `after` is the time of the newest row there is, or null at first: it gives back at least what came since. */
export type Source = (after: number | null) => Promise<Read>;

export class Live {
  readonly #source: Source;
  readonly #now: () => number;
  #rules: readonly WallRule[] = [];
  #signs: readonly SignRule[] = [];
  #brief: BriefShown | null = null;
  readonly #asks = new Map<string, Ask>();
  #sign: number;
  #key: number;
  #paused = false;
  #reading = false;
  #trouble = false;
  #why: string | null = null;
  #reads = 0;

  constructor(source: Source, now: () => number) {
    this.#source = source;
    this.#now = now;
    this.#sign = this.#key = now();
  }
  get day(): Day {
    return { rules: withWaits(this.#rules, this.#signs), asks: [...this.#asks.values()].sort((a, b) => a.at - b.at) };
  }
  get brief(): BriefShown | null {
    return this.#brief;
  }
  get signs(): readonly SignRule[] {
    return this.#signs;
  }
  get paused(): boolean {
    return this.#paused;
  }
  /** The last read did not go through. What was read before still stands. */
  get trouble(): boolean {
    return this.#trouble;
  }
  /** Why, where the source said it in words fit to show. */
  get why(): string | null {
    return this.#why;
  }
  /** Begins again, as another source is read now: nothing of the one before stands, and what is there already is no news. */
  reset(): void {
    this.#asks.clear();
    [this.#rules, this.#signs, this.#brief, this.#reads, this.#why, this.#trouble] = [[], [], null, 0, null, false];
  }
  get reads(): number {
    return this.#reads;
  }

  /** A person pressed a key. True when that woke it, and then the key does nothing else. */
  key(): boolean {
    const woke = this.#paused;
    this.#key = this.#sign = this.#now();
    this.#paused = false;
    return woke;
  }

  /** Reads once, unless it is paused or should be, or is reading already. True when anything on the screen may have changed. */
  async read(): Promise<boolean> {
    if (this.#paused || this.#reading) return false;
    const now = this.#now();
    if (now - this.#sign >= QUIET_MS || now - this.#key >= NO_KEY_MS) {
      this.#paused = true;
      return true;
    }
    this.#reading = true;
    this.#reads++;
    try {
      const first = this.#reads === 1;
      const newest = [...this.#asks.values()].reduce((most, a) => Math.max(most, a.at), -Infinity);
      const { rules, rows, signs, brief } = await this.#source(newest === -Infinity ? null : newest);
      this.#rules = rules;
      if (brief) this.#brief = brief;
      // A rule signed while the screen is open is news, as an ask is.
      if (signs) {
        if (!first && signs.some((s) => s.state === "signed" && this.#signs.some((w) => w.id === s.id && w.state === "waits"))) this.#sign = this.#now();
        this.#signs = signs;
      }
      [this.#trouble, this.#why] = [false, null];
      const seen = this.#now();
      for (const { id, ...row } of rows) {
        if (this.#asks.has(id)) continue;
        // What was there before the screen opened is no news.
        this.#asks.set(id, { ...row, seen: first ? Math.min(row.at, seen - 60_000) : seen });
        if (!first) this.#sign = seen;
      }
    } catch (error) {
      // Only words a source marked as fit are ever shown: any other message could hold an address.
      this.#trouble = true;
      this.#why = error instanceof Error && (error as { fit?: unknown }).fit === true ? error.message : null;
    } finally {
      this.#reading = false;
    }
    return true;
  }
}
