// What a race found, for one model: a Sort's as always, a Flag's side by side, and a Rate's with how far off its misses were; and, where
// the cases came from another rule's race, the two side by side. Then signing. Nate's order of Dec 18, Phase H, items 8 and 14. Every
// number is the run's own, and none is worked out here. The issues behind a Flag's count are asked for by the owner alone.
import { Button, cx, Notice } from "@wxbase/ui";
import { useState } from "react";

import { inWords } from "../refused.ts";
import { Does } from "./does.tsx";
import { issueHref } from "./issue-text.ts";
import type { May } from "./may.ts";
import { linesOfModel, percent, type Race, type RaceDoor, type RacedModel, type RacedSide, type SameAs, type Side, SIDES } from "./race.ts";
import type { SignedLine } from "./ruleset.ts";
import { Sentences, Whole } from "./sentences.tsx";
import { lineInWords, unsignedSide } from "./types.ts";

const FIELD = "rounded-sm border border-border-2 bg-bg px-2 py-1 text-sm text-text";
const cases = (n: number) => `${n} ${n === 1 ? "case" : "cases"}`;
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** What the lines rest on: how many cases sit at or above each, and how many of those were right. */
function Evidence({ line }: { line: RacedSide["line"] }) {
  const e = line?.evidence;
  if (!e) return null;
  return (
    <p className="m-0 text-sm text-text-2">
      <Sentences words={`At ${line?.call} or above: ${e.aboveCall.right} right of ${cases(e.aboveCall.cases)}.${e.aboveFile && line?.file !== line?.call ? ` At ${line?.file} or above: ${e.aboveFile.right} right of ${cases(e.aboveFile.cases)}.` : ""}`} />
    </p>
  );
}

/** One side of a Flag: how often it was right when it answered this way, and its lines, or about how many more cases they want. */
function SideOf({ side, of, mine, asked }: { side: Side; of: RacedSide; /** The owner reads it. */ mine: boolean; asked: boolean }) {
  const { line } = of;
  // A call line with no file line yet says about how many more cases one wants. The engine's own guess, and said as one.
  const more = line && line.file === null && of.fileWants ? `To be sure of a ${side}, it needs about ${of.fileWants} more ${of.fileWants === 1 ? "case" : "cases"} like these.` : null;
  return (
    <section data-side={side} aria-label={`When it said ${side}`} className="grid min-w-0 content-start gap-1 rounded-sm border border-border-2 p-3">
      <h5 className="m-0 text-sm font-label">When it said {side}</h5>
      <p className="m-0 text-sm">
        {of.cases ? (
          <>
            <Whole>
              Right on <strong>{of.right}</strong> of {cases(of.cases)}, {percent(of.rightRate)}.
            </Whole>{" "}
            <Whole>
              <span className="text-text-2">Surely {percent(of.lowestRate)} or more.</span>
            </Whole>
          </>
        ) : (
          <Sentences words={`It never said ${side}.`} />
        )}
      </p>
      <p className="m-0 text-sm text-text-2"><Sentences words={line ? lineInWords({ ...line, answer: side }, { mine, asked }) : (inWords(of.why) ?? "It proposes no line.")} /></p>
      {more ? <p className="m-0 text-sm text-text-2"><Sentences words={more} /></p> : null}
    </section>
  );
}

/** How many real yeses a sure no would let past. The owner may open which issues they are. */
function LetPast({ n, race, model, door, may }: { n: number; race: string; model: string; door: RaceDoor; may: May }) {
  const [issues, setIssues] = useState<readonly string[] | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const open = async () => {
    const got = await door.missed?.(race, model);
    if (!got) return;
    if ("why" in got) return setTold(got.why);
    setTold(null);
    setIssues(got.issues);
  };
  return (
    <div data-let-past={n} className="grid gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="m-0">
          <Sentences words={n === 0 ? "In this race, a sure no would have let no real yes past." : `In this race, a sure no would have let ${n} real ${n === 1 ? "yes" : "yeses"} past.`} />
        </p>
        {n > 0 && door.missed && issues === null ? <Does may={may} press="missed" onClick={() => void open()}>Show me which</Does> : null}
      </div>
      {told ? <Notice kind="warning"><Sentences words={told} /></Notice> : null}
      {issues ? (
        <ul data-missed="" className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
          {issues.map((id) => {
            const href = issueHref(id)?.href;
            return <li key={id}>{href ? <a href={href} target="_blank" rel="noreferrer" className="underline">{id}</a> : id}</li>;
          })}
        </ul>
      ) : null}
    </div>
  );
}

