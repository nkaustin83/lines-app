// Lines' runs, as the base's Work pane and Run layout read them, by planning's shell order, Part 3, in Nate's "now" order of Dec 17:
// "Lines' runs become seam runs, with events and outputs: a race (each batch of calls back is a progress event, so the pane shows it
// live; the proposed lines are its proposal; Sign stays the typed press in Rules, never a pane yes), the morning Brief (cards filed,
// labels, questions), an EVE draft, and a yes that becomes a pull request (its output links the pull request). Current work in the
// rail lists runs going."
//
// A race and the morning Brief are read from what the server keeps, so they come back after a reload. An eve draft and a yes are this
// page's own: the server keeps no run of them, so a reload starts without them. Nothing here acts, asks, or signs: a race's proposed
// lines are its output, and signing them stays the owner's typed press on the race panel.
import type { Actor, Output, ProgressEvent, Run, RunStage } from "@wxbase/contracts";

import { ends, linesOfModel, opensOn, type Race, type RacedModel, type Refusal } from "../ruleset/race.ts";
import { raceEvent, raceRunOf } from "../ruleset/race-feed.ts";
import { type Form, lineInWords, TYPE_WORDS, typeOf } from "../ruleset/types.ts";

/** This morning's Brief, as the route says it: when, how many cards it filed and asked, and each card. */
export type BriefToday = { at: string | null; filed: number; asked: number; /** A Flag's sure noes, which did nothing and opened no card. */ sureNo?: number | undefined; items: readonly { subject: string; rule: string; pick: string | null; filed: boolean }[] };

/** One run as the book keeps it: where it is, its events from 0, and what it made. */
type Kept = { run: Run; events: ProgressEvent[]; outputs: Output[]; going: boolean; last?: { seq: number | undefined; back: number; ended: boolean } };

const iso = (at: string | number) => new Date(at).toISOString();
const NONE = { trouble: "none" } as const;
/** Each with its words: Run titles and event words are sentences, never empty. */
const ended = (stage: RunStage) => stage === "done" || stage === "failed" || stage === "cancelled";

/** A race's stage: going, or done when calls came back, or failed when none did. */
function raceStage(r: Race): RunStage {
  if (r.endedAt === null) return "working";
  const p = r.progress;
  const back = p ? p.back - p.models.reduce((n, m) => n + m.failed, 0) : (r.run?.models.reduce((n, m) => n + m.asked - m.failed, 0) ?? 0);
  return back > 0 ? "done" : "failed";
}

/** What a line does turns on where its rule runs, so nothing is said of it before the rules have been read. */
const NOT_KNOWN = "What they would do shows here once your rules have been read.";
/** A model's proposed lines, in words. A side of a Flag with none says so, since it would ask about every case. */
const proposesInWords = (m: RacedModel, mine: boolean, asked: boolean | null): string => asked === null ? NOT_KNOWN : [...linesOfModel(m).map((l) => lineInWords(l, { mine, asked })), ...(m.sides ? ((["yes", "no"] as const).filter((s) => !m.sides?.[s].line).map((s) => `On ${s}: no line from this race.`)) : [])].join(" ");

/** What a finished race made: each model's proposed lines, for the owner to sign on the race panel in Rules, or why it proposes none. `mine`: the owner reads it. */
export function raceOutputs(r: Race, mine: boolean, asked: boolean | null = false): Output[] {
  if (!r.run || !r.endedAt) return [];
  return r.run.models.map((m) => ({
    id: `${raceRunOf(r.id)}:${m.id}`,
    title: linesOfModel(m).length ? `${m.id}'s proposed lines for ${r.rule}` : `${m.id} proposes no lines for ${r.rule}`,
    at: iso(r.endedAt!),
    start: { kind: "empty" as const, says: "No lines from this race before it ran." },
    finish: linesOfModel(m).length ? { kind: "text" as const, text: `${proposesInWords(m, mine, asked)} Nothing is signed. To sign them, ${mine ? `open ${r.rule}'s race in Rules and type its name` : `the owner opens ${r.rule}'s race in Rules and types its name`}.` } : { kind: "empty" as const, says: m.why?.trim() || "It proposes no lines." },
  }));
}

