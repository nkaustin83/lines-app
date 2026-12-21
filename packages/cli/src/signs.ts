// What the Sign screen shows of a person's own copy: each rule, its newest race, the lines a yes would sign, and who signed. It reads the
// rules and cases/race, and writes nothing. The lines are chosen by the very function lines sign signs by.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { MOCK_MODEL, parseRaceRun, type RaceRun } from "@eve-lines/race";
import type { RuleState } from "@eve-lines/rules";
import { formOf, type SignedLine } from "@eve-lines/shapes";
import { colorAt, type SignLine, type SignRule } from "@eve-lines/watch/wall";

import type { Io } from "./cli.ts";
import { newest } from "./race.ts";
import { offerOf } from "./rules.ts";

const TYPES = { sort: "Sort", flag: "Flag", rate: "Rate" } as const;
const lineOf = (l: Pick<SignedLine, "answer" | "call" | "file" | "evidence">): SignLine => ({ answer: l.answer ?? null, call: l.call, file: l.file, atCall: l.evidence.aboveCall, atFile: l.evidence.aboveFile ?? null });

export function signRule(r: RuleState, run: RaceRun | null, color: number): SignRule {
  const about = { id: r.id, type: TYPES[formOf(r.rule)], question: r.rule.question, color } as const;
  const none = { race: null, lines: [], keeps: false, why: null, signed: null } as const;
  if (r.state === "draft") return { ...about, ...none, state: "draft" };
  const offer = run === null ? null : offerOf(run);
  const raceOf = (model: string) => {
    const m = run?.models.find((x) => x.id === model);
    return run && m ? { at: Date.parse(run.ranAt), cases: new Set(run.rows.map((row) => row.case)).size, models: run.models.length, model, right: m.right, of: m.asked - m.failed, madeUp: run.from === "made-up" || model === MOCK_MODEL.id } : null;
  };
  const [first] = r.lines;
  const signedAt = first ? Math.max(...r.lines.map((l) => Date.parse(l.signedAt))) : null;
  const waits = run !== null && offer !== null && "lines" in offer && (signedAt === null || Date.parse(run.ranAt) > signedAt);
  if (waits) return { ...about, state: "waits", race: raceOf(offer.model), lines: offer.lines.map(lineOf), keeps: offer.lines.some((l) => !l.zeroDataRetention), why: null, signed: null };
  if (first) return { ...about, state: "signed", race: raceOf(first.model), lines: r.lines.map(lineOf), keeps: r.lines.some((l) => !l.zeroDataRetention), why: null, signed: { by: first.signedBy, at: signedAt! } };
  if (run === null) return { ...about, ...none, state: "no race" };
  const top = run.models[0];
  return { ...about, ...none, state: "no lines", race: top ? raceOf(top.id) : null, why: offer && "why" in offer ? offer.why : (top?.why ?? null) };
}

/** Reads a race's file once, and again only when it changed: one can be large. A file that is no race is passed over, as latestRun does. */
export function signsOf(io: Pick<Io, "root">): (rules: readonly RuleState[], at: string) => SignRule[] {
  const races = new Map<string, RaceRun | null>();
  let was = "";
  let kept: SignRule[] = [];
  return (rules, at) => {
    const dir = join(io.root, "cases", "race");
    let names: string[] = [];
    try {
      names = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => { const s = statSync(join(dir, f)); return `${f}\n${s.size} ${s.mtimeMs}`; });
    } catch {
      // No race was run here yet.
    }
    const now = [at, ...names].join("\n");
    if (now === was) return kept;
    for (const name of races.keys()) if (!names.includes(name)) races.delete(name);
    for (const name of names) {
      if (races.has(name)) continue;
      try {
        races.set(name, parseRaceRun(JSON.parse(readFileSync(join(dir, name.split("\n")[0]!), "utf8"))));
      } catch {
        races.set(name, null);
      }
    }
    const runs = [...races.values()].flatMap((run) => (run ? [{ run }] : []));
    was = now;
    kept = rules.map((r) => signRule(r, newest(runs.filter(({ run }) => run.rule === r.id))?.run ?? null, colorAt(rules, r.id)));
    return kept;
  };
}
