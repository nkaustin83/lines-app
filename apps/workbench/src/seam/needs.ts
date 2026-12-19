// Needs you and At a glance, by Nate's shell order, Dec 16, Parts 0 and 2: what waits on the owner, and figures read from what Lines
// keeps. Each card and each figure opens a float of its own here, which says what it counts and where to act on it. The base can
// open only a float (door 20, docs/handoff/door-missing.md), so the yes and the signing stay where they are, his own presses.
// No model is called, and a figure with nothing to count says so in words, never a number made up.
import { linesOfModel, type RacedSide, type Side } from "../ruleset/race.ts";
import type { SignedLine } from "../ruleset/ruleset.ts";
import { linesShort, oneSided, type SidedLine } from "../ruleset/types.ts";
import type { Card, EntityView, Evidence, Feed, Glance, Pointer, Ref, Row } from "@wxbase/contracts";

const APP = "lines";

/** What the page knows now, read from Lines' own routes. A part that could not be read is null, and says so. */
export type ShellNow = {
  /** The one looking is the owner: only then does anything wait on them. */
  readonly owner: boolean;
  /** The owner's id, as the Brief knows the one looking. */
  readonly ownerId: string;
  readonly readAt: string;
  /** People whose accounts wait for the owner's yes. */
  readonly waiting: readonly { id: string; name: string; since: string }[] | null;
  /** Drafts a member sent the owner. */
  readonly sent: readonly { key: string; rule: string; by: string; at: string }[] | null;
  /** The rules, as Rules reads them: each one's state, and its signed line. */
  readonly rules: readonly { id: string; state: string; signedLines?: readonly SignedLine[] | undefined }[];
  /** The latest races, newest first, as the race panel reads them. */
  readonly races: readonly RaceNow[] | null;
  /** The last Brief: when, and how many it filed and asked; null `at` when none has run. */
  readonly brief: { at: string | null; filed: number; asked: number; sureNo?: number | undefined; items: readonly { subject: string; rule: string; pick: string | null; filed: boolean }[] } | null;
};
export type RaceNow = {
  id: string;
  rule: string;
  endedAt: string | null;
  run: { spentUsd: number; /** When it ran, as a line signed from it says it was measured. */ ranAt?: string; models: readonly { id: string; asked: number; right: number; rightRate: number | null; line: SidedLine | null; sides?: Readonly<Record<Side, RacedSide>> }[] } | null;
};

const ref = (type: string, id: string, label: string): Ref => ({ app: APP, type, id, label });
export const REFS = {
  people: ref("people", "waiting", "People waiting"),
  sent: (key: string, rule: string) => ref("sent", key, `${rule || "A draft"}, sent to you`),
  race: (rule: string) => ref("race", rule, `${rule}'s last race`),
  waitingAll: ref("glance", "waiting", "Waiting for your yes"),
  rules: ref("glance", "rules", "Rules, signed and drafts"),
  brief: ref("glance", "brief", "The last Brief"),
  rule: (id: string) => ref("rule", id, id),
} as const;

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const money = (usd: number) => (usd < 0.01 ? `${(usd * 100).toFixed(2)} cents` : `$${usd.toFixed(2)}`);
const pct = (r: number | null) => (r === null ? "none" : `${Math.floor(r * 100)}%`);

/**
 * A race's best model's proposed lines, when they differ from the rule's signed ones: the lines that wait for the owner's signing. A race
 * the owner signed from waits on nothing more: a side of a Flag they left out was their own choice. Nor does one brought here from a
 * laptop, which proposes none.
 */
export function proposedOf(now: ShellNow): { race: RaceNow; model: string; lines: readonly SidedLine[] }[] {
  const out: { race: RaceNow; model: string; lines: readonly SidedLine[] }[] = [];
  const seen = new Set<string>();
  for (const race of now.races ?? []) {
    if (seen.has(race.rule) || !race.run) continue;
    seen.add(race.rule);
    const rule = now.rules.find((r) => r.id === race.rule);
    if (!rule || rule.state === "draft") continue;
    const best = [...race.run.models].filter((m) => linesOfModel(m).length).sort((a, b) => (b.rightRate ?? 0) - (a.rightRate ?? 0))[0];
    if (!best) continue;
    const lines = linesOfModel(best);
    const signed = rule.signedLines ?? [];
    if (race.run.ranAt && signed.some((s) => s.measuredAt === race.run?.ranAt)) continue;
    if (lines.every((l) => signed.some((s) => s.model === best.id && s.answer === l.answer && s.call === l.call && s.file === l.file))) continue;
    out.push({ race, model: best.id, lines });
  }
  return out;
}

