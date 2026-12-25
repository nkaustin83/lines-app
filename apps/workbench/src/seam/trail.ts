// Find and the trail, shell Part 4, by planning's shell order in Nate's "now" order of Dec 17: "search() finds rules by name,
// question and signer. history(about) gives a rule's history from its commits: drafted, accepted, signed, turned off, undone, each
// with its time and who. Undo stays where Rules has it."
//
// A rule's commits are its owner's yeses. packages/rules writes each yes into rules/yeses.json in the very commit that gives it, with
// who and when, and a yes is only ever added: so the trail reads that file, as Rules reads it, and only the owner's yeses, since a yes
// anyone else gave counts for nothing. A draft is never committed. eve's drafts on this page are its own runs, and each has a line.
//
// No line carries an act, so the base's trail never shows an Undo button: Undo stays a press in Rules, and a line says where.
import type { Actor, Findable, Found, HistoryEntry, Match, Pointer, Ref, Search, TakeBack } from "@wxbase/contracts";
import { parseSigner, type Yes } from "@eve-lines/shapes";

import type { ReadRule } from "../rules/read-rules.ts";
import { lineInWords } from "../ruleset/types.ts";

/** A draft eve made on this page: which rule, when, and for whom. */
export type Drafted = { run: string; rule: string; at: string; changed: boolean; by: Actor };

/** A signer as a person reads it: a GitHub handle as it is, a Lines account by its name. */
export function signerName(by: string): string {
  const s = parseSigner(by);
  return s?.kind === "lines" ? s.name : by;
}
const personOf = (by: string): Actor => ({ kind: "person", id: by, name: signerName(by) });

/** One line of the trail, with the rule it is about, which is taken off before the base reads it. */
export type Line = HistoryEntry & { rule: string };

/** What each yes did, in words, and where it is taken back. Every way back is a press in Rules. */
function yesLine(y: Yes, told: { mine: boolean; asked: boolean }): { did: string; takeBack: TakeBack } {
  const press = told.mine ? "press" : "the owner presses";
  const inRules = (how: string): TakeBack => ({ way: "undo", how });
  switch (y.kind) {
    case "accept":
      return { did: `Accepted ${y.rule}.`, takeBack: inRules(`In Rules, ${press} Undo on ${y.rule}: it goes back to a draft.`) };
    case "sign":
      return {
        did: `Signed ${y.rule}'s ${y.line.answer ? `${y.line.answer} side` : "lines"} for ${y.line.model}. ${lineInWords(y.line, told)}`,
        takeBack: { way: "compensate", how: `A signed line stays signed. New lines are a new race of ${y.rule}, and a new signature, in Rules.` },
      };
    case "off":
      return { did: `Turned ${y.rule} off.`, takeBack: inRules(`In Rules, ${press} On on ${y.rule}.`) };
    case "on":
      return { did: `Turned ${y.rule} on.`, takeBack: inRules(`In Rules, ${press} Off on ${y.rule}.`) };
    case "reopen":
      return { did: `Reopened ${y.rule}'s file line.`, takeBack: { way: "none" } };
    case "undo":
      return { did: `Undid ${y.rule}: it is a draft again.`, takeBack: { way: "compensate", how: `In Rules, ${told.mine ? "convert" : "the owner converts"} ${y.rule} again.` } };
    case "delete":
      return { did: `Deleted ${y.rule}. Its yes and this delete stay on record.`, takeBack: { way: "none" } };
  }
}

/** Oldest first, and on a tie in time, as they stand: the later in the file is the later. */
const byTime = <T extends { at: string }>(xs: readonly T[]): T[] => xs.map((x, i) => ({ x, i })).sort((a, b) => Date.parse(a.x.at) - Date.parse(b.x.at) || a.i - b.i).map(({ x }) => x);

/**
 * The trail, newest last: every yes of the owner's, and every draft eve made on this page. A yes's id is its place in the file, which
 * only grows at the end, so an id never moves.
 */