/** A Rate's misses, lowest first: how far off, and which way. */
function MissesOf({ of }: { of: NonNullable<RacedModel["misses"]> }) {
  const all = of.oneLow + of.oneHigh + of.moreLow + of.moreHigh;
  if (!all) return <p data-misses="0" className="m-0 text-sm text-text-2"><Sentences words="It was never off its level." /></p>;
  const rows = [["Two or more levels too low", of.moreLow], ["One level too low", of.oneLow], ["One level too high", of.oneHigh], ["Two or more levels too high", of.moreHigh]] as const;
  return (
    <div data-misses={all} className="grid max-w-[22rem] gap-1 text-sm">
      <p className="m-0"><Sentences words={`Only the exact level counts as right. It was off on ${cases(all)}:`} /></p>
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
        {rows.map(([words, n]) => (
          <div key={words} className="contents">
            <dt className="text-text-2">{words}</dt>
            <dd className="m-0 text-right">{n}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** On a narrow page a model has a line of its own, with its figures under it, as in the race's own table. Each column is as wide as its words ask. */
const NARROW = "@max-wide:col-span-full @max-wide:grid @max-wide:grid-cols-subgrid";
/** This rule beside the one whose cases it used, on the cases both answered. */
export function Beside({ rule, of, read }: { rule: string; of: SameAs; /** How that rule's answers were read, in words, where they were. */ read: string | null }) {
  return (
    <section data-beside={of.rule} aria-label={`${rule} beside ${of.rule}`} className="grid gap-2 rounded-sm border border-border bg-bg p-3 text-sm">
      <h5 className="m-0 text-sm font-label text-balance">
        {rule} beside {of.rule}, on the same cases
      </h5>
      {of.models.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left @max-wide:grid @max-wide:grid-cols-[auto_auto_auto]">
            <thead className={`text-xs text-text-2 ${NARROW}`}>
              <tr className={NARROW}>
                <th className="py-1 pr-3 font-normal @max-wide:col-span-3 @max-wide:pb-0">Model</th>
                <th className="py-1 pr-3 text-right font-normal text-balance @max-wide:pt-0 @max-wide:pr-2 @max-wide:text-left">Both answered</th>
                <th className="py-1 pr-3 text-right font-normal text-balance @max-wide:pt-0 @max-wide:pr-2 @max-wide:text-left">{rule} right</th>
                <th className="py-1 text-right font-normal text-balance @max-wide:pt-0 @max-wide:text-left">{of.rule} right</th>
              </tr>
            </thead>
            <tbody className={NARROW}>
              {of.models.map((m) => (
                <tr key={m.id} data-beside-model={m.id} className={`border-t border-border ${NARROW}`}>
                  <td className="py-1 pr-3 wrap-anywhere @max-wide:col-span-3 @max-wide:pb-0">{m.id}</td>
                  <td className="py-1 pr-3 text-right @max-wide:pt-0 @max-wide:pr-2 @max-wide:text-left">{m.cases}</td>
                  <td className="py-1 pr-3 text-right @max-wide:pt-0 @max-wide:pr-2 @max-wide:text-left">{percent(m.right / m.cases)}</td>
                  <td className="py-1 text-right @max-wide:pt-0 @max-wide:text-left">{percent(m.wasRight / m.cases)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="m-0 text-text-2"><Sentences words="No model was in both races." /></p>
      )}
      {read ? <p data-read-as="" className="m-0"><Sentences words={read} /></p> : null}
      <p className="m-0 text-text-2">
        <Sentences words={`The right answers are the ones ${of.rule}'s race recorded on ${dayOf(of.ranAt)}. Each issue's words were read again for this race, so some may have been edited since.${of.left ? ` ${of.left} of its cases could not be read again, so ${of.left === 1 ? "it is" : "they are"} left out.` : ""}`} />
      </p>
    </section>
  );
}

type Signing = { /** The rule runs only when asked. */ asked: boolean; may: May; model: RacedModel; race: Race; door: RaceDoor; signed: readonly SignedLine[] | undefined; onCancel: () => void; onSaid: (words: string) => void };
/** Signing: the rule's name, typed once. For a Flag, a tick for each side that has lines, each with what it rests on. */
function Sign({ asked, may, model, race, door, signed, onCancel, onSaid }: Signing) {
  const has = SIDES.filter((s) => model.sides?.[s].line);
  const [sides, setSides] = useState<readonly Side[]>(has);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  const out = model.sides ? SIDES.filter((s) => !sides.includes(s)) : [];
  const sign = async () => {
    setBusy(true);
    const got = await door.sign(race, model.id, typed, model.sides ? sides : undefined);
    setBusy(false);
    if (got.outcome === "done") return onSaid(got.says);
    setTold(got.outcome === "asks" ? got.says : got.why);
  };
  return (
    <div data-sign="" className="grid gap-3">
      {told ? <Notice kind="warning"><Sentences words={inWords(told)} /></Notice> : null}
      {model.sides ? (
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="p-0 pb-1 text-sm font-label">What you sign</legend>
          {SIDES.map((s) => {
            const line = model.sides?.[s].line ?? null;
            return (
              <label key={s} data-sign-side={s} className={cx("grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1 rounded-sm border border-border-2 p-3 text-sm", !line && "text-text-2")}>
                <input type="checkbox" className="mt-0.5 accent-text" checked={sides.includes(s)} disabled={!line} onChange={(e) => setSides(SIDES.filter((x) => (x === s ? e.target.checked : sides.includes(x))))} />
                <span className="font-label">The {s} side</span>
                <span className="col-start-2 grid gap-1 text-text-2">
                  <span><Sentences words={line ? lineInWords({ ...line, answer: s }, { mine: may("sign"), asked }) : "This race has no lines for it, so there is nothing to sign."} /></span>
                  <Evidence line={line ? { ...line, answer: s } : null} />
                </span>
              </label>
            );
          })}
          {out.map((s) => (
            <p key={s} data-left-out={s} className="m-0 text-sm">
              <Sentences words={`This signature leaves the ${s} side out, so ${unsignedSide(s, { mine: may("sign"), asked })}.${signed?.some((l) => l.answer === s) ? " It is signed today, and this signature ends that." : ""}`} />
            </p>
          ))}
        </fieldset>
      ) : (
        <Evidence line={model.line} />
      )}
      <label className="grid max-w-[22rem] gap-1 text-sm">
        <span className="text-balance">To sign, type the rule's name: {race.rule}</span>
        <input type="text" className={FIELD} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Does may={may} press="sign" tone="primary" disabled={busy || typed.trim().toLowerCase() !== race.rule || (model.sides !== undefined && !sides.length)} onClick={() => void sign()}>
          Sign
        </Does>
        <Button tone="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function FoundModel({ never, asked, may, model, race, door, signed, signing, onSign, onSaid }: { /** The answers it is never sure of, in words, or null. */ never: string | null; asked: boolean; may: May; model: RacedModel; race: Race; door: RaceDoor; signed: readonly SignedLine[] | undefined; signing: boolean; onSign: (on: boolean) => void; onSaid: (words: string) => void }) {
  const lines = linesOfModel(model);
  const [line] = lines;
  return (
    <li data-raced={model.id} className="grid gap-2 rounded-sm border border-border bg-bg p-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <span className="min-w-0 flex-[1_1_14rem] font-label wrap-anywhere">{model.id}</span>
        <span>
          Right <strong>{percent(model.rightRate)}</strong>
        </span>
        <span className="text-text-2">surely {percent(model.lowestRate)} or more</span>
        <span className="text-text-2">{cases(model.asked)}</span>
      </div>
      {model.sides ? (
        signing ? null : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2">
            {SIDES.map((s) => (
              <SideOf key={s} mine={may("sign")} asked={asked} side={s} of={model.sides![s]} />
            ))}
          </div>
        )
      ) : (
        <>
          <p className="m-0 text-sm text-text-2"><Sentences words={line ? lineInWords(line, { mine: may("sign"), asked }) : (inWords(model.why) ?? "It proposes no lines.")} /></p>
          {line && never ? <p data-never-sure="" className="m-0 text-sm text-text-2"><Sentences words={never} /></p> : null}
        </>
      )}
      {model.misses ? <MissesOf of={model.misses} /> : null}
      {typeof model.letPast === "number" ? <LetPast n={model.letPast} race={race.id} model={model.id} door={door} may={may} /> : null}
      {line && may("sign") && !race.notKept && !signing ? (
        <div>
          <Does may={may} press="sign" tone="primary" onClick={() => onSign(true)}>
            Sign these lines
          </Does>
        </div>
      ) : null}
      {line && signing ? <Sign asked={asked} may={may} model={model} race={race} door={door} signed={signed} onCancel={() => onSign(false)} onSaid={onSaid} /> : null}
    </li>
  );
}
