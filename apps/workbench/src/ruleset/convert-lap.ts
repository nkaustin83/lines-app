// Convert as a lap: what is known of one press of Convert, sector by sector, and nothing of how it is drawn. Nate's words, Dec 18:
// "We need an animation to play when convert is clicked - it takes time and right now the user looks at nothing. Something similar to
// the race." A sector for each real step, and a gate is crossed only when that step answers.
//
// Pure, but for the keeper at the end, which holds the laps of this page. The drawing is ConvertLap, in convert-lap-view.tsx, his pick D,
// so another drawing changes nothing here. A lap is gone with the page: only its splits are kept, for the pace of the next one, and
// whose turn it is of the tracks.

export type Sector = 1 | 2 | 3 | 4;
/** What the server measured of its own work, in ms: the rules read again, the rule accepted, and the commit made. */
export type ServerSplits = { readonly read: number; readonly accept: number; readonly commit: number };
/**
 * One thing the door says of a press. `over` lets the lap go, since the rule's row now says it better: after a merge, or another press.
 */
export type LapEvent = { readonly sector: Sector; readonly state: "start" | "end" | "stopped" | "held" | "over"; readonly at: number; readonly why?: string; readonly url?: string; readonly splits?: ServerSplits };
export type LapListener = (e: LapEvent) => void;

type Sec =
  | { readonly at: "waits" }
  | { readonly at: "runs"; readonly since: number; readonly url?: string | undefined }
  | { readonly at: "done"; readonly split: number; readonly parts?: ServerSplits | undefined }
  | { readonly at: "stopped"; readonly split: number; readonly why: string }
  | { readonly at: "held"; readonly url?: string | undefined };
/** A lap, as the events so far make it. `sectors` is how many this place has: 4 where a deploy follows, 3 in the lab or a folder. */
export type Lap = { readonly sectors: 3 | 4; /** When the first sector began. */ readonly from: number | null; readonly secs: readonly Sec[] };

export const newLap = (sectors: 3 | 4): Lap => ({ sectors, from: null, secs: Array.from({ length: sectors }, () => ({ at: "waits" })) });

/** The lap after one event, or null once it is let go. One that does not follow from what came before changes nothing. */
export function onLap(lap: Lap, e: LapEvent): Lap | null {
  if (e.state === "over") return null;
  const i = e.sector - 1;
  const sec = lap.secs[i];
  if (!sec) return lap;
  const put = (s: Sec): Lap => ({ ...lap, from: lap.from ?? e.at, secs: lap.secs.map((x, n) => (n === i ? s : x)) });
  const reached = lap.secs.slice(0, i).every((s) => s.at === "done");
  if (e.state === "start") return sec.at === "waits" && reached ? put({ at: "runs", since: e.at, url: e.url }) : lap;
  if (e.state === "held") return (sec.at === "waits" || sec.at === "runs") && reached ? put({ at: "held", url: e.url }) : lap;
  if (sec.at !== "runs") return lap;
  const split = Math.max(0, e.at - sec.since);
  return put(e.state === "end" ? { at: "done", split, parts: e.splits } : { at: "stopped", split, why: e.why ?? "" });
}

/** With no lap of this place kept, the times planning read from Nate's two Converts of Dec 18, in ms. */
export const FIRST_PACE: readonly number[] = [2_000, 5_000, 2_000, 21_000];
const KEPT = 5;
/** How far into a running sector the car may go before that sector's answer. */
const SHORT_OF_THE_GATE = 0.9;
/** Past this many times its pace, a step is said to be still going. */
const LATE = 1.5;

/** The pace of each sector: the middle one of the laps kept, so one slow deploy does not set it. */
export const paceOf = (past: readonly (readonly number[])[]): readonly number[] =>
  FIRST_PACE.map((first, i) => {
    const all = past.flatMap((l) => (l[i] !== undefined && l[i] > 0 ? [l[i]] : [])).sort((a, b) => a - b);
    return all[Math.floor(all.length / 2)] ?? first;
  });