/** A race, as a run, first seen now: its start, where it is, and its end. A reader's own numbering, from 0 with no gap. */
function raceKept(r: Race, mine: boolean, asked: boolean | null): Kept {
  const id = raceRunOf(r.id);
  const stage = raceStage(r);
  const kept: Kept = { run: { id, title: `Racing models on ${r.rule}.`, stage, trouble: NONE }, events: [], outputs: raceOutputs(r, mine, asked), going: r.endedAt === null };
  const grid = r.progress ? { ...r.progress, back: 0, models: r.progress.models.map((m) => ({ ...m, back: 0, right: 0, failed: 0, spentUsd: 0 })) } : null;
  if (grid) kept.events.push(raceEvent(r.id, r.rule, grid, null, { seq: 0, at: iso(r.startedAt) })!);
  else kept.events.push({ run: id, seq: 0, at: iso(r.startedAt), stage: "working", says: `Racing models on ${r.rule}.` });
  return raceSeen(kept, r, mine, asked);
}

/** A race read again: an event for each new count back, and one for its end. */
function raceSeen(kept: Kept, r: Race, mine: boolean, asked: boolean | null): Kept {
  const p = r.progress ?? null;
  const done = r.endedAt !== null;
  const next = (e: ProgressEvent | null) => e && kept.events.push(e);
  const seq = () => kept.events.length;
  if (p && !done && p.back > 0 && (kept.last?.back ?? 0) !== p.back) next(raceEvent(r.id, r.rule, p, null, { seq: seq(), at: iso(p.at ?? Date.now()) }));
  if (done && !kept.last?.ended) {
    const end = p ?? { calls: 0, back: 0, spentUsd: 0, capUsd: 0, models: [] };
    const e = raceEvent(r.id, r.rule, end, { why: r.why }, { seq: seq(), at: iso(r.endedAt!) });
    if (e) next({ ...e, stage: raceStage(r) });
  }
  kept.run = { ...kept.run, stage: raceStage(r) };
  kept.outputs = raceOutputs(r, mine, asked);
  kept.going = !done;
  kept.last = { seq: p?.seq, back: p?.back ?? 0, ended: done };
  return kept;
}

/** This morning's Brief, as a run that is done: what it filed and asked, and each card. Null when it cannot say when it ran. `mine`: the owner reads it, whom alone it asks. */
export function briefKept(b: BriefToday, mine: boolean): Kept | null {
  if (!b.at || Number.isNaN(Date.parse(b.at))) return null;
  const id = `brief:${iso(b.at)}`;
  const at = iso(b.at);
  const says = `The morning Brief filed ${b.filed} ${b.filed === 1 ? "card" : "cards"} and asked ${b.asked} ${b.asked === 1 ? "question" : "questions"}.${b.sureNo ? ` It took ${b.sureNo} sure ${b.sureNo === 1 ? "no" : "noes"}, and did nothing for ${b.sureNo === 1 ? "it" : "them"}.` : ""}`;
  return {
    run: { id, title: "The morning Brief.", stage: "done", trouble: NONE },
    events: [{ run: id, seq: 0, at, stage: "done", says, partial: { done: b.filed + b.asked, total: b.filed + b.asked, failed: 0 } }],
    outputs: b.items.map((i, n) => ({
      id: `${id}:${n}`,
      title: i.subject,
      at,
      start: { kind: "empty" as const, says: "Not sorted yet." },
      finish: { kind: "text" as const, text: i.filed && i.pick ? `Filed by ${i.rule}: labeled ${i.pick}.` : i.pick ? `${i.rule} suggested ${i.pick}, and asked ${mine ? "you" : "the owner"}.` : `${i.rule} asked ${mine ? "you" : "the owner"}.` },
    })),
    going: false,
  };
}

/** One step done on this page, as a run: an eve draft, or a yes. */
export type Step = { id: string; title: string; says: string; at: string; outputs?: readonly Output[]; /** A draft's rule, for its line in the trail: shell Part 4. */ drafted?: { rule: string; changed: boolean; by: Actor } };
const stepKept = (s: Step): Kept => ({ run: { id: s.id, title: s.title, stage: "done", trouble: NONE }, events: [{ run: s.id, seq: 0, at: s.at, stage: "done", says: s.says }], outputs: [...(s.outputs ?? [])], going: false });

