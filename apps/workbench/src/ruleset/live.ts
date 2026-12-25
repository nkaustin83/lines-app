// Lines is updating: which rules the running Lines does not hold yet, and when it does. A yes on the web is a commit, and the next deploy
// carries it. The orchestrator's call, dec18-h-updating, Dec 18: after Accept and after Sign the rule says Lines is updating, then says
// when it is live; and a race waits for it, for three minutes at most, so it never locks anyone out. No time is ever promised.
//
// The server says which rules are behind: server/running.ts. Where it cannot, on a laptop or in the lab, there is nothing to say, and
// nothing waits.

/** updating: the running Lines does not have it yet. live: it did not, and now it does. slow: it has been long, so look at the deploy. */
export type Live = { readonly at: "updating" | "live" | "slow"; /** When the change was made, in ms. */ readonly since: number };

/** How long a race waits for an update, at most. */
export const RACE_WAITS_MS = 3 * 60_000;
/** Past this, an update that has not come is said to be late. */
export const SLOW_MS = 10 * 60_000;
const EVERY_MS = 5_000;

/** The newest change the running Lines does not have yet: which rule's, and when. Every deploy is of the whole Lines, so any of them counts. */
export type Updating = { readonly rule: string; readonly since: number };
/** Until when a race waits, in ms, or null when it need not: for any rule's change, since any of them ends in a deploy that could cut it off. */
export const raceWaitsUntil = (updating: Updating | null | undefined): number | null => (updating ? updating.since + RACE_WAITS_MS : null);

type Told = { signed: boolean; runs: boolean; /** It runs only when asked. */ asked?: boolean; /** The owner reads it, who alone signs, and whose Vercel it is. */ mine: boolean };
/** What a rule's row says of it. `signed` is whether it has signed lines; `runs` whether it is on and accepted. */
export function liveWords(live: Live | undefined, id: string, { signed, runs, asked = false, mine }: Told): string | null {
  if (!live) return null;
  if (live.at === "updating") return "Lines is updating with this change. You can keep working.";
  if (live.at === "slow") return `The running Lines does not have this change yet. ${mine ? "Look" : "The owner can look"} at its last deploy on Vercel.`;
  if (!runs) return "Lines has this change now.";
  const next = liveNext({ signed, runs, asked, mine });
  return `${id} is live.${next ? ` ${next}` : ""}`;
}
/** What can be done with a rule that is live, or nothing: the row says it, and so does the lap that ended there. */
export const liveNext = ({ signed, runs, asked = false, mine }: Told): string | null => (!runs ? null : signed ? "Your coding agent can ask it now." : asked ? `Your coding agent can ask it once ${mine ? "you sign" : "the owner signs"} its lines.` : null);

/** When a change that came by a pull request was first seen on the branch, for each rule: kept, so a reload does not start its clock again. */
export type Seen = { read(): unknown; keep(seen: Record<string, { yes: number; at: number; in: boolean }>): void };

type Given = {
  seen?: Seen | undefined;
  /** Asks the server which rules are behind. Null when it did not answer, or cannot say. */
  ask(): Promise<readonly string[] | null>;
  changed(): void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
};
export type LiveWatch = {
  of(id: string): Live | undefined;
  /** The newest change still on its way, of any rule. One that is late is not waited for. */
  updating(): Updating | null;
  /** Asks at once and not at the next turn: another watch saw the deploy come. */
  look(): Promise<void>;
  /** A press was made here for this rule, so what is said of it starts again. */
  pressed(id: string): void;
  /** The rules were read: which are behind, and when each was last given a yes. */
  /**
   * `merged` is true where a yes goes into a pull request. Its own time is then the press, which may be long before the merge that starts
   * the deploy, so a change counts from when this page first sees it on the branch.
   */
  read(behind: readonly string[] | null | undefined, yesAt: (id: string) => number | null, merged?: boolean): void;
};

export function liveWatch({ ask, changed, seen, now = () => Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Given): LiveWatch {
  const held = new Map<string, Live>();
  const pressedAt = new Map<string, number>();
  let asking = false;
  const was = seen?.read();
  const first: Record<string, { yes: number; at: number; in: boolean }> = Object.fromEntries(Object.entries(was && typeof was === "object" ? was : {}).filter(([, s]) => typeof s?.yes === "number" && typeof s?.at === "number" && typeof s?.in === "boolean"));
  const late = (since: number): Live => ({ at: now() - since > SLOW_MS ? "slow" : "updating", since });
  /** Each rule that was behind and is not any more is live. One that is behind still may be late by now. */
  const settle = (behind: readonly string[]) => {
    for (const [id, l] of held) if (l.at !== "live") held.set(id, behind.includes(id) ? late(l.since) : { at: "live", since: l.since });
  };
  const going = () => [...held.values()].some((l) => l.at === "updating");
  const look = async () => {
    const behind = await ask().catch(() => null);
    settle(behind ?? [...held.keys()]);
    changed();
  };
  const poll = async () => {
    if (asking) return;
    asking = true;
    while (going()) {
      await wait(EVERY_MS);
      // It may have come in while this waited: then there is nothing to ask.
      if (going()) await look();
    }
    asking = false;
  };
  return {
    of: (id) => held.get(id),
    updating: () => [...held].reduce<Updating | null>((newest, [rule, l]) => (l.at === "updating" && (!newest || l.since > newest.since) ? { rule, since: l.since } : newest), null),
    look: () => (going() ? look() : Promise.resolve()),
    pressed(id) {
      pressedAt.set(id, now());
      held.delete(id);
    },
    read(behind, yesAt, merged = false) {
      if (!behind) return;
      settle(behind);
      if (merged) {
        for (const id of behind) {
          const [yes, s, here] = [yesAt(id) ?? 0, first[id], held.get(id)];
          // One server may be old for a moment after another is new: the same yes, seen in, stays in on this page.
          if (here?.at === "live" && s?.yes === yes) continue;
          if (!s || s.yes !== yes || s.in) first[id] = { yes, at: now(), in: false };
          held.set(id, late(Math.min(now(), first[id]!.at)));
        }
        for (const [id, s] of Object.entries(first)) if (!behind.includes(id)) first[id] = { ...s, in: true };
        seen?.keep(first);
        void poll();
        return;
      }
      for (const id of behind) {
        // This page's clock may be behind the server's: a change is never from later than now.
        const since = Math.min(now(), Math.max(yesAt(id) ?? 0, pressedAt.get(id) ?? 0) || now());
        const was = held.get(id);
        // One server may be old for a moment after another is new: what was live stays live until something new is pressed.
        if (!was || (was.at === "live" && since > was.since)) held.set(id, late(since));
      }
      void poll();
    },
  };
}