export type LapNow = {
  /** Sectors done, and how far into the one after them the car is, from 0 to 0.9. */
  readonly done: number;
  readonly into: number;
  /** From 0 at the flag to 1, round to it again. It passes a gate only once the sector before it is done. */
  readonly place: number;
  /** What the working sectors took, so far, in ms. A wait for a merge is not in it. */
  readonly total: number;
  /** The lap's clock: from the press while it runs, and the lap's own time once it does not. */
  readonly clock: number;
  /** How long the running one has run, in ms. */
  readonly running: number | null;
  readonly late: boolean;
  readonly at: "runs" | "held" | "stopped" | "finished";
};
export function lapNow(lap: Lap, now: number, pace: readonly number[]): LapNow {
  const done = lap.secs.filter((s) => s.at === "done").length;
  const next = lap.secs[done];
  const split = next?.at === "runs" ? Math.max(0, now - next.since) : next?.at === "stopped" ? next.split : 0;
  const expected = pace[done] ?? FIRST_PACE[done] ?? 1;
  const into = split > 0 ? SHORT_OF_THE_GATE * (1 - Math.exp(-split / expected)) : 0;
  const total = lap.secs.reduce((n, s) => n + (s.at === "done" ? s.split : 0), 0) + split;
  return {
    done,
    into,
    place: (done + into) / lap.sectors,
    total,
    clock: next?.at === "runs" ? Math.max(0, now - (lap.from ?? now)) : total,
    running: next?.at === "runs" ? split : null,
    late: next?.at === "runs" && split > expected * LATE,
    at: done === lap.sectors ? "finished" : next?.at === "held" || next?.at === "stopped" ? next.at : "runs",
  };
}

/** The time a lap is drawn at: twice a second from its press, as an E Ink page is refreshed, and never between. */
export const DRAWN_EVERY_MS = 500;
export const drawnAt = (lap: Lap, now: number): number => (lap.from === null ? now : lap.from + Math.floor(Math.max(0, now - lap.from) / DRAWN_EVERY_MS) * DRAWN_EVERY_MS);

/** A sector's cells on the board, of sixteen. One that runs never fills its last, and one that has begun always has one. */
export const CELLS = 16;
export function cellsOf(lap: Lap, sector: Sector, now: LapNow): { readonly solid: number; readonly dithered: number } {
  const at = lap.secs[sector - 1]?.at;
  if (at === "done") return { solid: CELLS, dithered: 0 };
  return { solid: 0, dithered: at === "runs" || at === "stopped" ? Math.min(CELLS - 1, Math.max(1, Math.round((now.into / SHORT_OF_THE_GATE) * CELLS * 0.94))) : 0 };
}

/**
 * Whether the board may flash now, after these flashes. Quick flashes can hurt people who are sensitive to them, so never more than three
 * in any one second, whatever closes: the orchestrator's call of Dec 19.
 */
export const mayFlash = (before: readonly number[], now: number): boolean => before.filter((t) => now - t < 1000).length < 3;

/** What each sector is, in words. Only where a commit follows does the second one commit. */
export const stepOf = (sector: Sector, sectors: 3 | 4): string => (["Read your rules", sectors === 4 ? "Accept and commit" : "Accept and save", "Read it back", "Deploy"] as const)[sector - 1]!;