/** An eve draft: the rule eve wrote, in Rules as a draft, that nothing runs until the owner converts it. */
/** `forWho` is the one on the page, whom eve drafted for. */
export function draftStep(n: number, rule: { id: string; form?: Form | undefined; question: string; options: readonly { id: string; sentence: string }[] }, changed: boolean, mine: boolean, at = new Date().toISOString(), forWho = mine ? "the owner" : "a member"): Step {
  const name = rule.id || "a rule";
  const id = `draft:${n}`;
  const words = [`A ${TYPE_WORDS[typeOf(rule)]}.`, rule.question, ...rule.options.map((o) => `${o.id}: ${o.sentence}`)].filter((w) => w.trim() !== "").join("\n");
  return {
    id,
    title: `eve ${changed ? "changed" : "drafted"} ${name}.`,
    says: `eve ${changed ? "changed" : "drafted"} ${name}. It is in Rules, a draft, and nothing changes until ${mine ? "you press" : "the owner presses"} Convert.`,
    at,
    ...(rule.id ? { drafted: { rule: rule.id, changed, by: { kind: "agent" as const, name: "eve", actingFor: forWho } } } : {}),
    outputs: [{ id: `${id}:rule`, title: `${name}, as eve wrote it`, at, start: { kind: "empty", says: changed ? "The draft before eve changed it." : "No draft before." }, finish: words ? { kind: "text", text: words } : { kind: "empty", says: "No words yet." } }],
  };
}

const onTheWeb = (address: string | null): address is string => address !== null && /^https?:\/\//.test(address) && URL.canParse(address);
/**
 * A yes given here, saved by a commit, or in a pull request. Its output links to it on GitHub, in a new tab: Nate's order of Dec 17, "its
 * output links the pull request", through the base's door 22. What it says is its event: that a pull request counts once merged.
 */
export function yesStep(n: number, rule: string, said: string, saved: { url: string | null; via: "commit" | "pr" }, at = new Date().toISOString()): Step {
  const id = `yes:${n}`;
  const pr = saved.via === "pr";
  return {
    id,
    title: pr ? `Your yes on ${rule}, as a pull request.` : `Your yes on ${rule}.`,
    says: said,
    at,
    outputs:
      pr || saved.url
        ? [{ id: `${id}:${pr ? "pull" : "commit"}`, title: pr ? "The pull request" : "The commit", at, start: { kind: "empty", says: "Not on GitHub before." }, finish: onTheWeb(saved.url) ? { kind: "link", label: `${pr ? "The pull request" : "The commit"} on GitHub`, address: saved.url } : { kind: "empty", says: "GitHub gave no address for it." } }]
        : [],
  };
}

/** What Runs says until the server has said the runs, as Rules does of the rules. */
export const READING_RUNS = "Lines is reading its runs.";
const NEVER_READ = "Lines could not read its runs. None of them shows here yet.";

export type RunBook = {
  /** Every run, oldest first. Until `known`, only what this page did itself. */
  runs(): Run[];
  /** Null once the races and the last Brief have both been read: only then is an empty book no runs. */
  waits(): "reading" | "unread" | null;
  /** Why they could not be read, in words, while `waits` is unread. */
  why(): string;
  /** Ends once they have both been read, however many tries that takes. */
  known(): Promise<void>;
  run(id: string): Run | null;
  outputs(id: string): Output[];
  /** A run's events from 0, then each new one as it comes. Returns the way to stop. */
  events(id: string, listen: (e: ProgressEvent) => void): () => void;
  /** Runs going now, for the rail's Current work. */
  going(): Run[];
  /** The rules with a race that a person can open and read, in order of name, as the races were last read. */
  raced(): readonly string[];
  /** One step done on this page. */
  note(s: Step): void;
  /** Every step done on this page, oldest first. */
  steps(): readonly Step[];
  /** Reads the races and the Brief again; while a race goes, again each `everyMs`. */
  refresh(): Promise<void>;
  /** Hears any change. Returns the way to stop. */
  watch(f: () => void): () => void;
};

/**
 * The book of Lines' runs. `races` and `brief` read what the server keeps, side by side; a read that failed says why, or is null, and
 * changes nothing kept.
 * While a race goes, races are read every `everyMs`, Nate's "now" order of Dec 17: "the page reads it every 500 ms".
 */
