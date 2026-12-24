// Convert as a lap, as Nate picked it, Dec 19, 1:02 a.m.: "My pick on planning's Convert lap page, Dec 19: D." D is "E Ink circuit": a real
// track, split into a sector for each step, with the board of cells and splits under it. A sector is drawn dithered while its step runs
// and solid once it is done. The car, the clock and the cells are redrawn twice a second, as an E Ink page is, and the board is inverted
// once when a sector closes. What it knows is convert-lap.ts; this only draws it. Black, white and grey: no new color.
import { type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { CELLS, cellsOf, DRAWN_EVERY_MS, drawnAt, type LapNow, lapNow, lapTime, mayFlash, type Running, type Sector, type ServerSplits, stepOf, tenths } from "./convert-lap.ts";
import { HIGH, lineOf, namesOn, trackOf, WIDE } from "./lap-tracks.ts";
import { reveal } from "./reveal.ts";
import { Sentences, Whole } from "./sentences.tsx";

/** Two of one flash, so a second one starts again though the first has just ended. With less motion asked for there is none. */
export const LAP_CSS = `
@keyframes lines-flash-0 { 0% { filter: invert(1); } 100% { filter: none; } }
@keyframes lines-flash-1 { 0% { filter: invert(1); } 100% { filter: none; } }
.lines-flash-0 { animation: lines-flash-0 0.18s steps(1) 1; }
.lines-flash-1 { animation: lines-flash-1 0.18s steps(1) 1; }
@media (prefers-reduced-motion: reduce) { .lines-flash-0, .lines-flash-1 { animation: none; } }
.lines-lap-flag { cursor: help; outline: none; }
.lines-lap-flag:focus-visible .lines-lap-flag-ring { stroke: var(--wx-text); }
`;

// The base's own spacing has whole steps alone, and a half step is dropped with no word, so a size between two is written out.
const NUM = { fontFamily: "var(--wx-font-num)" };
const INK = "var(--wx-text)";
const PAPER = "var(--wx-bg-2)";
/** The clock's edge, in the panel's own color, on every side of its letters. It is inverted with the panel, as all of it is. */
const EDGE = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => `${(3 * Math.cos((d * Math.PI) / 180)).toFixed(1)}px ${(3 * Math.sin((d * Math.PI) / 180)).toFixed(1)}px 0 ${PAPER}`).join(", ");
const LESS = "(prefers-reduced-motion: reduce)";
const onLess = (heard: () => void) => {
  const asked = matchMedia(LESS);
  asked.addEventListener("change", heard);
  return () => asked.removeEventListener("change", heard);
};
const lessNow = () => matchMedia(LESS).matches;

/** Runs something a few frames on. What it gives back calls it off. */
function inFrames(n: number, run: () => void): () => void {
  let left = n;
  let frame = 0;
  const wait = () => {
    left -= 1;
    if (left > 0) frame = requestAnimationFrame(wait);
    else run();
  };
  frame = requestAnimationFrame(wait);
  return () => cancelAnimationFrame(frame);
}

/** The time, redrawn twice a second from the press while a lap runs, and not at all while the page is hidden or once it does not. */
function useRedrawn(from: number | null, on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on || from === null) return;
    let next: ReturnType<typeof setTimeout> | undefined;
    const draw = () => {
      clearTimeout(next);
      if (document.hidden) return;
      const t = Date.now();
      setNow(t);
      next = setTimeout(draw, DRAWN_EVERY_MS - (Math.max(0, t - from) % DRAWN_EVERY_MS));
    };
    draw();
    document.addEventListener("visibilitychange", draw);
    return () => {
      clearTimeout(next);
      document.removeEventListener("visibilitychange", draw);
    };
  }, [from, on]);
  return now;
}

/** The flashes of every lap on this page, since it is the page a person looks at. */
let flashes: readonly number[] = [];
/** One flash for each sector that closes, or none: where nothing deploys a lap is over at once, and so many would come together. */
function useFlash(closed: number | null, wanted: boolean): string {
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    const now = Date.now();
    // One that closed as this row was drawn still shows. One from before the person came back does not.
    if (!wanted || closed === null || now - closed > DRAWN_EVERY_MS || !mayFlash(flashes, now)) return;
    flashes = [...flashes.filter((t) => now - t < 1000), now];
    setFlash((n) => n + 1);
  }, [closed, wanted]);
  return flash ? ` lines-flash-${flash % 2}` : "";
}

