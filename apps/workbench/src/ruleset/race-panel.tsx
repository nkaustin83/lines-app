// A race, on a rule's row: pick the cases and the models, read what it costs, say go, and sign the lines it finds. Nate's
// words, Dec 10: "They definitely need to be able race and sign lines." It calls nothing until the cost is read and Race is
// pressed, and it signs nothing until the owner types the rule's name.
import { Button, cx, Notice } from "@wxbase/ui";
import { useEffect, useId, useState } from "react";

import { inWords } from "../refused.ts";
import { Pick } from "./pick.tsx";
import { CostWait, gridOf, Left, type RaceProgress, RaceTrack, trackOf } from "./race-track.tsx";
import { capToBegin, dollars, lastOf, linesInWords, money, percent, type Race, type RaceDoor, type RaceLook, type RacePlan, type RaceWant, type RacedModel } from "./race.ts";

const FIELD = "rounded-sm border border-border-2 bg-bg px-2 py-1 text-sm text-text";
const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

type Step =
  | { at: "wait" }
  | { at: "none" }
  | { at: "pick" }
  | { at: "cost"; want: RaceWant; plan: RacePlan }
  /** A race going: begun here, with its lights, or one a person came back to, which the server's own row shows. */
  | { at: "racing"; grid: RaceProgress; progress: RaceProgress | null; lights: boolean; cameBack: boolean }
  /** Its result, and, for one that was watched, the track at the finish above it. */
  | { at: "found"; race: Race; track?: RaceProgress | undefined };
/** How often a page reads a race as it goes: Nate's "now" order of Dec 17, part 3, "the page reads it every 500 ms". */
export const EVERY_MS = 500;
const running = (races: readonly Race[], rule: string) => races.find((r) => r.rule === rule && r.endedAt === null) ?? null;
type Props = { rule: string; race: RaceDoor; onDone: () => void; onSaid: (words: string) => void };