const evidence = (source: string, asOf: string): Evidence => ({ source, asOf, by: "system", stale: false });
const OPEN = { id: "open", verb: "Open", effect: { reach: "nothing" }, takeBack: { way: "none" } } as const;

/** Needs you: a card for each thing that waits on the owner. For anyone else, none. The Brief ends each title with its own period. */
export function feedOf(now: ShellNow): Feed {
  const cards: Card[] = [];
  if (now.owner) {
    let rank = 0;
    for (const p of now.waiting ?? [])
      cards.push({ id: `waiting-${p.id}`, kind: "person", rank: rank++, since: p.since, section: "decide", band: "likely", title: `${p.name} asks to join this Lines, and waits for your yes`, about: [REFS.people], evidence: [evidence("Lines' accounts", now.readAt)], rows: [], call: { says: "Open People in Rules, and say Member, Admin, or No.", action: OPEN }, alternates: [], waitsOn: { who: now.ownerId } });
    for (const d of now.sent ?? [])
      cards.push({ id: `sent-${d.key}`, kind: "draft", rank: rank++, since: d.at, section: "decide", band: "likely", title: `${d.by} sent you a draft, ${d.rule || "with no id yet"}, to change or convert`, about: [REFS.sent(d.key, d.rule)], evidence: [evidence("Drafts sent to the owner", now.readAt)], rows: [], call: { says: "Open it in Rules, where Keep writing and Convert are.", action: OPEN }, alternates: [], waitsOn: { who: now.ownerId } });
    for (const p of proposedOf(now))
      cards.push({ id: `lines-${p.race.id}`, kind: "lines", rank: rank++, ...(p.race.endedAt ? { since: p.race.endedAt } : {}), section: "decide", band: "likely", title: `${p.race.rule}'s race proposes lines for ${p.model}, ${linesShort(p.lines)}, not yet signed`, about: [REFS.race(p.race.rule)], evidence: [evidence(`The race of ${p.race.endedAt ? when(p.race.endedAt) : "now"}`, now.readAt)], rows: [], call: { says: "Open its race in Rules, where Sign these lines is.", action: OPEN }, alternates: [], waitsOn: { who: now.ownerId } });
  }
  return { app: APP, asOf: now.readAt, cards };
}

/** At a glance: each figure read from what Lines keeps, opening what it counts. */
export function glanceOf(now: ShellNow): Glance[] {
  const figures: Glance[] = [];
  if (now.owner) {
    const n = (now.waiting?.length ?? 0) + (now.sent?.length ?? 0) + proposedOf(now).length;
    const unread = now.waiting === null || now.sent === null || now.races === null;
    figures.push(unread && n === 0 ? { label: "Waiting for your yes", value: "Not read", reading: "Lines could not read what waits on you just now.", opens: REFS.waitingAll } : { label: "Waiting for your yes", value: n, reading: n ? "people, drafts, and lines that wait on you" : "nothing waits on you", opens: REFS.waitingAll });
  }
  const signed = now.rules.filter((r) => r.state === "signed").length;
  const drafts = now.rules.filter((r) => r.state === "draft").length;
  figures.push(now.rules.length ? { label: "Rules signed", value: signed, reading: `of ${now.rules.length}; ${drafts} ${drafts === 1 ? "is a draft" : "are drafts"}`, opens: REFS.rules } : { label: "Rules signed", value: "None yet", reading: "There are no rules here yet.", opens: REFS.rules });
  const last = (now.races ?? []).find((r) => r.run);
  if (now.races === null) figures.push({ label: "The last race", value: "Not read", reading: "Lines could not read its races just now.", opens: REFS.rules });
  else if (!last?.run) figures.push({ label: "The last race", value: "None yet", reading: "No race has run here.", opens: REFS.rules });
  else {
    const best = [...last.run.models].sort((a, b) => (b.rightRate ?? -1) - (a.rightRate ?? -1))[0];
    figures.push({ label: "The last race", value: best && best.rightRate !== null ? pct(best.rightRate) : "None right", reading: `right, ${last.rule}${best ? `, ${best.id}` : ""}; it cost ${money(last.run.spentUsd)}${last.endedAt ? `, ${when(last.endedAt)}` : ""}`, opens: REFS.race(last.rule) });
  }
  if (now.brief === null) figures.push({ label: "The last Brief", value: "Not read", reading: "Lines could not read the last Brief just now.", opens: REFS.brief });
  else if (!now.brief.at) figures.push({ label: "The last Brief", value: "None yet", reading: "No Brief has run here yet.", opens: REFS.brief });
  else figures.push({ label: "The last Brief", value: `${now.brief.filed} filed, ${now.brief.asked} asked`, reading: `posted ${when(now.brief.at)}${now.brief.sureNo ? `; ${now.brief.sureNo} sure ${now.brief.sureNo === 1 ? "no" : "noes"}` : ""}`, opens: REFS.brief });
  return figures;
}