/** The flag, where the track's line begins, and its popup: the track's name and place, by pointer, by keyboard, or by touch. */
function Flag({ name, place, at, chequer, onShow }: { name: string; place: string; at: { x: number; y: number }; chequer: string; onShow: (on: boolean) => void }) {
  return (
    <g
      data-lap-flag=""
      className="lines-lap-flag"
      transform={`translate(${at.x} ${at.y})`}
      tabIndex={0}
      role="button"
      aria-label={`${name}, ${place}`}
      onPointerEnter={() => onShow(true)}
      onPointerLeave={() => onShow(false)}
      onFocus={() => onShow(true)}
      onBlur={() => onShow(false)}
      onClick={() => onShow(true)}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onShow(false);
      }}
    >
      {/* More to point at than is drawn, for a finger. */}
      <rect x="-9" y="-22" width="28" height="28" fill="transparent" />
      <line x1="0" y1="0" x2="0" y2="-16" stroke={INK} strokeWidth="1.5" />
      <rect x="0" y="-16" width="12" height="8" fill={`url(#${chequer})`} stroke={INK} strokeWidth="0.6" />
      <rect className="lines-lap-flag-ring" x="-4" y="-20" width="20" height="24" fill="none" stroke="transparent" strokeWidth="1.5" />
    </g>
  );
}

function Circuit({ run: { lap, turn }, now, still }: { run: Running; now: LapNow; still: boolean }) {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const [named, setNamed] = useState(false);
  const { name, place, path } = trackOf(turn);
  const line = lineOf(path);
  const names = namesOn(line, lap.sectors);
  const start = line.at(0);
  // Asked to hold still, the car waits at the last gate it crossed.
  const at = still ? now.done / lap.sectors : now.place;
  const car = line.at(Math.min(0.999, at));
  // Near the top there is no room above the flag, so the name goes below it. It is as wide as the map at most, whatever the name.
  const below = start.y < 60;
  return (
    <div data-lap-circuit={name} className="relative">
      <svg viewBox={`0 0 ${WIDE} ${HIGH}`} role="group" aria-label={`Circuit: ${name}`} className="block h-auto w-full overflow-visible">
        <defs>
          <pattern id={`${id}-dither`} width="2" height="2" patternUnits="userSpaceOnUse">
            <rect width="1" height="1" fill={INK} />
            <rect x="1" y="1" width="1" height="1" fill={INK} />
          </pattern>
          <pattern id={`${id}-chequer`} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill={PAPER} />
            <rect width="2" height="2" fill={INK} />
            <rect x="2" y="2" width="2" height="2" fill={INK} />
          </pattern>
        </defs>
        <path d={path} fill="none" stroke="var(--wx-border-2)" strokeWidth="3" strokeLinejoin="round" />
        {lap.secs.map((s, i) =>
          s.at === "waits" ? null : (
            <path
              key={i}
              data-lap-sector-line={i + 1}
              d={path}
              fill="none"
              stroke={s.at === "done" ? INK : `url(#${id}-dither)`}
              strokeWidth={s.at === "done" ? 5 : 6}
              strokeLinejoin="round"
              strokeDasharray={`0 ${((i / lap.sectors) * line.length).toFixed(1)} ${(line.length / lap.sectors).toFixed(1)} ${Math.ceil(line.length * 2)}`}
            />
          ),
        )}
        {lap.secs.map((_, i) => {
          const gate = line.at(i / lap.sectors);
          return (
            <g key={i} aria-hidden="true">
              {i > 0 ? <circle data-lap-gate={i} cx={gate.x} cy={gate.y} r="3.5" fill={PAPER} stroke={INK} strokeWidth="1.2" /> : null}
              {/* An edge of the panel's own color round the letters, so they are read where a track runs under them. */}
              <text data-lap-name={i + 1} x={names[i]!.x} y={names[i]!.y} fontSize="9" textAnchor="middle" fill="var(--wx-text-2)" stroke={PAPER} strokeWidth="3" strokeLinejoin="round" paintOrder="stroke" style={NUM}>{`S${i + 1}`}</text>
            </g>
          );
        })}
        <g data-lap-car="" data-at={at.toFixed(4)} aria-hidden="true" transform={`translate(${car.x.toFixed(1)} ${car.y.toFixed(1)})`} opacity={now.at === "stopped" ? 0.4 : 1}>
          <circle r="5.5" fill={INK} />
          <circle r="2.2" fill={PAPER} />
        </g>
        <Flag name={name} place={place} at={start} chequer={`${id}-chequer`} onShow={setNamed} />
      </svg>
      <div data-lap-clock="" aria-hidden="true" className="pointer-events-none absolute top-[6px] left-2 text-[24px] leading-none font-label" style={{ ...NUM, letterSpacing: "-0.02em", textShadow: EDGE }}>
        {tenths(now.clock)}
      </div>
      {named ? (
        <div className="pointer-events-none absolute inset-x-0 z-[2] flex" style={{ ...(below ? { top: `calc(${((start.y + 8) / HIGH) * 100}% + 8px)` } : { bottom: `calc(${((HIGH - start.y + 16) / HIGH) * 100}% + 8px)` }), justifyContent: start.x < WIDE / 3 ? "start" : start.x > (WIDE * 2) / 3 ? "end" : "center" }}>
          <span data-lap-track-name="" className="rounded-sm px-2 py-[6px] text-xs wrap-anywhere" style={{ background: INK, color: "var(--wx-bg)" }}>
            {name}, {place}
          </span>
        </div>
      ) : null}
    </div>
  );
}