export function RacePanel({ rule, race, onDone, onSaid }: Props) {
  const [look, setLook] = useState<RaceLook | null>(null);
  const [step, setStep] = useState<Step>({ at: "wait" });
  const [told, setTold] = useState<string | null>(null);

  useEffect(() => {
    let here = true;
    void race.look().then((got) => {
      if (!here) return;
      if ("why" in got) return setTold(got.why);
      const last = lastOf(got.races, rule);
      const going = running(got.races, rule);
      setLook(got);
      // A race of this rule still going, begun here before or by another admin: it shows where it is, and goes on.
      if (going?.progress) return setStep({ at: "racing", grid: going.progress, progress: going.progress, lights: false, cameBack: true });
      setStep(last ? { at: "found", race: last } : { at: got.may === false ? "none" : "pick" });
    });
    return () => {
      here = false;
    };
  }, [race, rule]);

  const seeCost = async (want: RaceWant) => {
    setTold(null);
    const plan = await race.plan(want);
    if ("why" in plan) return setTold(plan.why);
    setStep({ at: "cost", want, plan });
  };
  const go = async (want: RaceWant, plan: RacePlan, capUsd: number, typed: string) => {
    setTold(null);
    const grid = gridOf(plan);
    setStep({ at: "racing", grid, progress: null, lights: true, cameBack: false });
    // The plan's own name, so the race is run on exactly the cases its cost was stated on, with no second read.
    const got = await race.run(want, { estimateUsd: plan.estimateUsd, capUsd, typed, plan: plan.plan });
    if ("run" in got && got.run) return setStep({ at: "found", race: got, track: got.progress ?? trackOf(got) ?? grid });
    setTold(("why" in got ? got.why : null) ?? "The race did not finish.");
    setStep({ at: "cost", want, plan });
  };

  // While a race goes, its row is read every few seconds: its cars move only by the calls that have come back.
  const racing = step.at === "racing";
  const cameBack = step.at === "racing" && step.cameBack;
  useEffect(() => {
    if (!racing) return;
    let here = true;
    const t = setInterval(() => {
      void race.look().then((got) => {
        if (!here || "why" in got) return;
        const going = running(got.races, rule);
        if (going?.progress) return setStep((s) => (s.at === "racing" ? { ...s, progress: going.progress ?? null } : s));
        // One come back to has ended: its result opens. One begun here ends with its own answer.
        const last = lastOf(got.races, rule);
        if (cameBack && last) setStep({ at: "found", race: last, track: last.progress ?? undefined });
      });
    }, EVERY_MS);
    return () => {
      here = false;
      clearInterval(t);
    };
  }, [racing, cameBack, race, rule]);

  return (
    <div ref={reveal} data-race-panel="" className="grid max-w-[46rem] gap-3 rounded-sm border border-border-2 bg-bg-2 p-3">
      <h4 className="m-0 text-sm font-label">Race models on {rule}</h4>
      {told ? <Notice kind="warning">{inWords(told)}</Notice> : null}
      {step.at === "pick" && look ? <PickRace rule={rule} look={look} onCost={seeCost} onDone={onDone} /> : null}
      {step.at === "cost" ? <Cost plan={step.plan} onGo={(cap, typed) => void go(step.want, step.plan, cap, typed)} onBack={() => setStep({ at: "pick" })} /> : null}
      {step.at === "racing" ? <RaceTrack planned={step.grid} progress={step.progress} lights={step.lights} finished={false} /> : null}
      {step.at === "found" && step.track ? <RaceTrack planned={step.track} progress={step.track} lights={false} finished stopped={step.race.run?.stopped ?? null} /> : null}
      {step.at === "found" ? <Found race={step.race} door={race} may={look?.may !== false} onAgain={() => setStep({ at: "pick" })} onDone={onDone} onSaid={onSaid} /> : null}
      {step.at === "wait" || step.at === "none" ? (
        <div className="flex flex-wrap items-center gap-2">
          {step.at === "none" ? <p className="m-0 flex-1 text-sm text-text-2">No race of {rule} yet. An admin starts one.</p> : told ? null : <p className="m-0 flex-1 text-sm text-text-2">Reading the models there are.</p>}
          <Button tone="quiet" onClick={onDone}>
            Close
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const MOSTS = [50, 150, 300, 500];
function PickRace({ rule, look, onCost, onDone }: { rule: string; look: RaceLook; onCost: (want: RaceWant) => Promise<void>; onDone: () => void }) {
  const mine = look.labeled?.[rule] ?? 0;
  const froms = [...(mine && look.repo ? [{ value: "labels", words: `Your labels on ${look.repo}, ${mine} ${mine === 1 ? "case" : "cases"}` }] : []), ...(look.repo ? [{ value: "issues", words: `Closed issues of ${look.repo}` }] : []), ...(look.taps ? [{ value: "taps", words: "Your taps in the Brief" }] : [])];
  const [from, setFrom] = useState(froms[0]?.value ?? "issues");
  const [most, setMost] = useState(150);
  const [models, setModels] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const cost = async () => {
    setBusy(Date.now());
    await onCost({ rule, models, from: from === "taps" || from === "labels" ? from : "issues", most });
    setBusy(null);
  };
  return (
    <>
      <p className="m-0 text-sm text-text-2">Each model answers cases a person already labeled. You see how often each is right, and where its two lines would sit.</p>
      {froms.length ? (
        <div className="flex flex-wrap items-end gap-3">
          <Pick label="Cases" value={from} choices={froms} onPick={setFrom} />
          <Pick label="At most" value={String(most)} choices={MOSTS.map((n) => ({ value: String(n), words: `${n} cases` }))} onPick={(v) => setMost(Number(v))} />
        </div>
      ) : (
        <Notice kind="warning">There are no cases to race on. The owner of this Lines sets LINES_CASES_REPO on Vercel, to race on that repo's closed issues.</Notice>
      )}
      <fieldset className="m-0 grid gap-1 border-0 p-0">
        <legend className="p-0 pb-1 text-xs text-text-2">Models</legend>
        {look.models.length ? null : <p className="m-0 text-sm text-text-2">The gateway's list of models could not be read. Try again in a minute.</p>}
        {look.models.map((m) => {
          const keeps = m.zeroDataRetention === "none";
          return (
            <label key={m.id} className={cx("flex min-w-0 items-baseline gap-2 text-sm", keeps && "text-text-2")}>
              <input type="checkbox" className="accent-text" checked={models.includes(m.id)} disabled={keeps} onChange={(e) => setModels(e.target.checked ? [...models, m.id] : models.filter((x) => x !== m.id))} />
              <span className="min-w-0 wrap-anywhere">{m.id}</span>
              <span className="text-xs text-text-2">{keeps ? "keeps what it is sent, so it needs an exception you sign" : "keeps nothing"}</span>
            </label>
          );
        })}
      </fieldset>
      {look.can ? null : <p className="m-0 text-sm text-attn">This Lines may not call a model here, so you can see the cost and not race.</p>}
      <div className="flex flex-wrap gap-2">
        <Button tone="primary" disabled={busy !== null || !models.length || !froms.length} onClick={() => void cost()}>
          See the cost
        </Button>
        <Button tone="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
      {busy !== null ? <CostWait from={from === "taps" ? "your taps in the Brief" : from === "labels" ? `your labels on ${look.repo ?? "the cases repo"}` : `closed issues of ${look.repo ?? "the cases repo"}`} since={busy} /> : null}
    </>
  );
}

function Cost({ plan, onGo, onBack }: { plan: RacePlan; onGo: (capUsd: number, typed: string) => void; onBack: () => void }) {
  const [cap, setCap] = useState(String(capToBegin(plan)));
  const [typed, setTyped] = useState("");
  const id = useId();
  const usd = dollars(cap);
  const over = usd !== null && usd > plan.capUsd;
  const ready = usd !== null && usd >= plan.estimateUsd && (!over || typed === "yes");
  return (
    <>
      <p data-race-cost="" className="m-0 text-sm">
        {plan.cases} cases, {plan.models.length === 1 ? "one model" : `${plan.models.length} models`}: {plan.calls} calls, for about <strong>{money(plan.estimateUsd)}</strong>. Nothing has been called yet.
      </p>
      <p className="m-0 text-sm text-text-2">{Object.entries(plan.byOption).map(([o, n]) => `${o} ${n}`).join(", ")}</p>
      <Left left={plan.dropped} />
      {plan.cases < 35 ? <p className="m-0 text-sm text-attn">That is few. A line needs about 35 cases above it, so this race may find none.</p> : null}
      <label className="grid max-w-[14rem] gap-1 text-xs text-text-2">
        Spend no more than, in dollars
        <input className={FIELD} inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} />
      </label>
      {usd === null ? <p className="m-0 text-sm text-attn">Write an amount, like 0.05.</p> : usd < plan.estimateUsd ? <p className="m-0 text-sm text-attn">That is less than it would cost.</p> : null}
      {over ? (
        <label htmlFor={id} className="grid max-w-[22rem] gap-1 text-sm">
          That may spend more than this Lines' own cap of {money(plan.capUsd)}. Type yes to let it.
          <input id={id} className={cx(FIELD, "max-w-[8rem]")} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button tone="primary" disabled={!ready} onClick={() => (usd === null ? undefined : onGo(usd, typed))}>
          Race
        </Button>
        <Button tone="quiet" onClick={onBack}>
          Back
        </Button>
      </div>
    </>
  );
}

function Found({ race, door, may, onAgain, onDone, onSaid }: { race: Race; door: RaceDoor; may: boolean; onAgain: () => void; onDone: () => void; onSaid: (words: string) => void }) {
  const [signing, setSigning] = useState<string | null>(null);
  if (!race.run) return null;
  const { run } = race;
  return (
    <>
      <p className="m-0 text-sm text-text-2">
        Raced {new Date(race.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}, for {money(run.spentUsd)}.{run.stopped ? ` It stopped before the end: ${run.stopped}` : ""}
      </p>
      <ul className="m-0 grid list-none gap-2 p-0">
        {run.models.map((m) => (
          <FoundModel key={m.id} may={may} model={m} race={race} door={door} signing={signing === m.id} onSign={(on) => setSigning(on ? m.id : null)} onSaid={onSaid} />
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {may ? <Button onClick={onAgain}>Race again</Button> : null}
        <Button tone="quiet" onClick={onDone}>
          Close
        </Button>
      </div>
    </>
  );
}

function FoundModel({ may, model, race, door, signing, onSign, onSaid }: { may: boolean; model: RacedModel; race: Race; door: RaceDoor; signing: boolean; onSign: (on: boolean) => void; onSaid: (words: string) => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  const { line } = model;
  const sign = async () => {
    setBusy(true);
    const got = await door.sign(race, model.id, typed);
    setBusy(false);
    if (got.outcome === "done") return onSaid(got.says);
    setTold(got.outcome === "asks" ? got.says : got.why);
  };
  return (
    <li data-raced={model.id} className="grid gap-2 rounded-sm border border-border bg-bg p-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <span className="min-w-0 flex-1 font-label wrap-anywhere">{model.id}</span>
        <span>
          Right <strong>{percent(model.rightRate)}</strong>
        </span>
        <span className="text-text-2">surely {percent(model.lowestRate)} or more</span>
        <span className="text-text-2">{model.asked} cases</span>
      </div>
      <p className="m-0 text-sm text-text-2">{line ? linesInWords(line) : (inWords(model.why) ?? "It proposes no lines.")}</p>
      {told ? <Notice kind="warning">{inWords(told)}</Notice> : null}
      {line && may && !signing ? (
        <div>
          <Button tone="primary" onClick={() => onSign(true)}>
            Sign these lines
          </Button>
        </div>
      ) : null}
      {line && signing ? (
        <div data-sign="" className="grid gap-2">
          <label className="grid max-w-[22rem] gap-1 text-sm">
            To sign, type the rule's name: {race.rule}
            <input className={FIELD} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button tone="primary" disabled={busy || typed.trim().toLowerCase() !== race.rule} onClick={() => void sign()}>
              Sign
            </Button>
            <Button tone="quiet" onClick={() => onSign(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