/** The floats the cards and figures open. Null for a pointer that is not one of them. */
export function needViews(now: ShellNow): (p: Pointer) => EntityView | null {
  const from = (source: string): Evidence[] => [evidence(source, now.readAt)];
  const view = (r: Ref, title: string, rows: Row[], source: string, where: string): EntityView => ({ ref: r, title, crumb: [], badges: [], sections: [{ rows }, { label: "Where to act", rows: [{ label: "In Lines", value: where, opens: r }] }], actions: [], evidence: from(source) });
  return (p) => {
    if (p.app !== APP) return null;
    if (p.type === "people" && p.id === REFS.people.id) {
      const rows = (now.waiting ?? []).map((w) => ({ label: w.name, value: `waits since ${when(w.since)}`, opens: REFS.people }));
      return view(REFS.people, rows.length ? "People waiting for your yes" : "No one waits for your yes", rows, "Lines' accounts", "Rules, then People at its top: Member, Admin, or No on each row.");
    }
    if (p.type === "sent") {
      const d = (now.sent ?? []).find((x) => x.key === p.id);
      if (!d) return null;
      return view(REFS.sent(d.key, d.rule), `${d.rule || "A draft"}, sent by ${d.by}`, [{ label: "Sent by", value: d.by, opens: REFS.sent(d.key, d.rule) }, { label: "Sent", value: when(d.at), opens: REFS.sent(d.key, d.rule) }], "Drafts sent to the owner", "Rules: its row says Sent by, with Keep writing to change it and Convert to accept it.");
    }
    if (p.type === "race") {
      const race = (now.races ?? []).find((r) => r.rule === p.id && r.run);
      if (!race?.run) return null;
      const rows = race.run.models.map((m) => ({ label: m.id, value: `${pct(m.rightRate)} right of ${m.asked}; ${linesOfModel(m).length ? linesShort(linesOfModel(m)) : "it proposes no lines"}`, opens: REFS.rule(race.rule) }));
      const s = now.rules.find((r) => r.id === race.rule)?.signedLines ?? [];
      if (s[0]) rows.push({ label: "Signed now", value: `${s[0].model}, ${linesShort(s)}`, opens: REFS.rule(race.rule) });
      return view(REFS.race(race.rule), `${race.rule}'s last race`, rows, `The race of ${race.endedAt ? when(race.endedAt) : "now"}, ${money(race.run.spentUsd)}`, "Rules: Race on its row opens the race, where Sign these lines is, signed by your typed press.");
    }
    if (p.type === "glance" && p.id === "waiting") {
      const rows: Row[] = [
        ...(now.waiting ?? []).map((w) => ({ label: w.name, value: "asks to join", opens: REFS.people })),
        ...(now.sent ?? []).map((d) => ({ label: d.rule || "A draft", value: `sent by ${d.by}`, opens: REFS.sent(d.key, d.rule) })),
        ...proposedOf(now).map((x) => ({ label: x.race.rule, value: `proposed lines for ${x.model}, not signed`, opens: REFS.race(x.race.rule) })),
      ];
      return view(REFS.waitingAll, rows.length ? "Waiting for your yes" : "Nothing waits for your yes", rows, "Lines' accounts, drafts sent, and races", "Each row opens what waits.");
    }
    if (p.type === "glance" && p.id === "rules") {
      const rows = now.rules.map((r) => ({ label: r.id, value: r.state === "signed" ? `signed${r.signedLines?.[0] ? `: ${r.signedLines[0].model}, ${linesShort(r.signedLines)}${oneSided(r.signedLines) ? "; one side only" : ""}` : ""}` : r.state === "draft" ? "a draft" : r.state, opens: REFS.rule(r.id) }));
      return view(REFS.rules, rows.length ? "Rules, signed and drafts" : "No rules yet", rows, "Rules, as Rules reads them", "Rules: each row.");
    }
    if (p.type === "glance" && p.id === "brief") {
      const b = now.brief;
      const rows = (b?.items ?? []).map((i) => ({ label: i.subject, value: `${i.rule}: ${i.filed ? `filed, ${i.pick ?? ""}`.replace(/, $/, "") : i.pick ? `asked; it would pick ${i.pick}` : "asked"}`, opens: REFS.rule(i.rule) }));
      return view(REFS.brief, b?.at ? `The last Brief, ${when(b.at)}` : "No Brief has run here yet", rows, "The Brief's own store", "Slack: the Brief's channel holds each card.");
    }
    return null;
  };
}