/** `mine`: the owner reads it, whom alone the Brief asks. `asked` says whether a rule runs only when asked now, so its lines read as what they do. */
export function trailOf(yeses: readonly Yes[], mine: boolean, drafted: readonly Drafted[] = [], asked: (rule: string) => boolean = () => false): Line[] {
  const yesLines = yeses.map((y, i): Line => ({ id: `yes:${i}`, at: y.at, who: personOf(y.by), ...yesLine(y, { mine, asked: asked(y.rule) }), rule: y.rule }));
  const draftLines = drafted.map((d): Line => ({
    id: `${d.run}:line`,
    at: d.at,
    who: d.by,
    did: `eve ${d.changed ? "changed" : "drafted"} ${d.rule}. A draft runs nothing until it is converted.`,
    run: d.run,
    takeBack: { way: "compensate", how: `In Rules, change ${d.rule} or delete the draft.` },
    rule: d.rule,
  }));
  return byTime([...yesLines, ...draftLines]);
}

/** Which rule a pointer is about: a rule, or one of its options. The list of rules is about every rule. Null: none of them. */
function aboutRule(p: Pointer): string | "all" | null {
  if (p.app !== "lines") return null;
  if (p.type === "rules") return "all";
  if (p.type === "rule") return p.id;
  if (p.type === "rule-option") return p.id.split("/")[0] ?? null;
  return null;
}

/** The trail about one thing, or all of it. A line's rule stays out of what is answered. */
export function historyAbout(trail: readonly Line[], about?: Pointer): HistoryEntry[] {
  const which = about ? aboutRule(about) : "all";
  if (which === null) return [];
  return trail.filter((h) => which === "all" || h.rule === which).map(({ rule: _rule, ...h }) => h);
}

/** The base's matcher, handed in: findIn over prepare. Node's tests load it by base-at-run.ts. */
export type Matcher = <T extends Findable>(things: readonly T[], typed: string) => { thing: T; match: Match }[];

type RuleThing = Findable & { ref: Ref; signer: string | null; when?: string };

/**
 * Finds rules by name, question and signer. A rule's name and question are its label and line. Its signer is who signed its lines,
 * from the owner's yeses: a rule found by its signer says "Signed by" them as its line, so a person sees why it was found.
 */
export function findRules(ask: Search, rules: readonly ReadRule[], yeses: readonly Yes[], match: Matcher, heads = "Rules"): Found {
  const asked = ask.after ? ask.after.kind === "rule" : !ask.kinds || ask.kinds.includes("rule");
  if (!asked) return { kinds: [], hits: [] };
  const signedBy = new Map<string, Yes>();
  for (const y of byTime(yeses)) if (y.kind === "sign") signedBy.set(y.rule, y);
  const things: RuleThing[] = rules.map((r) => {
    const name = "rule" in r ? r.rule.id : r.folder;
    const sign = signedBy.get(r.folder);
    const signer = sign ? signerName(sign.by) : null;
    return {
      label: name,
      ...("rule" in r ? (r.rule.question.trim() ? { line: r.rule.question } : {}) : { line: r.problem }),
      also: signer ? [signer] : [],
      ref: { app: "lines", type: "rule", id: r.folder, label: name },
      signer,
      ...(sign ? { when: sign.at } : {}),
    };
  });
  const found = match(things, ask.words);
  if (!found.length) return { kinds: [], hits: [] };
  const from = ask.after ? Number(ask.after.cursor) || 0 : 0;
  const sent = found.slice(from, from + ask.per);
  const next = from + sent.length;
  const hits = sent.map(({ thing, match: m }) => {
    // Found by its signer alone: what matched is in no words it shows, so its line names the signer, marked where the words hit.
    if (!m.matched.length && thing.signer) {
      const line = `Signed by ${thing.signer}`;
      const again = match([{ label: thing.label, line }], ask.words)[0]?.match.matched ?? [];
      return { ref: thing.ref, kind: "rule", line, matched: again, ...(thing.when ? { when: thing.when } : {}) };
    }
    return { ref: thing.ref, kind: "rule", ...(thing.line === undefined ? {} : { line: thing.line }), matched: m.matched, ...(thing.when ? { when: thing.when } : {}) };
  });
  return { kinds: [{ kind: "rule", words: heads, count: found.length, ...(from > 0 ? { before: from } : {}), ...(next < found.length ? { cursor: String(next) } : {}) }], hits };
}
