// A day of a Lines, as the pit wall knows it: its rules, and each ask's row. A row is when, which application, the rule, the model, how it
// ended and the cost, which is all Lines keeps of an ask: never what was asked, and never which way a rule answered. Here it is worked out
// what the screen says at a moment. No framework, no file and no database is here.
export interface WallRule {
  readonly id: string;
  readonly type: "Sort" | "Flag" | "Rate";
  /** What it may do now. Only a signed one answers an application. */
  readonly state: "signed" | "no line" | "off" | "draft";
  /** A race proposed lines for it that its owner has not answered, as the Sign screen says. */
  readonly waits?: boolean;
  /** The model its line is signed for. */
  readonly model: string | null;
}

/** How an ask ends, word for word as the workbench keeps it. */
export type Ended = "sure" | "likely" | "approval required" | "not on" | "failed" | "stopped";
export interface Ask {
  readonly at: number;
  /** When this screen first saw it. Asks that came with one read came at one moment. */
  readonly seen: number;
  readonly from: string;
  readonly rule: string | null;
  readonly model: string | null;
  readonly ended: Ended;
  /** Null where the gateway gave no cost. */
  readonly costUsd: number | null;
}
export interface Day {
  readonly rules: readonly WallRule[];
  /** Oldest first. */
  readonly asks: readonly Ask[];
}

export interface TowerRow {
  readonly rule: WallRule;
  readonly asks: number;
  /** Its place on the tower, from 0, and where it glides from. */
  readonly place: number;
  readonly was: number;
  /** One of the newest asks was its own. */
  readonly fresh: boolean;
}
export interface Wall {
  readonly tower: readonly TowerRow[];
  /** Newest first. */
  readonly feed: readonly (Ask & { readonly fresh: boolean })[];
  /** Asks in each of the last thirty minutes, oldest first. The last is the minute that is running. */
  readonly minutes: readonly number[];
  readonly asked: number;
  readonly spentUsd: number;
  /** Asks whose cost the gateway did not say, so what was spent is at least the sum. */
  readonly unsaid: number;
  readonly leftToAPerson: number;
  /** Asks that named no rule there is: they are in no rule's count. */
  readonly unruled: number;
  /** How long ago the newest ask was seen, or null before the first. */
  readonly since: number | null;
}

export const MINUTES = 30;
const MINUTE = 60_000;

/** The start of this day, by the clock of the machine it is read on. */
export function dayStart(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** The same rule reads the same on the wall as on Sign: where its lines wait for a yes there, they do here. */
export const withWaits = (rules: readonly WallRule[], signs: readonly { readonly id: string; readonly state: string }[]): readonly WallRule[] =>
  rules.map((r) => (signs.some((s) => s.id === r.id && s.state === "waits") ? { ...r, waits: true } : r));

const STATES: Readonly<Record<WallRule["state"], number>> = { signed: 0, "no line": 1, off: 2, draft: 3 };
/** Most asked first. Where two are level, a signed rule first, and then as they are listed. */
function places(rules: readonly WallRule[], asks: readonly Ask[]): { readonly order: readonly number[]; readonly counts: ReadonlyMap<string, number> } {
  const counts = new Map<string, number>();
  for (const a of asks) if (a.rule !== null) counts.set(a.rule, (counts.get(a.rule) ?? 0) + 1);
  const of = (i: number) => counts.get(rules[i]!.id) ?? 0;
  const order = rules.map((_, i) => i).sort((a, b) => of(b) - of(a) || STATES[rules[a]!.state] - STATES[rules[b]!.state] || a - b);
  return { order, counts };
}

/** What the pit wall says at this moment. An ask not seen yet is not there. */
export function wallAt({ rules, asks }: Day, now: number): Wall {
  const start = dayStart(now);
  const today = asks.filter((a) => a.at >= start && a.seen <= now);
  const newest = today.reduce((most, a) => Math.max(most, a.seen), -Infinity);
  const is = places(rules, today);
  const before = places(rules, today.filter((a) => a.seen < newest));
  const tower = is.order.map((i, place): TowerRow => {
    const rule = rules[i]!;
    return { rule, asks: is.counts.get(rule.id) ?? 0, place, was: before.order.indexOf(i), fresh: today.some((a) => a.seen === newest && a.rule === rule.id) };
  });
  const first = Math.floor(now / MINUTE) - MINUTES + 1;
  const minutes = Array.from({ length: MINUTES }, () => 0);
  // The half hour may begin before midnight, so it looks at every ask there is.
  for (const a of asks) {
    const k = Math.floor(a.at / MINUTE) - first;
    if (a.seen <= now && k >= 0 && k < MINUTES) minutes[k]!++;
  }
  return {
    tower,
    feed: [...today].sort((a, b) => b.at - a.at).map((a) => ({ ...a, fresh: a.seen === newest })),
    minutes,
    asked: today.length,
    spentUsd: today.reduce((sum, a) => sum + (a.costUsd ?? 0), 0),
    unsaid: today.filter((a) => a.costUsd === null).length,
    leftToAPerson: today.filter((a) => a.ended === "approval required").length,
    unruled: today.filter((a) => !rules.some((r) => r.id === a.rule)).length,
    since: newest === -Infinity ? null : now - newest,
  };
}
