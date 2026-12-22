// What a person keeps follows them, shell Part 5, by planning's shell order in Nate's "now" order of Dec 17: their pins, their notes,
// and what they opened, pinned and unpinned, which Suggested is ranked from. The base keeps each in the browser, under
// wx.lines.<kind>.<person>. This store is the base's store over the browser's own: every write lands in the browser first, as before,
// and then goes to the server, under the person's own account alone, by the orchestrator's decision dec17-notes-who. Their presses
// on cards stay in the browser alone, and Forget takes the Brief's marks out of it with the rest: the orchestrator's decision, Dec 21.
//
// The server is the record. The first time a browser meets it, the browser's own copy becomes the person's. After that, what the
// server holds is what the browser shows, so a Forget on one device clears the others the next time each opens Lines. A write that
// did not reach the server is marked, and sent again the next time this page opens.
import type { KeyStore } from "@wxbase/shell";

import { AT } from "./hosted-place.ts";

export const KINDS = ["pins", "notes", "usage"] as const;
export type Kind = (typeof KINDS)[number];
/** What Forget takes out of this browser: those, and the Brief's marks, Done, Later and first, which are kept in the browser alone. */
export const FORGOTTEN_HERE = [...KINDS, "brief"].map((what) => `wx.lines.${what}`);
/** Of usage, what Suggested is ranked from. The rest stays in this browser. */
const FOLLOWS = new Set(["open", "pin", "unpin"]);
/** As the base keeps them: the newest 500. */
const MOST_USES = 500;

/** The base's key for one kind, for one person, as the mount names it under Lines. */
export const keyOf = (kind: Kind, user: string): string => `wx.lines.${kind}.${user}`;
/** Not under wx., so the base's store passes them by as they are. */
const syncedKey = (user: string) => `lines.kept-synced.${user}`;
const dirtyKey = (user: string) => `lines.kept-dirty.${user}`;

export type KeptDoor = {
  /** The person's own rows, or null when the server could not be read. */
  read(): Promise<Partial<Record<Kind, unknown>> | null>;
  /** Keeps one kind, or takes it away with null. Whether the server kept it. */
  keep(kind: Kind, value: unknown[] | null): Promise<boolean>;
  /** Deletes every row of theirs. Null when done, or why not. */
  forget(): Promise<string | null>;
};

type Use = { did?: unknown; at?: unknown };
const isUse = (u: unknown): u is Use => !!u && typeof u === "object";
const listOf = (raw: string | null): unknown[] | null => {
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};
const follows = (u: unknown) => isUse(u) && typeof u.did === "string" && FOLLOWS.has(u.did);
const byTime = (a: unknown, b: unknown) => Date.parse(String((a as Use).at)) - Date.parse(String((b as Use).at));

/** What the server is sent of one kind: the list as kept, and of usage only what follows the person. Null: nothing to send. */
export function sentOf(kind: Kind, raw: string | null): unknown[] | null {
  const list = listOf(raw);
  if (list === null) return null;
  return kind === "usage" ? list.filter(follows).slice(-MOST_USES) : list;
}

/** The server's uses, with this browser's own presses on cards, which never left it, in time order, the newest 500. */
export function usesWith(theirs: unknown, here: string | null): unknown[] {
  const kept = Array.isArray(theirs) ? theirs.filter(follows) : [];
  const own = (listOf(here) ?? []).filter((u) => !follows(u));
  return [...kept, ...own].sort(byTime).slice(-MOST_USES);
}

export type FollowingStore = KeyStore & {
  /** Reads the server once, before the mount reads the store. A server that does not answer leaves the browser's copy as it is. */
  start(): Promise<void>;
  /** Sends every write still waiting. */
  flush(): Promise<void>;
  /** Forgets all of it: the server's rows, then this browser's copy, and the Brief's marks here. Null when done, or why not. */
  forget(): Promise<string | null>;
};

