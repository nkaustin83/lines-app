// What a person sees while Lines works on a race. Nate's words, Dec 12, 9:58 a.m.: "We need some type of processing visual aide
// so the user knows that the race cost analysis is running and another for the actual race (some kind of racing visual, like race
// cars/F1 type of thing that fits Lines aesthetic)." Planning's leans, 1A and 2A: a thin line with a sweep while the cost is read,
// and, for the race, lights out, a lane for each model with its car, and a timing tower.
//
// A car moves only when its calls have come back: until the first count, the cars sit on the grid. Between two reads of the race,
// each car moves toward its real count at the pace those reads measured, and never past it, and the tower counts the same way:
// race-motion.ts, by Nate's "now" order of Dec 17, part 3. With reduced motion, the line and the cars hold still, and only the words
// and the numbers change. Black, white, and grey; red only on the lights.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { refusedOf, spentWords } from "./race.ts";
import { Sentences, Whole } from "./sentences.tsx";
import { advance, CATCH_UP_MS, countOf, driven, FINISH_MS, type Motion, onFinish, onRead, placeOf, placesBy, rightOf } from "./race-motion.ts";

/**
 * A race as it goes, as the server keeps it on the race's row. `seq` numbers each write from 0, `at` is when it was written, and
 * `from` when the first was, at the grid: by the server's clock, in ms. A row written before they were kept has none of the three.
 */
export type RaceProgress = { calls: number; back: number; spentUsd: number; capUsd: number; seq?: number; at?: number; from?: number; /** Each model the plan left out, and why. */ left?: readonly { id: string; why: string }[]; /** How another rule's answers were read as this one's, where they were. */ read?: Readonly<Record<string, string>>; models: readonly { id: string; calls: number; back: number; right: number; failed: number; spentUsd: number; /** Calls that failed as the Gateway said no to them: those cost nothing. */ refused?: number; /** Any other call back with no bill, failed or not. */ unbilled?: number; dropped: boolean }[] };

/** The race surface's own motion, and its stillness when a person asks for less. */
export const RACE_CSS = `
@keyframes lines-sweep { from { transform: translateX(-100%); } to { transform: translateX(500%); } }
.lines-sweep { animation: lines-sweep 1.6s linear infinite; }
.lines-car { will-change: left; }
@media (prefers-reduced-motion: reduce) { .lines-sweep { animation: none; } }
`;

const NUM = { fontFamily: "var(--wx-font-num)" };
const stillWanted = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** m:ss since a time. */
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
function useSince(since: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return clock(now - since);
}

/** 1A: while the plan reads the cases. It calls no model, so it has no counts to show, only that it is working. */
export function CostWait({ from, since }: { from: string; since: number }) {
  const elapsed = useSince(since);
  return (
    <div data-cost-wait="" className="grid gap-2">
      <div aria-hidden="true" className="relative h-[2px] overflow-hidden" style={{ background: "var(--wx-border)" }}>
        <div className="lines-sweep absolute inset-y-0 left-0 w-1/5" style={{ background: "var(--wx-text)" }} />
      </div>
      <p role="status" className="m-0 text-sm">
        <Sentences words={`Reading ${from}, to count the cases.`} /> <span data-elapsed="" style={NUM}>{elapsed}</span>
      </p>
      <p className="m-0 text-sm text-text-2"><Sentences words="Nothing has been called. This takes about a minute." /></p>
    </div>
  );
}

/**
 * The five lights, once per race. They follow the real race, by the orchestrator's call dec17-start-lights, Dec 17, Nate's to change
 * on his look: they fill red, 0.4 seconds apart, while the race is set up, hold at five, and all go out the moment the first call
 * comes back. So a car never moves under a lit light, and the cars still show the real count. The track keeps the count lit.
 */
function Lights({ lit }: { lit: number }) {
  return (
    <div data-lights={lit} aria-hidden="true" className="flex gap-2">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className="block size-3 rounded-full border" style={{ borderColor: "var(--wx-border-2)", background: n <= lit ? "var(--wx-bad)" : "transparent" }} />
      ))}
    </div>
  );
}

