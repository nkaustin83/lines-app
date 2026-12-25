// What Needs you and At a glance read, gathered from Lines' own doors on the page: who waits (People), drafts sent to the owner,
// the races, Rules' own items, and the last Brief. Nate's shell order, Dec 16, Parts 0 and 2. A part that could not be read is
// null, so its figure says so, never a number made up. What was read is kept for ten seconds, so the Brief and the glance asking
// at once read once.
import type { RaceDoor } from "../ruleset/race.ts";
import type { SignedLine } from "../ruleset/ruleset.ts";
import type { RaceNow, ShellNow } from "../seam/needs.ts";
import type { Inbox } from "./hosted-place.ts";
import type { PeopleDoor } from "./people-door.ts";

export const BRIEF_TODAY = "/eve/v1/lines/brief-today";
/** The server's own words where it cannot: briefRoute, server/hosted.ts. */
const BRIEF_NOT_READ = "Lines could not read the last Brief.";
const KEEP_MS = 10_000;
/** How long the cards and the glance wait for Rules. After that the rules are said to be not read. */
const RULES_MS = 5_000;

export type ShellParts = {
  readonly owner: boolean;
  readonly ownerId: string;
  readonly people: PeopleDoor | null;
  readonly inbox: Inbox | null;
  readonly race: RaceDoor | undefined;
  /** Rules' items, as Rules shows them. */
  readonly rules: () => readonly { key: string; state: string; signedLines?: readonly SignedLine[] | undefined }[];
  /** Ends when Rules has read what it is reading, with whether it could. The owner's cards need it, and everyone's glance counts the rules. */
  readonly rulesRead?: () => Promise<boolean>;
  readonly get: typeof fetch;
  readonly now?: () => number;
  /** How long the cards wait for Rules, for a test. */
  readonly rulesMs?: number;
};

/** What it says, or false when it fails or takes longer than this. */
const within = (what: Promise<boolean>, ms: number) =>
  new Promise<boolean>((done) => {
    const late = setTimeout(() => done(false), ms);
    void what.catch(() => false).then((v) => (clearTimeout(late), done(v)));
  });

const ruleIdOf = (rule: unknown): string => (rule && typeof rule === "object" && typeof (rule as { id?: unknown }).id === "string" ? (rule as { id: string }).id : "");

/** The last Brief, from the route, or why it could not be read. The Work pane's runs read it: shell Part 3. */
export async function lastBrief(get: typeof fetch, signal?: AbortSignal): Promise<NonNullable<ShellNow["brief"]> | { why: string }> {
  try {
    const res = await get(BRIEF_TODAY, { headers: { accept: "application/json" }, ...(signal ? { signal } : {}) });
    const b = (await res.json()) as Record<string, unknown>;
    if (!res.ok) return { why: typeof b["why"] === "string" ? b["why"] : BRIEF_NOT_READ };
    const at = typeof b["at"] === "string" ? b["at"] : null;
    const n = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
    const [filed, asked] = [n(b["filed"]), n(b["asked"])];
    if (filed === null || asked === null) return { why: BRIEF_NOT_READ };
    const items = (Array.isArray(b["items"]) ? b["items"] : []).flatMap((i: unknown) => {
      const x = (i ?? {}) as Record<string, unknown>;
      return typeof x["subject"] === "string" && typeof x["rule"] === "string" ? [{ subject: x["subject"], rule: x["rule"], pick: typeof x["pick"] === "string" ? x["pick"] : null, filed: x["filed"] === true }] : [];
    });
    const sureNo = n(b["sureNo"]);
    return { at, filed, asked, ...(sureNo === null ? {} : { sureNo }), items };
  } catch {
    return { why: BRIEF_NOT_READ };
  }
}
/** The same for At a glance and Needs you, or null when it could not be read. */
export const briefOf = async (get: typeof fetch): Promise<ShellNow["brief"]> => {
  const b = await lastBrief(get);
  return "why" in b ? null : b;
};

export function shellReader(parts: ShellParts): () => Promise<ShellNow> {
  const clock = parts.now ?? Date.now;
  let kept: { at: number; now: Promise<ShellNow> } | null = null;
  const read = async (): Promise<ShellNow> => {
    const waiting = parts.people
      ? parts.people
          .refresh()
          .then(() => {
            const p = parts.people!.now();
            return p.read && !p.trouble ? p.people.filter((x) => x.role === "waiting").map((x) => ({ id: x.id, name: x.name || x.login || "Someone", since: x.since })) : null;
          })
          .catch(() => null)
      : Promise.resolve([]);
    const sent = parts.inbox
      ? parts.inbox
          .refresh()
          .then((read) => (read ? parts.inbox!.list().map((d) => ({ key: d.id, rule: ruleIdOf(d.rule), by: d.by, at: d.sentAt })) : null))
          .catch(() => null)
      : Promise.resolve([]);
    const races = parts.race
      ? parts.race
          .look()
          .then((l) => ("why" in l ? null : (l.races as unknown as RaceNow[])))
          .catch(() => null)
      : Promise.resolve(null);
    const ruled = parts.rulesRead ? within(parts.rulesRead(), parts.rulesMs ?? RULES_MS) : Promise.resolve(true);
    const [w, s, r, brief, rulesRead] = await Promise.all([waiting, sent, races, briefOf(parts.get), ruled]);
    const rules = parts.rules().flatMap((i) => (i.key.startsWith("rule:") ? [{ id: i.key.slice("rule:".length), state: i.state, signedLines: i.signedLines }] : []));
    return { owner: parts.owner, ownerId: parts.ownerId, readAt: new Date(clock()).toISOString(), waiting: w, sent: s, rules, rulesRead, races: r, brief };
  };
  return () => {
    if (!kept || clock() - kept.at > KEEP_MS) kept = { at: clock(), now: read() };
    return kept.now;
  };
}