const DITHER = `repeating-conic-gradient(${INK} 0 25%, transparent 0 50%) 0 0 / 2px 2px`;
function Cells({ solid, dithered }: { solid: number; dithered: number }) {
  return (
    <span data-lap-cells={`${solid} ${dithered}`} aria-hidden="true" className="grid h-[14px] gap-[2px]" style={{ gridTemplateColumns: `repeat(${CELLS}, minmax(0, 1fr))` }}>
      {Array.from({ length: CELLS }, (_, i) => (
        <span key={i} className="block border" style={{ borderColor: i < solid || i < dithered ? INK : "var(--wx-text-3)", background: i < solid ? INK : i < dithered ? DITHER : undefined }} />
      ))}
    </span>
  );
}

const PARTS: readonly [keyof ServerSplits, string][] = [["read", "Read"], ["accept", "Accept"], ["commit", "Commit"]];
/** A line for each sector: its cells while the lap goes, and what it was once it is over, with its split. None is there before it is real. */
function Board({ run: { lap }, now }: { run: Running; now: LapNow }) {
  return (
    <div data-lap-board="" className="grid gap-1 text-sm" style={NUM}>
      {lap.secs.map((s, i) => {
        const sector = (i + 1) as Sector;
        return (
          <div key={i} data-lap-sector={sector} data-lap-sector-at={s.at} className="grid items-center gap-x-2" style={{ gridTemplateColumns: "2.2em minmax(0, 1fr) 4.2em" }}>
            <span>{`S${sector}`}</span>
            {now.at === "finished" ? <span style={{ fontFamily: "var(--wx-font-ui)" }}>{stepOf(sector, lap.sectors)}</span> : <Cells {...cellsOf(lap, sector, now)} />}
            <span data-lap-split="" className="text-right">{s.at === "done" ? tenths(s.split) : s.at === "runs" ? tenths(now.running ?? 0) : s.at === "stopped" ? "STOP" : s.at === "held" ? "MERGE" : ""}</span>
            {s.at === "done" && s.parts ? (
              <span data-lap-parts="" className="col-span-2 col-start-2 text-xs text-text-2" style={{ fontFamily: "var(--wx-font-ui)" }}>
                {PARTS.map(([part, words], n) => (
                  <span key={part}>
                    {n ? " \u00b7 " : ""}
                    {words} <span style={NUM}>{tenths(s.parts![part])}</span>
                  </span>
                ))}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** A link that stands by itself, after what is said. */
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <Whole>
    <a href={href} className="underline" target="_blank" rel="noreferrer">
      {children}
    </a>
  </Whole>
);

/** What a lap says, in words. They change when the sector does, so a screen reader hears each once, and never the clock. `lead` is whose it is. */
function LapWords({ run: { lap, says }, now, lead }: { run: Running; now: LapNow; lead: ReactNode }) {
  const sec = lap.secs[now.done];
  if (sec?.at === "held")
    return (
      <>
        <Sentences lead={lead} words="Waits for your merge. Merge it on GitHub with a merge commit, not squashed, and it counts." /> {sec.url ? <Out href={sec.url}>The pull request</Out> : null}
      </>
    );
  // The first two write nothing that is not said; after them the yes is saved, so it never reads as a Convert that failed.
  // Why may begin with a rule's name, in small letters, so where it stopped is a sentence by itself.
  if (sec?.at === "stopped" && now.done < 2)
    return (
      <>
        <Sentences lead={lead} words={`Stopped in sector ${now.done + 1}.`} /> <Sentences words={sec.why} />
      </>
    );
  if (sec?.at === "stopped") return <Sentences lead={lead} words={sec.why} />;
  if (sec?.at !== "runs") return <Sentences lead={lead} words={lap.sectors === 4 ? "Live." : (says ?? "In Rules.")} />;
  const first = (
    <>
      {lead}
      {now.late ? <span aria-hidden="true">Still: </span> : null}
    </>
  );
  return (
    <>
      <Sentences lead={first} words={`${stepOf((now.done + 1) as Sector, lap.sectors)}.${now.done === 3 ? " The rule is in Rules, and Vercel is building it. You can keep working." : ""}`} /> {sec.url ? <Out href={sec.url}>The commit</Out> : null}
    </>
  );
}

/**
 * One press of Convert, from the press to live, then one line. `next` is what can be done once it is live. `named` says whose it is,
 * where no row of its own does. `arrives` is true once, when the lap goes from the draft to the rule's own row: then it comes into view.
 */
export function ConvertLap({ run, next, named = false, arrives }: { run: Running; next: string | null; named?: boolean; arrives: () => boolean }) {
  const still = useSyncExternalStore(onLess, lessNow);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const going = run.lap.secs.some((s) => s.at === "runs");
  const now = lapNow(run.lap, drawnAt(run.lap, useRedrawn(run.lap.from, going)), run.pace);
  const flash = useFlash(run.closed, !still && run.lap.sectors === 4);
  const saved = now.done >= 3 || run.lap.secs[2]?.at === "stopped";
  // Drawn as it was pressed, and not on a page come back to, which is left where it was.
  const begun = useRef(going);
  const asked = useRef(arrives);
  useEffect(() => {
    asked.current = arrives;
  }, [arrives]);
  // A few frames on, since Rules first goes back to where it was scrolled.
  useEffect(
    () =>
      inFrames(4, () => {
        const here = saved && asked.current();
        if (here) words.current?.focus({ preventScroll: true });
        if (here || (!saved && begun.current)) reveal(root.current);
      }),
    [saved],
  );
  const over = now.at === "finished";
  return (
    <div ref={root} data-convert-lap={run.id} data-lap-at={now.at} className={`grid gap-[10px] rounded-sm border border-border-2 bg-bg-2 p-3${flash} ${over ? "max-w-[46rem]" : "max-w-[24rem]"}`}>
      {over ? null : <Circuit run={run} now={now} still={still} />}
      {over ? null : <Board run={run} now={now} />}
      <p ref={words} role="status" tabIndex={-1} data-lap-words="" className="m-0 text-sm wrap-anywhere">
        <LapWords run={run} now={now} lead={named ? <span className="font-label">{run.id}: </span> : null} />
        {over ? (
          <>
            {" "}
            <Whole>
              <button type="button" data-lap-fold="" aria-expanded={open} title="Each sector's time" className="wx-btn inline p-0 underline" onClick={() => setOpen(!open)}>
                Lap <span style={NUM}>{lapTime(now.total)}</span>.
              </button>
            </Whole>
            {next && run.lap.sectors === 4 ? (
              <>
                {" "}
                <Sentences words={next} />
              </>
            ) : null}
          </>
        ) : null}
      </p>
      {over && open ? <Board run={run} now={now} /> : null}
    </div>
  );
}