/** A small top-down F1 car, pointing toward the finish. Filled for the leader, in outline for the rest. */
function Car({ filled }: { filled: boolean }) {
  // The wheels are always solid; the body and wings are filled for the leader and drawn in outline for the rest.
  const body = filled ? { fill: "currentColor", stroke: "currentColor" } : { fill: "var(--wx-bg)", stroke: "currentColor" };
  return (
    <svg viewBox="0 0 28 14" width="28" height="14" aria-hidden="true" style={{ color: "var(--wx-text)", display: "block" }}>
      <g fill="currentColor">
        <rect x="6" y="0" width="4" height="3" rx="1" />
        <rect x="6" y="11" width="4" height="3" rx="1" />
        <rect x="18" y="0" width="4" height="3" rx="1" />
        <rect x="18" y="11" width="4" height="3" rx="1" />
      </g>
      <g strokeWidth="1" strokeLinejoin="round" {...body}>
        <rect x="0.5" y="2" width="2.5" height="10" rx="0.5" />
        <path d="M3 5.5 H8 L11 4 H19 L24 6 V8 L19 10 H11 L8 8.5 H3 Z" />
        <rect x="24.5" y="2.5" width="2.5" height="9" rx="0.5" />
      </g>
    </svg>
  );
}

const CHEQUER = "repeating-conic-gradient(var(--wx-text) 0 25%, var(--wx-bg) 0 50%) 0 0 / 4px 4px";

/** What is drawn of one car: its count, and how many of those were right. */
type Shown = { readonly back: number; readonly right: number };
/**
 * Each car's shown count, moved frame by frame between reads: race-motion.ts. A track that began on the grid starts its cars there;
 * one first drawn in the middle of a race, as on a page come back to, shows them where they are. Still, the real counts, as they are.
 *
 * When the race ends here, the cars drive the last stretch, in under a second, and `over` is true only once they are there. Nate's words
 * of Dec 16 were that they had only "a start and finish position", and a finish that came with the last calls took them there in one step.
 * A track first drawn when its race was over shows its end at once, and so does one asked to be still.
 */