export function runBook({ mine, races, brief, asked = (): boolean | null => false, everyMs = 500, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) }: { /** The owner reads it. */ mine: boolean; races?: () => Promise<readonly Race[] | Refusal | null>; brief?: () => Promise<BriefToday | Refusal | null>; /** Whether a rule runs only when asked, or null while that is not known, so its lines read as what they do. */ asked?: (rule: string) => boolean | null; everyMs?: number; wait?: (ms: number) => Promise<void> }): RunBook {
  const kept = new Map<string, Kept>();
  const order: string[] = [];
  const listeners = new Map<string, Set<(e: ProgressEvent) => void>>();
  const watchers = new Set<() => void>();
  const noted: Step[] = [];
  let withRace: readonly string[] = [];
  let polling = false;

  const keep = (k: Kept) => {
    if (!kept.has(k.run.id)) order.push(k.run.id);
    const before = kept.get(k.run.id)?.events.length ?? 0;
    kept.set(k.run.id, k);
    for (const e of k.events.slice(before)) for (const f of listeners.get(k.run.id) ?? []) f(e);
  };
  const tell = () => {
    if (bothRead()) toldKnown();
    for (const f of watchers) f();
  };

  // What the server keeps, and whether each has been read. What this page does not read is not waited for.
  const had = { races: !races, brief: !brief };
  const whys: { races: string | null; brief: string | null } = { races: null, brief: null };
  let tried = false;
  let first = 0;
  let toldKnown = () => {};
  const known = new Promise<void>((done) => (toldKnown = done));
  const bothRead = () => had.races && had.brief;
  if (bothRead()) toldKnown();
  /** One read, or null when it failed. Until it has been read once, why it could not be is kept for the page to say. */
  const got = async <T extends object>(what: keyof typeof had, read: (() => Promise<T | Refusal | null>) | undefined): Promise<T | null> => {
    if (!read) return null;
    const isFirst = !had[what];
    if (isFirst) first++;
    const now = await read().catch(() => null);
    const good = now !== null && !("why" in now) ? now : null;
    if (good) had[what] = true;
    whys[what] = good ? null : now && "why" in now ? now.why : null;
    if (isFirst) first--;
    tried = true;
    return good;
  };

  const readRaces = async () => {
    const all = await got<readonly Race[]>("races", races);
    if (!all) return false;
    withRace = [...new Set(all.map((r) => r.rule))].filter((rule) => opensOn(all, rule)).sort();
    // Oldest first, as the server lists them newest first.
    for (const r of [...all].reverse()) {
      const id = raceRunOf(r.id);
      const was = kept.get(id);
      if (!was) keep(raceKept(r, mine, asked(r.rule)));
      else {
        const before = was.events.length;
        raceSeen(was, r, mine, asked(r.rule));
        const fresh = was.events.slice(before);
        for (const e of fresh) for (const f of listeners.get(id) ?? []) f(e);
      }
    }
    return all.some((r) => r.endedAt === null);
  };
  const readBrief = async () => {
    const b = await got<BriefToday>("brief", brief);
    const k = b ? briefKept(b, mine) : null;
    if (k && !kept.has(k.run.id)) keep(k);
    tell();
  };

  const poll = async () => {
    if (polling) return;
    polling = true;
    try {
      while (await readRaces()) {
        tell();
        await wait(everyMs);
      }
    } finally {
      polling = false;
    }
    tell();
  };

  return {
    // By when each began: the two reads end in either order.
    runs: () => order.map((id) => kept.get(id)!).sort((a, b) => Date.parse(a.events[0]!.at) - Date.parse(b.events[0]!.at)).map((k) => k.run),
    waits: () => (bothRead() ? null : first > 0 || !tried ? "reading" : "unread"),
    why: () => [whys.races ?? whys.brief, NEVER_READ].flatMap((w) => (w ? [ends(w)] : [])).join(" "),
    known: () => known,
    run: (id) => kept.get(id)?.run ?? null,
    outputs: (id) => kept.get(id)?.outputs ?? [],
    events(id, listen) {
      for (const e of kept.get(id)?.events ?? []) listen(e);
      const set = listeners.get(id) ?? new Set();
      set.add(listen);
      listeners.set(id, set);
      if (kept.get(id)?.going) void poll();
      return () => void set.delete(listen);
    },
    going: () => order.flatMap((id) => (kept.get(id)!.going && !ended(kept.get(id)!.run.stage) ? [kept.get(id)!.run] : [])),
    raced: () => withRace,
    note(s) {
      noted.push(s);
      keep(stepKept(s));
      tell();
    },
    steps: () => [...noted],
    async refresh() {
      const both = Promise.all([readBrief(), poll()]);
      // A press to read them again says at once that they are being read.
      tell();
      await both;
    },
    watch(f) {
      watchers.add(f);
      return () => void watchers.delete(f);
    },
  };
}