/** 0:29.0, as the clock and the tower show it. */
export const tenths = (ms: number): string => {
  const t = Math.max(0, Math.floor(ms / 100));
  return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, "0")}.${t % 10}`;
};
/** The whole lap's time, once it is over: 0:29, and 0:00.3 for one that took less than ten seconds, which whole seconds would make 0:00. */
export const lapTime = (ms: number): string => {
  if (ms < 10_000) return tenths(ms);
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The server's own splits, from its Server-Timing header, or nothing where any of the three is not there. */
export function splitsOf(header: string | null | undefined): ServerSplits | undefined {
  const got = new Map((header ?? "").split(",").flatMap((part) => {
    const [name, ...more] = part.split(";").map((s) => s.trim());
    const dur = more.map((m) => /^dur="?([0-9]+(?:\.[0-9]+)?)"?$/.exec(m)?.[1]).find((d) => d !== undefined);
    return name && dur !== undefined ? [[name, Number(dur)] as const] : [];
  }));
  const [read, accept, commit] = [got.get("read"), got.get("accept"), got.get("commit")];
  return read === undefined || accept === undefined || commit === undefined ? undefined : { read, accept, commit };
}

/** What tells a lap, from inside a press. It remembers the sector it is in, so a refusal stops that one. With no one to hear, it says nothing. */
export type Teller = {
  start(sector: Sector, more?: { url?: string | null }): void;
  end(more?: { splits?: ServerSplits | undefined }): void;
  stop(why: string): void;
  hold(sector: Sector, url: string | null): void;
  over(): void;
};
export function tellerOf(hear: LapListener | undefined, clock: () => number = () => Date.now()): Teller {
  let open: Sector | null = null;
  let last: Sector = 1;
  const say = (e: Omit<LapEvent, "at">) => hear?.({ ...e, at: clock() });
  return {
    start(sector, { url } = {}) {
      open = last = sector;
      say({ sector, state: "start", ...(url ? { url } : {}) });
    },
    end({ splits } = {}) {
      if (open === null) return;
      say({ sector: open, state: "end", ...(splits ? { splits } : {}) });
      open = null;
    },
    stop(why) {
      if (open === null) return;
      say({ sector: open, state: "stopped", why });
      open = null;
    },
    hold(sector, url) {
      last = sector;
      open = null;
      say({ sector, state: "held", ...(url ? { url } : {}) });
    },
    over() {
      open = null;
      say({ sector: last, state: "over" });
    },
  };
}

/** A lap on this page: whose, where it was pressed, what the press said when it was done, and the pace it is drawn at. */
export type Running = { readonly id: string; readonly key: string; readonly lap: Lap; readonly says: string | null; readonly pace: readonly number[]; /** Which lap of this place it is, counted on this device: the tracks go round by it. */ readonly turn: number; /** When a sector last closed. */ readonly closed: number | null };

/**
 * The key of the item whose row a lap shows on, or null where none is there. It starts on the draft's row, and when that draft goes, the
 * rule's own row has it. A draft sent by another is taken in as it is pressed, under a new key.
 */
export function rowOf(run: Pick<Running, "id" | "key">, items: readonly { key: string; state: string; rule: { id: string } }[]): string | null {
  const its = items.filter((i) => i.rule.id === run.id);
  return (its.find((i) => i.key === run.key) ?? (run.key.startsWith("sent:") ? its.find((i) => i.state === "draft") : undefined) ?? its.find((i) => i.state !== "draft"))?.key ?? null;
}

type Store = Pick<Storage, "getItem" | "setItem">;
const past = (store: Store, key: string): number[][] => {
  try {
    const v: unknown = JSON.parse(store.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((l): l is number[] => Array.isArray(l) && l.every((n) => typeof n === "number" && Number.isFinite(n))) : [];
  } catch {
    return [];
  }
};

export type Press = { readonly hear: LapListener; /** Whether a lap began at all: a press refused at once has none. */ began(): boolean; says(words: string): void; drop(): void };
export type LapKeeper = {
  now(): readonly Running[];
  listen(heard: () => void): () => void;
  begin(id: string, key: string): Press;
  /** Lets a rule's lap go: another press on it says its own. */
  drop(id: string): void;
  /** Once for each lap that has reached the rule's own row: that row comes into view then, and never again by itself. */
  arrives(id: string): boolean;
};
/** The next turn of the tracks, and the one after it kept for the next lap. */
const takeTurn = (store: Store, key: string): number => {
  const at = Number(store.getItem(key) ?? 0);
  const turn = Number.isSafeInteger(at) && at >= 0 ? at : 0;
  store.setItem(key, String(turn + 1));
  return turn;
};
/** The laps of this page, one for each rule, the newest press of it. The splits of each that finished are kept in `store`, the last five. */
export function lapKeeper({ sectors, now = () => sectors, key: kept }: { sectors: 3 | 4; /** As this press finds it, where a read may change it. */ now?: (() => 3 | 4) | undefined; key: string }, store: Store): LapKeeper {
  let runs: readonly Running[] = [];
  const ears = new Set<() => void>();
  const arriving = new Set<string>();
  const set = (next: readonly Running[]) => {
    runs = next;
    for (const e of ears) e();
  };
  return {
    now: () => runs,
    listen: (e) => {
      ears.add(e);
      return () => void ears.delete(e);
    },
    begin(id, key) {
      // The one this press made, as it is now: a later press of the same rule takes its place, and this one is heard no more.
      let mine: Running | null = null;
      let began = false;
      const here = () => mine !== null && runs.includes(mine);
      const put = (next: Running | null) => {
        const rest = runs.filter((r) => r.id !== id);
        mine = next;
        set(next ? [...rest, next] : rest);
      };
      return {
        hear(e) {
          if (!began) {
            began = true;
            const lap = onLap(newLap(now()), e);
            arriving.delete(id);
            return put(lap ? { id, key, lap, says: null, pace: paceOf(past(store, kept)), turn: takeTurn(store, `${kept}.turn`), closed: null } : null);
          }
          if (!here()) return;
          const lap = onLap(mine!.lap, e);
          if (lap === mine!.lap) return;
          // Done or stopped there, the yes is saved: the form closes, and the lap goes on in Rules.
          if (lap && e.sector === 3 && e.state !== "start") arriving.add(id);
          if (lap && lapNow(lap, e.at, mine!.pace).at === "finished") store.setItem(kept, JSON.stringify([...past(store, kept), lap.secs.map((s) => (s.at === "done" ? Math.round(s.split) : 0))].slice(-KEPT)));
          put(lap ? { ...mine!, lap, closed: e.state === "end" ? e.at : mine!.closed } : null);
        },
        began: () => began,
        says: (words) => (here() ? put({ ...mine!, says: words }) : undefined),
        drop: () => (here() ? put(null) : undefined),
      };
    },
    drop: (id) => (runs.some((r) => r.id === id) ? set(runs.filter((r) => r.id !== id)) : undefined),
    arrives: (id) => arriving.delete(id),
  };
}