function useShown(progress: RaceProgress | null, planned: RaceProgress, still: boolean, finished: boolean): { shown: ReadonlyMap<string, Shown>; places: readonly string[]; over: boolean } {
  const fromGrid = useRef(progress === null);
  const motions = useRef(new Map<string, Motion>());
  const [shown, setShown] = useState<ReadonlyMap<string, Shown>>(() => new Map(progress?.models.map((m) => [m.id, { back: m.back, right: m.right }]) ?? []));
  const [arrived, setArrived] = useState(finished);
  const [places, setPlaces] = useState<readonly string[]>(() => order((progress ?? planned).models).map((m) => m.id));
  const draw = () => {
    const now = new Map([...motions.current].map(([id, m]) => [id, { back: m.shown, right: rightOf(m) }]));
    const out = new Set(progress?.models.filter((m) => m.dropped).map((m) => m.id));
    setShown(now);
    setPlaces((was) => placesBy(was, (id) => ({ right: now.get(id)?.right ?? 0, out: out.has(id) })));
  };
  useLayoutEffect(() => {
    if (!progress) return;
    const at = progress.at ?? Date.now();
    for (const m of progress.models) {
      let was = motions.current.get(m.id);
      if (!was && fromGrid.current) was = onRead(undefined, { at: progress.from ?? at - CATCH_UP_MS, back: 0, right: 0 });
      const read = { at, back: m.back, right: m.right };
      const now = was && finished ? onFinish(was, read) : onRead(was, read);
      motions.current.set(m.id, still ? { ...now, shown: now.real } : now);
    }
    draw();
  }, [progress, still, finished]);
  useEffect(() => {
    if (!finished || arrived) return;
    const from = new Map(motions.current);
    const end = () => {
      for (const [id, m] of from) motions.current.set(id, driven(m, 1));
      draw();
      setArrived(true);
    };
    // Nothing is held back where nothing moves, or where no one looks.
    if (still || document.hidden || typeof requestAnimationFrame !== "function") return end();
    let began: number | null = null;
    let frame = 0;
    const tick = (t: number) => {
      if (began === null) began = t;
      const part = (t - began) / FINISH_MS;
      if (part >= 1) return end();
      for (const [id, m] of from) motions.current.set(id, driven(m, part));
      draw();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // A page put away partway draws no frame, and the race is over all the same.
    const late = setTimeout(end, FINISH_MS + 150);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(late);
    };
  }, [finished, arrived, still]);
  useEffect(() => {
    if (!progress || still || finished || typeof requestAnimationFrame !== "function") return;
    let last: number | null = null;
    let frame = 0;
    const tick = (t: number) => {
      const ms = last === null ? 0 : t - last;
      last = t;
      let moving = false;
      for (const [id, m] of motions.current) {
        const next = advance(m, ms);
        motions.current.set(id, next);
        if (next.shown < next.real) moving = true;
      }
      draw();
      if (moving) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [progress, still, finished]);
  return { shown, places, over: finished && (arrived || still) };
}

/** P1, P2, by right so far, then by calls back. A model out of the race comes last. */
const order = (models: RaceProgress["models"]) => [...models].sort((a, b) => Number(a.dropped) - Number(b.dropped) || b.right - a.right || b.back - a.back);

/**
 * On a narrow page a model has a line of its own, and its figures stand whole under it, each below its own head. Beside a name they had so
 * little room that "70 of 120" broke. A race's cost in cents never parts from its number.
 */
const NARROW = "@max-wide:grid @max-wide:grid-cols-[2.25rem_3.5rem_4.25rem_minmax(0,1fr)]";
const spent = (m: RaceProgress["models"][number]) => spentWords({ spentUsd: m.spentUsd, models: [m] }).replace(/^(\S+) (cents?)\b/, "$1\u00a0$2");

/** 2A: the race, from the lights to the finish. `progress` is null until the server has counted the first calls back. */
export function RaceTrack({ progress, planned, lights, finished, stopped, stay = false }: { /** What the race found is on this page alone, so nobody is told that they may leave it. */ stay?: boolean; progress: RaceProgress | null; planned: RaceProgress; lights: boolean; finished: boolean; stopped?: string | null }) {
  const [out, setOut] = useState(() => !lights || stillWanted());
  const [lit, setLit] = useState(0);
  // How many lights were drawn before they went out here, held, so a check waits on it, never on the lights' passing moments.
  const [ran, setRan] = useState<number | null>(null);
  const first = (progress?.back ?? 0) > 0;
  // One more light each 0.4 seconds, up to five, each waiting for the one before it to be drawn, so none is skipped on a busy machine.
  useEffect(() => {
    if (out || first || lit >= 5) return;
    const t = setTimeout(() => setLit(lit + 1), 400);
    return () => clearTimeout(t);
  }, [out, first, lit]);
  // The first call back puts them all out: in the same frame its car first moves, never after.
  useEffect(() => {
    if (out || !first) return;
    setRan(lit);
    setOut(true);
  }, [out, first, lit]);
  const lightsOn = !out && !first;
  const now = progress ?? planned;
  const { shown, places, over } = useShown(progress, planned, stillWanted(), finished);
  const seen = (m: RaceProgress["models"][number]) => (over ? m.back : Math.min(m.back, shown.get(m.id)?.back ?? m.back));
  /** In percent, of the calls counted beside it and no others. */
  const right = (m: RaceProgress["models"][number]) => Math.floor(((over ? m.right : Math.min(m.right, shown.get(m.id)?.right ?? m.right)) / countOf(seen(m))) * 100);
  const ranked = places.flatMap((id) => now.models.filter((m) => m.id === id));
  const leader = ranked[0] && ranked[0].back > 0 && !ranked[0].dropped ? ranked[0].id : null;
  return (
    <div data-race-track="" data-finished={over ? "" : undefined} data-lights-out={ran ?? undefined} className="grid gap-3">
      {lightsOn ? <Lights lit={lit} /> : null}
      <div className="grid gap-2">
        {now.models.map((m) => {
          const at = placeOf(seen(m), m.calls);
          return (
            <div key={m.id} className="grid gap-0.5">
              <span className="text-xs text-text-2 wrap-anywhere">{m.id}</span>
              <div data-lane={m.id} className="relative h-[18px]">
                <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px" style={{ background: "var(--wx-border-2)" }} />
                <span aria-hidden="true" data-finish="" className="absolute top-0 right-0 h-full w-2" style={{ background: CHEQUER }} />
                <span data-car={m.id} data-at={at.toFixed(3)} data-leader={leader === m.id ? "" : undefined} data-out={m.dropped ? "" : undefined} className="lines-car absolute top-[2px]" style={{ left: `calc(${at} * (100% - 36px))`, opacity: m.dropped ? 0.4 : 1 }}>
                  <Car filled={leader === m.id} />
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <table data-tower="" className="w-full border-collapse text-sm @max-wide:block" style={NUM}>
        <thead className="@max-wide:block">
          <tr className={`text-left text-xs text-text-2 ${NARROW}`}>
            <th className="py-1 pr-2 font-normal @max-wide:pb-0">Pos</th>
            <th className="py-1 pr-2 font-normal @max-wide:col-span-3 @max-wide:pb-0" style={{ fontFamily: "var(--wx-font-ui)" }}>Model</th>
            <th className="py-1 pr-2 text-right font-normal whitespace-nowrap @max-wide:col-span-2 @max-wide:pt-0 @max-wide:text-left">Calls back</th>
            <th className="py-1 pr-2 text-right font-normal @max-wide:pt-0 @max-wide:text-left">Right</th>
            <th className="py-1 text-right font-normal @max-wide:pt-0 @max-wide:text-left">Spent</th>
          </tr>
        </thead>
        <tbody className="@max-wide:block">
          {ranked.map((m, i) => (
            <tr key={m.id} data-tower-row={m.id} className={`border-t ${NARROW}`} style={{ borderColor: "var(--wx-border)" }}>
              <td className="py-1 pr-2 @max-wide:pb-0">{m.dropped ? "Out" : `P${i + 1}`}</td>
              <td className="py-1 pr-2 wrap-anywhere @max-wide:col-span-3 @max-wide:pb-0" style={{ fontFamily: "var(--wx-font-ui)" }}>{m.id}</td>
              <td className="py-1 pr-2 text-right whitespace-nowrap @max-wide:col-span-2 @max-wide:pt-0 @max-wide:text-left">{`${countOf(seen(m))} of ${m.calls}`}</td>
              {/* Right waits for the count beside it: never a percent beside "0 of 75". */}
              <td className="py-1 pr-2 text-right whitespace-nowrap @max-wide:pt-0 @max-wide:text-left">{countOf(seen(m)) > 0 && m.back - m.failed > 0 ? `${right(m)}%` : "none yet"}</td>
              <td className="py-1 text-right text-balance @max-wide:pt-0 @max-wide:text-left">{spent(m)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Left left={now.left} />
      <p role="status" data-race-status="" className="m-0 text-sm">
        <Sentences words={over ? `Finished: ${now.back} of ${now.calls} calls came back.${stopped ? ` ${stopped}` : ""}` : `Racing: ${now.models.reduce((n, m) => n + countOf(seen(m)), 0)} of ${now.calls} calls back.${stay ? "" : " You can leave this page; the race goes on."}`} />
      </p>
    </div>
  );
}

/** Each model the plan left out, and why: the engine's words, dec17-laya-training. Its car is missing from the race. */
export function Left({ left }: { left: readonly { id: string; why: string }[] | undefined }) {
  if (!left?.length) return null;
  return (
    <ul data-race-left="" className="m-0 grid list-none gap-1 p-0 text-sm">
      {left.map((d) => (
        <li key={d.id} data-race-left-model={d.id} className="wrap-anywhere">
          <Whole>
            <span className="font-label">Not in this race: {d.id}.</span>
          </Whole>{" "}
          <Sentences words={d.why} />
        </li>
      ))}
    </ul>
  );
}

/** The grid, before any call is back: each model the plan names, with its calls, and nothing yet. */
export const gridOf = (plan: { calls: number; capUsd: number; models: readonly { id: string; calls: number }[] }): RaceProgress => ({ calls: plan.calls, back: 0, spentUsd: 0, capUsd: plan.capUsd, models: plan.models.map((m) => ({ id: m.id, calls: m.calls, back: 0, right: 0, failed: 0, spentUsd: 0, dropped: false })) });

/** A finished race's track, from its own result, where its progress was not kept. */
export const trackOf = (race: { run: { models: readonly { id: string; asked: number; failed: number; right: number; spentUsd: number; why?: string | null }[]; spentUsd: number; capUsd: number } | null }): RaceProgress | null => {
  if (!race.run) return null;
  const models = race.run.models.map((m) => ({ id: m.id, calls: m.asked, back: m.asked, right: m.right, failed: m.failed, refused: refusedOf(m), spentUsd: m.spentUsd, dropped: false }));
  const back = models.reduce((n, m) => n + m.back, 0);
  return { calls: back, back, spentUsd: race.run.spentUsd, capUsd: race.run.capUsd, models };
};
