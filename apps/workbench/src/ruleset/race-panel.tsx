// A race, on a rule's row: pick the cases and the models, read what it costs, say go, and sign the lines it finds. Nate's
// words, Dec 10: "They definitely need to be able race and sign lines." It calls nothing until the cost is read and Race is
// pressed, and it signs nothing until the owner types the rule's name.
import { Button, cx, Notice } from "@wxbase/ui";
import { useEffect, useId, useRef, useState } from "react";

import type { Rule } from "@eve-lines/shapes";

import { inWords } from "../refused.ts";
import { unbroken } from "../whole.ts";
import { Does } from "./does.tsx";
import { raceWaitsUntil, type Updating } from "./live.ts";
import type { May } from "./may.ts";
import { Pick } from "./pick.tsx";
import { CostWait, gridOf, Left, type RaceProgress, RaceTrack, trackOf } from "./race-track.tsx";
import { Beside, FoundModel } from "./race-report.tsx";
import { bestToSign, capToBegin, costIsSure, dollars, goingOf, lastOf, linesOfModel, lostWords, money, spentWords, type Race, type RaceDoor, type RaceLook, type RacePlan, type RaceWant, measuredFirst, neverSure, readAsWords, saysYes } from "./race.ts";
import { reveal } from "./reveal.ts";
import type { SignedLine } from "./ruleset.ts";
import { Sentences, Whole } from "./sentences.tsx";
import { NO_LINES, NO_RACE, ONLY_OWNER, SIGNED_ALREADY } from "./sign-at.ts";
import { TYPE_WORDS, typeOf } from "./types.ts";

/** Whether every line the race's best model proposes is signed as it is. A side of a Flag left out is still there to sign. */
const isSigned = (race: Race, signed: readonly SignedLine[] | undefined): boolean => {
  const best = bestToSign(race.run?.models ?? []);
  return best !== null && linesOfModel(best).every((l) => signed?.some((s) => s.model === best.id && s.answer === l.answer && s.call === l.call && s.file === l.file));
};
const FIELD = "rounded-sm border border-border-2 bg-bg px-2 py-1 text-sm text-text";

type Step =
  | { at: "wait" }
  | { at: "none" }
  /** `was` is what a race that has nothing to show was asked for, so it is picked again already. */
  | { at: "pick"; was?: RaceWant }
  /** `pressed`: Race was pressed here, so the page no longer says that nothing has been called. */
  | { at: "cost"; want: RaceWant; plan: RacePlan; pressed?: true }
  /** A race going: begun here, with its lights, or one a person came back to, which the server's own row shows, by its id. */
  | { at: "racing"; grid: RaceProgress; progress: RaceProgress | null; lights: boolean; cameBack: string | null }
  /** Its result, and, for one that was watched, the track at the finish above it. */
  | { at: "found"; race: Race; track?: RaceProgress | undefined };
/** How often a page reads a race as it goes: Nate's "now" order of Dec 17, part 3, "the page reads it every 500 ms". */
export const EVERY_MS = 500;
/** A line needs about this many cases above it, as a race finds one. A Flag's are counted on each side. */
const ENOUGH = 35;
type Props = { /** The rule, as Rules has it now. */ rule: Rule; /** What this person may do to it. */ may: May; /** It runs only when asked, so its lines read as what they do there. */ asked?: boolean; /** The newest change the running Lines does not have yet, of any rule: a race's start waits for it, for a while. */ updating?: Updating | null | undefined; /** Told which rule is racing here, and null once it is not. */ onRacing?: ((rule: string | null) => void) | undefined; /** Its signed lines now. */ signed?: readonly SignedLine[] | undefined; /** The page was opened to sign this rule: the last race opens at its sign box, and nothing is pressed. */ toSign?: boolean; race: RaceDoor; onDone: () => void; onSaid: (words: string) => void };