export function followingStore(base: KeyStore, user: string, door: KeptDoor, { waitMs = 800 }: { waitMs?: number } = {}): FollowingStore {
  const kindOf = (key: string): Kind | null => KINDS.find((k) => keyOf(k, user) === key) ?? null;
  const dirty = (): Set<Kind> => new Set((listOf(base.getItem(dirtyKey(user))) ?? []).filter((k): k is Kind => (KINDS as readonly unknown[]).includes(k)));
  const mark = (kind: Kind, on: boolean) => {
    const d = dirty();
    if (on) d.add(kind);
    else d.delete(kind);
    if (d.size) base.setItem(dirtyKey(user), JSON.stringify([...d]));
    else base.removeItem(dirtyKey(user));
  };
  const send = async (kind: Kind) => {
    const raw = base.getItem(keyOf(kind, user));
    // A value that is not a list is not one the base wrote: it stays in the browser, and nothing is sent.
    if (raw !== null && listOf(raw) === null) return;
    mark(kind, true);
    if (await door.keep(kind, sentOf(kind, raw)).catch(() => false)) mark(kind, false);
  };
  const timers = new Map<Kind, ReturnType<typeof setTimeout>>();
  const later = (kind: Kind) => {
    mark(kind, true);
    const was = timers.get(kind);
    if (was) clearTimeout(was);
    timers.set(
      kind,
      setTimeout(() => {
        timers.delete(kind);
        void send(kind);
      }, waitMs),
    );
  };

  return {
    getItem: (key) => base.getItem(key),
    setItem(key, value) {
      base.setItem(key, value);
      const kind = kindOf(key);
      if (kind) later(kind);
    },
    removeItem(key) {
      base.removeItem(key);
      const kind = kindOf(key);
      if (kind) later(kind);
    },
    async start() {
      const theirs = await door.read().catch(() => null);
      if (!theirs) return;
      const met = base.getItem(syncedKey(user)) === "1";
      const waiting = dirty();
      for (const kind of KINDS) {
        const key = keyOf(kind, user);
        const here = base.getItem(key);
        // A write here that never reached the server is the newer: it goes now.
        if (waiting.has(kind)) await send(kind);
        else if (theirs[kind] !== undefined) base.setItem(key, JSON.stringify(kind === "usage" ? usesWith(theirs[kind], here) : theirs[kind]));
        // The first time this browser meets the server, its own copy becomes the person's.
        else if (!met) {
          if (sentOf(kind, here)?.length) await send(kind);
        }
        // The server holds none: forgotten, or taken away elsewhere. Only what never left this browser stays.
        else if (here !== null) {
          const own = kind === "usage" ? usesWith([], here) : [];
          if (own.length) base.setItem(key, JSON.stringify(own));
          else base.removeItem(key);
        }
      }
      base.setItem(syncedKey(user), "1");
    },
    async flush() {
      const kinds = [...timers.keys()];
      for (const k of kinds) clearTimeout(timers.get(k));
      timers.clear();
      for (const k of kinds) await send(k);
    },
    async forget() {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      const why = await door.forget().catch(() => "This Lines did not answer, so nothing was forgotten. Try again.");
      if (why) return why;
      for (const what of FORGOTTEN_HERE) base.removeItem(`${what}.${user}`);
      base.removeItem(dirtyKey(user));
      return null;
    },
  };
}

const NO_ANSWER = "This Lines did not answer, so nothing was forgotten. Try again.";

/** The server's side of it, through the page's own fetch. */
export function keptDoor(get: typeof fetch): KeptDoor {
  const post = async (body: object) => {
    try {
      const res = await get(AT.kept, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
      return { ok: res.ok, b: ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
    } catch {
      return null;
    }
  };
  return {
    async read() {
      try {
        const res = await get(AT.kept, { headers: { accept: "application/json" } });
        if (!res.ok) return null;
        const b = (await res.json()) as { kept?: unknown };
        return b.kept && typeof b.kept === "object" ? (b.kept as Partial<Record<Kind, unknown>>) : null;
      } catch {
        return null;
      }
    },
    async keep(kind, value) {
      return (await post({ do: "keep", kind, value }))?.ok === true;
    },
    async forget() {
      const got = await post({ do: "forget" });
      if (got?.ok && got.b["forgot"] === true) return null;
      return typeof got?.b["why"] === "string" ? got.b["why"] : NO_ANSWER;
    },
  };
}