export function RacePanel({ rule: whole, may, asked = false, updating = null, signed, toSign = false, race, onRacing, onDone, onSaid }: Props) {
  const rule = whole.id;
  const mayRun = may("run");
  const [look, setLook] = useState<RaceLook | null>(null);
  const [step, setStep] = useState<Step>({ at: "wait" });
  const [told, setTold] = useState<string | null>(null);

  useEffect(() => {
    let here = true;
    void race.look(rule).then((got) => {
      if (!here) return;
      if ("why" in got) return setTold(got.why);
      const last = lastOf(got.races, rule);
      const going = goingOf(got.races, rule);
      setLook(got);
      // A race of this rule still going, begun here before or by another admin: it shows where it is, and goes on.
      if (going?.progress) return setStep({ at: "racing", grid: going.progress, progress: going.progress, lights: false, cameBack: going.id });
      setStep(last ? { at: "found", race: last } : { at: mayRun ? "pick" : "none" });
    });
    return () => {
      here = false;
    };
  }, [race, rule, mayRun]);

  const seeCost = async (want: RaceWant) => {
    setTold(null);
    const plan = await race.plan(want);
    if ("why" in plan) return setTold(plan.why);
    setStep({ at: "cost", want, plan });
  };
  const go = async (want: RaceWant, plan: RacePlan, capUsd: number, typed: string) => {
    setTold(null);
    const grid = gridOf(plan);
    setStep({ at: "racing", grid, progress: null, lights: true, cameBack: null });
    // The plan's own name, so the race is run on exactly the cases its cost was stated on, with no second read.
    const got = await race.run(want, { estimateUsd: plan.estimateUsd, capUsd, typed, plan: plan.plan });
    if ("id" in got) return asItStands(got, want, plan);
    setTold(got.why);
    setStep({ at: "cost", want, plan, pressed: true });
    // Its answer may be all that was lost. The race has the plan's own id, so it is found by that, and nothing is raced to look.
    const seen = plan.plan ? await race.look() : null;
    const it = seen && "races" in seen ? seen.races.find((r) => r.id === plan.plan) : undefined;
    if (it) asItStands(it, want, plan);
  };
  /** Shows one race as the server has it: what it found, where it is, or that it has nothing to show, and what that cost. */
  const asItStands = (it: Race, want?: RaceWant, plan?: RacePlan) => {
    if (it.run) {
      setTold(null);
      return setStep({ at: "found", race: it, track: it.progress ?? trackOf(it) ?? undefined });
    }
    if (it.endedAt === null && it.progress) {
      setTold(null);
      return setStep({ at: "racing", grid: it.progress, progress: it.progress, lights: false, cameBack: it.id });
    }
    const { why, called } = lostWords(it);
    setTold(why);
    // One that called models has used its plan, so its cost is stated again before it is raced again.
    setStep(want && plan && !called ? { at: "cost", want, plan, pressed: true } : { at: "pick", ...(want ? { was: want } : {}) });
  };

  // While a race goes, its row is read every few seconds: its cars move only by the calls that have come back.
  const racing = step.at === "racing";
  // Rules says so beside Convert: a yes given while a race goes starts a deploy, which could cut it off.
  useEffect(() => {
    if (!racing) return;
    onRacing?.(rule);
    return () => onRacing?.(null);
  }, [racing, rule, onRacing]);
  const cameBack = step.at === "racing" && step.cameBack;
  useEffect(() => {
    if (!racing) return;
    let here = true;
    const t = setInterval(() => {
      void race.look().then((got) => {
        if (!here || "why" in got) return;
        const going = goingOf(got.races, rule);
        if (going?.progress) return setStep((s) => (s.at === "racing" ? { ...s, progress: going.progress ?? null } : s));
        // One come back to has ended: what it found opens, or why there is nothing. One begun here ends with its own answer.
        const it = cameBack ? got.races.find((r) => r.id === cameBack) : undefined;
        if (it) asItStands(it);
      });
    }, EVERY_MS);
    return () => {
      here = false;
      clearInterval(t);
    };
  }, [racing, cameBack, race, rule]);

  // Opened to sign, and why there is no box to sign in, where there is none.
  const last = look ? lastOf(look.races, rule) : null;
  const toSayOfSigning = !toSign || !look ? null : !may("sign") ? ONLY_OWNER : !last ? NO_RACE(rule) : isSigned(last, signed) ? SIGNED_ALREADY : last.run && !bestToSign(last.run.models) ? NO_LINES : null;

  return (
    <div ref={reveal} data-race-panel="" className="grid max-w-[46rem] gap-3 rounded-sm border border-border-2 bg-bg-2 p-3">
      <h4 className="m-0 text-sm font-label text-balance">
        {mayRun ? "Race models on" : "A race of"} {rule}, a {TYPE_WORDS[typeOf(whole)]}
      </h4>
      {toSayOfSigning ? <p data-to-sign="" role="status" className="m-0 text-sm"><Sentences words={toSayOfSigning} /></p> : null}
      {told ? <Notice kind="warning"><Sentences words={inWords(told)} /></Notice> : null}
      {step.at === "pick" && look ? <PickRace rule={whole} may={may} look={look} was={step.was} onCost={seeCost} onDone={onDone} /> : null}
      {step.at === "cost" ? <Cost plan={step.plan} pressed={step.pressed === true} may={may} updating={updating} onGo={(cap, typed) => void go(step.want, step.plan, cap, typed)} onBack={() => setStep({ at: "pick" })} /> : null}
      {/* One track from the lights to the finish, so its cars drive the last stretch from where they are. The report under it waits on nothing. */}
      {step.at === "racing" ? <RaceTrack key="track" planned={step.grid} progress={step.progress} lights={step.lights} finished={false} /> : step.at === "found" && step.track ? <RaceTrack key="track" planned={step.track} progress={step.track} stay={step.race.notKept !== undefined} lights={false} finished stopped={step.race.run?.stopped ?? null} /> : null}
      {step.at === "found" ? <Found never={neverSure(step.race.run?.askOnly, whole.wayOut, { mine: may("sign"), asked })} asked={asked} race={step.race} door={race} signed={signed} toSign={toSign} may={may} onAgain={() => setStep({ at: "pick" })} onDone={onDone} onSaid={onSaid} /> : null}
      {step.at === "wait" || step.at === "none" ? (
        <div className="flex flex-wrap items-center gap-2">
          {step.at === "none" ? <p className="m-0 flex-1 text-sm text-text-2"><Sentences words={`No race of ${rule} yet. An admin starts one.`} /></p> : told ? null : <p className="m-0 flex-1 text-sm text-text-2"><Sentences words="Reading the models there are." /></p>}
          <Button tone="quiet" onClick={onDone}>
            Close
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const MOSTS = [50, 150, 300, 500];
function PickRace({ rule: whole, may, look, was, onCost, onDone }: { rule: Rule; may: May; look: RaceLook; was: RaceWant | undefined; onCost: (want: RaceWant) => Promise<void>; onDone: () => void }) {
  const rule = whole.id;
  const type = typeOf(whole);
  const others = look.others ?? [];
  const labeled = look.labeled?.[rule] ?? 0;
  // Only the owner taps in the Brief, and only the owner signs.
  const mine = may("sign");
  const taps = `${mine ? "your" : "the owner's"} taps in the Brief`;
  const froms = [...(labeled && look.repo ? [{ value: "labels", words: `Labels on ${look.repo}, ${labeled} ${labeled === 1 ? "case" : "cases"}` }] : []), ...(look.repo ? [{ value: "issues", words: `Closed issues of ${look.repo}` }] : []), ...(look.taps ? [{ value: "taps", words: taps.replace(/^./, (c) => c.toUpperCase()) }] : []), ...others.map((o) => ({ value: `race:${o.rule}`, words: `The ${o.cases} cases ${o.rule} was measured on` }))];
  const [from, setFrom] = useState((was?.from === "race" ? `race:${was.of}` : was?.from) ?? froms[0]?.value ?? "issues");
  // Another rule's cases are raced whole, however many they are.
  const of = others.find((o) => from === `race:${o.rule}`);
  const [most, setMost] = useState(was?.most ?? 150);
  const [models, setModels] = useState<readonly string[]>(was?.models ?? []);
  const [busy, setBusy] = useState<number | null>(null);
  const cost = async () => {
    setBusy(Date.now());
    await onCost({ rule, models, ...(of ? { from: "race", of: of.rule } : { from: from === "taps" || from === "labels" ? from : "issues" }), most });
    setBusy(null);
  };
  return (
    <>
      <p className="m-0 text-sm text-text-2"><Sentences words={`Each model answers cases a person already labeled. ${type === "flag" ? "You see how often each is right when it says yes, and when it says no, and where the lines for each would sit." : type === "rate" ? "You see how often each picks the exact level, how far off it is when it does not, and where its two lines would sit." : "You see how often each is right, and where its two lines would sit."}`} /></p>
      {froms.length ? (
        <div className="flex flex-wrap items-end gap-3">
          <Pick label="Cases" value={from} choices={froms} onPick={setFrom} />
          {of ? null : <Pick label="At most" value={String(most)} choices={MOSTS.map((n) => ({ value: String(n), words: `${n} cases` }))} onPick={(v) => setMost(Number(v))} />}
        </div>
      ) : (
        <Notice kind="warning"><Sentences words="There are no cases to race on. The owner of this Lines sets LINES_CASES_REPO on Vercel, to race on that repo's closed issues." /></Notice>
      )}
      <fieldset className="m-0 grid gap-1 border-0 p-0">
        <legend className="p-0 pb-1 text-xs text-text-2">Models</legend>
        {look.models.length ? null : <p className="m-0 text-sm text-text-2"><Sentences words="The gateway's list of models could not be read. Try again in a minute." /></p>}
        {measuredFirst(look.models, of?.models).map((m) => {
          const keeps = m.zeroDataRetention === "none";
          const measured = of?.models?.includes(m.id) ? of.rule : null;
          return (
            <label key={m.id} className={cx("grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 text-sm", keeps && "text-text-2")}>
              <input type="checkbox" className="accent-text" checked={models.includes(m.id)} disabled={keeps} onChange={(e) => setModels(e.target.checked ? [...models, m.id] : models.filter((x) => x !== m.id))} />
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="min-w-0 wrap-anywhere">{m.id}</span>
                <span className="text-xs text-balance text-text-2">{keeps ? `keeps what it is sent, so it needs an exception ${mine ? "you sign" : "the owner signs"}` : "keeps nothing"}</span>
                {measured ? <span data-measured-on={measured} className="basis-full text-xs text-balance">{measured} was measured on this one, so the two can be set side by side</span> : null}
              </span>
            </label>
          );
        })}
      </fieldset>
      {look.can ? null : <p className="m-0 text-sm text-attn"><Sentences words="This Lines may not call a model here, so you can see the cost and not race." /></p>}
      <div className="flex flex-wrap gap-2">
        <Does may={may} press="run" tone="primary" disabled={busy !== null || !models.length || !froms.length} onClick={() => void cost()}>
          See the cost
        </Does>
        <Button tone="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
      {busy !== null ? <CostWait from={of ? `the cases ${of.rule} was measured on` : from === "taps" ? taps : from === "labels" ? `the labels on ${look.repo ?? "the cases repo"}` : `closed issues of ${look.repo ?? "the cases repo"}`} since={busy} /> : null}
    </>
  );
}

/** Whether a wait is over, looked at each second while it is not. */
function useWaits(until: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  const waits = until !== null && now < until;
  useEffect(() => {
    if (!waits) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [waits]);
  return waits;
}

/** What is few, said by the type: a Flag's lines are drawn on each side alone, so its fewer answer decides. */
function fewWords(plan: RacePlan): string | null {
  if (plan.form !== "flag") return plan.cases < ENOUGH ? `That is few. A line needs about ${ENOUGH} cases above it, so this race may find none.` : null;
  const few = (["yes", "no"] as const).filter((s) => (plan.byOption[s] ?? 0) < ENOUGH);
  return few.length ? `Few of them are ${few.join(" or ")}. A line on either side needs about ${ENOUGH} cases answered that way, so this race may find none there.` : null;
}

function Cost({ plan, pressed, may, updating, onGo, onBack }: { plan: RacePlan; pressed: boolean; may: May; updating: Updating | null; onGo: (capUsd: number, typed: string) => void; onBack: () => void }) {
  const [cap, setCap] = useState(String(capToBegin(plan)));
  const [typed, setTyped] = useState("");
  const id = useId();
  const usd = dollars(cap);
  const over = usd !== null && usd > plan.capUsd;
  const waits = useWaits(raceWaitsUntil(updating));
  const few = fewWords(plan);
  const ready = !waits && usd !== null && usd >= plan.estimateUsd && (!over || saysYes(typed));
  return (
    <>
      <p data-race-cost="" className="m-0 text-sm">
        <Whole>
          {plan.cases} cases, {plan.models.length === 1 ? "one model" : `${plan.models.length} models`}: {plan.calls} calls, for about <strong>{money(plan.estimateUsd)}</strong>.
        </Whole>
        {pressed ? null : <> <Whole>Nothing has been called yet.</Whole></>}
      </p>
      {plan.read ? <p data-race-read="" className="m-0 max-w-[60ch] text-sm"><Sentences words={plan.read} /></p> : null}
      <p className="m-0 text-sm text-text-2"><Whole>{(plan.options ?? Object.keys(plan.byOption)).map((o) => `${o}\u00a0${plan.byOption[o] ?? 0}`).join(", ")}{plan.form === "rate" ? ", lowest\u00a0first" : ""}</Whole></p>
      {plan.leftOut ? <p data-left-out-cases="" className="m-0 text-sm"><Sentences words={`${plan.leftOut} ${plan.leftOut === 1 ? "case of that race is" : "cases of that race are"} left out: the issue is gone, moved, or could not be read.`} /></p> : null}
      <Left left={plan.dropped} />
      {few ? <p className="m-0 text-sm text-attn"><Sentences words={few} /></p> : null}
      <label className="grid max-w-[14rem] gap-1 text-xs text-text-2">
        Spend no more than, in dollars
        <input className={FIELD} inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} />
      </label>
      {usd === null ? <p className="m-0 text-sm text-attn"><Sentences words="Write an amount, like 0.05." /></p> : usd < plan.estimateUsd ? <p className="m-0 text-sm text-attn"><Sentences words="That is less than it would cost." /></p> : null}
      {over ? (
        <label htmlFor={id} className="grid max-w-[22rem] gap-1 text-sm">
          <span>
            <Sentences words={`That may spend more than this Lines' own cap of ${money(plan.capUsd)}. Type yes to let it.`} />
          </span>
          <input id={id} className={cx(FIELD, "max-w-[8rem]")} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
      ) : null}
      {over && typed.trim() && !saysYes(typed) ? <p data-not-yes="" role="status" className="m-0 text-sm text-attn"><Sentences words="That box does not say yes, so Race stays shut." /></p> : null}
      {waits && updating ? (
        <p data-race-waits="" role="status" className="m-0 text-sm">
          <Sentences words={`Lines is updating with a change to ${updating.rule}. A race begun now could be cut off, so Race opens when the update is in. It waits three minutes at most.`} />
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Does may={may} press="run" tone="primary" disabled={!ready} onClick={() => (usd === null ? undefined : onGo(usd, saysYes(typed) ? "yes" : typed))}>
          Race
        </Does>
        <Button tone="quiet" onClick={onBack}>
          Back
        </Button>
      </div>
    </>
  );
}

function Found({ never, asked, race, door, signed, toSign, may, onAgain, onDone, onSaid }: { never: string | null; asked: boolean; race: Race; door: RaceDoor; signed: readonly SignedLine[] | undefined; toSign: boolean; may: May; onAgain: () => void; onDone: () => void; onSaid: (words: string) => void }) {
  const [signing, setSigning] = useState<string | null>(() => (toSign && may("sign") && race.run && !race.notKept && !isSigned(race, signed) ? (bestToSign(race.run.models)?.id ?? null) : null));
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (toSign) reveal(box.current?.querySelector<HTMLElement>("[data-sign]") ?? null);
  }, [toSign]);
  if (!race.run) return null;
  const { run } = race;
  const spent = costIsSure(run) || run.spentUsd > 0;
  return (
    <>
      {race.notKept ? <div data-not-kept=""><Notice kind="warning"><Sentences words={race.notKept} /></Notice></div> : null}
      <p className="m-0 text-sm text-text-2">
        {/* Two statements, so where both do not fit on a line, it ends between them. */}
        <Whole>{`Raced ${unbroken(new Date(race.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}${spent ? "," : "."}`}</Whole>{" "}
        <Whole>{spent ? `for ${spentWords(run)}.` : "What it spent is not known."}</Whole>
        {run.stopped ? <> <Sentences words={run.stopped} /></> : null}
      </p>
      <ul ref={box} className="m-0 grid list-none gap-2 p-0">
        {run.models.map((m) => (
          <FoundModel key={m.id} never={never} asked={asked} may={may} signed={signed} model={m} race={race} door={door} signing={signing === m.id} onSign={(on) => setSigning(on ? m.id : null)} onSaid={onSaid} />
        ))}
      </ul>
      {run.sameAs ? <Beside rule={race.rule} of={run.sameAs} read={readAsWords(run.sameAs.rule, race.progress?.read, run.form)} /> : null}
      <div className="flex flex-wrap gap-2">
        <Does may={may} press="run" onClick={onAgain}>Race again</Does>
        <Button tone="quiet" onClick={onDone}>
          Close
        </Button>
      </div>
    </>
  );
}
