// Applications, Phase J, by Nate's order of Dec 19, items 7 to 9: one list of what may ask this Lines' signed rules, and one button,
// Connect an application, which opens its steps in place: what it is, its name where it gets a key, and the one block to copy, with this
// Lines' own address and the key already in it. Then the page waits, and says Connected when the application first asks: the only proof.
// Its look is .lines/review/applications, the orchestrator's yes of Dec 19. The server decides all of it: server/agent-routes.ts.
//
// The key is in this component's own state while its step is open, and in nothing else: no storage, no address, no log. It goes when the
// step does, and when the application has asked.
import { Button, Notice, Tag } from "@wxbase/ui";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";

import type { Application } from "../../server/agent-routes.ts";
import { askedElsewhere } from "../ruleset/elsewhere.ts";
import { askBeforeLeaving } from "../ruleset/leave.ts";
import { Sentences } from "../ruleset/sentences.tsx";
import { ABOUT, type App, APPS, calledFor, connected, endsWith, factsOf, LEAVING, leftWith, NONE, NOT_COPIED, nothingOn, OTHER, sayThis, STILL, WAITS, type Way } from "./application-words.ts";
import type { ApplicationsDoor, FirstAsk, Listing, Made, Waits } from "./applications-door.ts";

type Step = { at: "pick" } | { at: "name"; app: App } | { at: "block"; app: App; way: Way; made: Made | null; waits: Waits };

const MOTION = `
@keyframes lines-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes lines-pulse { 50% { opacity: .25; transform: scale(.8); } }
@keyframes lines-draw { from { stroke-dashoffset: 54; } to { stroke-dashoffset: 0; } }
.lines-rise { animation: lines-rise var(--wx-open) var(--wx-ease-out); }
.lines-pulse { animation: lines-pulse 2.4s ease-in-out infinite; }
.lines-draw { stroke-dasharray: 54; animation: lines-draw 500ms ease-out; }
.lines-draw-late { stroke-dasharray: 54; animation: lines-draw 400ms 300ms ease-out backwards; }
@media (prefers-reduced-motion: reduce) { .lines-rise, .lines-pulse, .lines-draw, .lines-draw-late { animation: none; } }
`;
/** How often the page looks for the first ask: often for two minutes, then five times as slow, and at once when it is looked at again. */
const EVERY = 3_000;
const SOON = 2 * 60_000;

/** The browser's own clipboard. */
const clipboard = (text: string): Promise<void> => navigator.clipboard.writeText(text);
const CODE = "font-num text-xs wrap-anywhere";
const FIELD = "w-full max-w-[26rem] rounded-sm border border-border-2 bg-bg px-2 py-[6px] text-md text-text";
const LINK = "wx-opens cursor-pointer justify-self-start border-0 bg-transparent p-0 text-sm text-text-2 max-desk:min-h-[var(--wx-press-area)]";

/** The name of a key that was on the page when the page was left some way this panel could not ask about first. Never the key. */
let left: string | null = null;

/** A step's own heading, which takes the focus as the step comes in, so the keyboard and a screen reader go with it. */
function Heading({ children, side }: { children: ReactNode; side: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="flex min-h-[32px] items-center justify-between gap-2">
      <h4 ref={ref} tabIndex={-1} className="m-0 min-w-0 text-md font-normal wrap-anywhere outline-none">
        {children}
      </h4>
      {side}
    </div>
  );
}

function Row({ a, began, busy, sure, kept, onAsk, onKeep, onEnd }: { a: Application; began: string | null; busy: boolean; sure: boolean; kept: boolean; onAsk: () => void; onKeep: () => void; onEnd: () => void }) {
  const words = sure ? [endsWith(a)] : factsOf(a, began);
  return (
    <li data-application={a.id} data-way={a.way} data-ended={a.ended ? "" : undefined} className="grid gap-1 border-0 border-t border-solid border-border py-3 last:border-b">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <span className="flex min-h-[28px] min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-md">
          <span className="font-label wrap-anywhere">{a.name}</span>
          <Tag>{a.way === "key" ? `${a.first ?? ""}…` : a.reads ? "only reads" : "signed in"}</Tag>
        </span>
        {a.ended ? null : sure ? (
          <span className="flex gap-1">
            <Button disabled={busy} aria-label={`Disconnect it: ${a.name}`} onClick={onEnd}>
              Disconnect it
            </Button>
            <Button tone="quiet" autoFocus onClick={onKeep}>
              Keep it
            </Button>
          </span>
        ) : (
          <Button tone="quiet" disabled={busy} autoFocus={kept} aria-label={`Disconnect ${a.name}`} onClick={onAsk}>
            Disconnect
          </Button>
        )}
      </div>
      {words.map((w) => (
        <p key={w} className={`m-0 text-sm wrap-anywhere ${sure ? "" : "text-text-2"}`}>
          {w}
        </p>
      ))}
    </li>
  );
}

function Pick({ apps, keys, onPick, onClose }: { apps: readonly App[]; keys: boolean; onPick: (app: App) => void; onClose: () => void }) {
  return (
    <>
      <Heading
        side={
          <Button tone="quiet" onClick={onClose}>
            Close
          </Button>
        }
      >
        <span className="font-label">What are you connecting?</span>
      </Heading>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-2">
        {apps.map((app) => (
          <button key={app.id} type="button" data-pick={app.id} onClick={() => onPick(app)} className="wx-btn grid cursor-pointer gap-1 rounded-lg border border-solid border-border-2 bg-surface px-4 py-3 text-left text-text hover:border-text">
            <span className="text-md font-label">{app.name}</span>
            <span className="text-sm text-text-2">{keys ? app.under : "signs in"}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function Name({ app, taken, door, onBack, onMade, onSignIn }: { app: App; taken: readonly string[]; door: ApplicationsDoor; onBack: () => void; onMade: (made: Made) => void; /** Left out where it has no other way. Here too, so no one makes a key they do not want to reach it. */ onSignIn?: (() => void) | undefined }) {
  const id = useId();
  const [name, setName] = useState(() => calledFor(app, taken));
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const make = async () => {
    setBusy(true);
    setWhy(null);
    const got = await door.makeKey(name);
    if (typeof got !== "string") return onMade(got);
    setBusy(false);
    setWhy(got);
  };
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        void make();
      }}
    >
      <Heading
        side={
          <Button tone="quiet" onClick={onBack}>
            Back
          </Button>
        }
      >
        <span className="font-label">{app.name}</span> <span className="text-text-2">a key</span>
      </Heading>
      <label htmlFor={id} className="text-md font-label">
        Name it, so you know it later.
      </label>
      <input id={id} data-key-name="" className={FIELD} value={name} maxLength={64} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      {name.trim() ? null : <p className="m-0 text-sm text-text-2">It needs a name, up to 64 characters.</p>}
      {why ? (
        <Notice kind="warning">
          <Sentences words={why} />
        </Notice>
      ) : null}
      <div>
        <Button type="submit" tone="primary" disabled={busy || !name.trim()}>
          {busy ? "Creating its key…" : "Create its key"}
        </Button>
      </div>
      {onSignIn ? (
        <button type="button" className={LINK} disabled={busy} onClick={onSignIn}>
          Sign in instead
        </button>
      ) : null}
    </form>
  );
}

/** The wait, and its end. One line a screen reader hears change: it is there before the words in it do. */
function Wait({ door, waits, app, say, every, asked, onAsked, onDone }: { door: ApplicationsDoor; waits: Waits; app: App; say: string | null; every: number; asked: FirstAsk | null; onAsked: (a: FirstAsk) => void; onDone: () => void }) {
  const [long, setLong] = useState(false);
  const done = useRef<HTMLButtonElement>(null);
  const here = useRef<HTMLDivElement>(null);
  // Whether the focus was in this step as it connected, asked before the block goes and takes it along.
  const mine = useRef(false);
  const heard = useRef(onAsked);
  useEffect(() => {
    heard.current = onAsked;
  }, [onAsked]);
  const { key, since } = waits;
  const over = asked !== null;
  useEffect(() => {
    if (over) return;
    const at = { live: true, busy: false, from: Date.now(), since, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    const look = async () => {
      clearTimeout(at.timer);
      if (!at.live || at.busy) return;
      if (!document.hidden) {
        at.busy = true;
        const got = await door.first({ ...(key ? { key } : {}), ...(at.since ? { since: at.since } : {}) });
        at.busy = false;
        if (!at.live) return;
        // Another application this person signed in, asking while this one is connected, is not this one.
        const another = got && got.id !== key && got.name && !app.known?.test(got.name) && APPS.some((a) => a.known?.test(got.name ?? ""));
        if (got && !another) {
          // Rules is drawn in a shadow root, where the document knows only the root's host, so the root is asked.
          const root = here.current?.getRootNode() as Document | ShadowRoot | undefined;
          mine.current = here.current?.closest("[data-step]")?.contains(root?.activeElement ?? null) === true;
          return heard.current(got);
        }
        if (got && another) at.since = new Date(new Date(got.at).getTime() + 1).toISOString();
        if (Date.now() - at.from > SOON) setLong(true);
      }
      at.timer = setTimeout(() => void look(), Date.now() - at.from > SOON ? every * 5 : every);
    };
    const seen = () => void look();
    document.addEventListener("visibilitychange", seen);
    void look();
    return () => {
      at.live = false;
      clearTimeout(at.timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [door, key, since, over, every, app]);
  // The block goes as it connects, so the focus goes on to Done.
  useEffect(() => {
    if (over && mine.current) done.current?.focus();
  }, [over]);
  return (
    <div ref={here} data-waits={over ? "connected" : long ? "long" : "waits"} className="flex items-start gap-3 rounded-lg border border-solid border-border bg-surface px-4 py-3">
      {over ? (
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-[24px] flex-none fill-none stroke-good stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]">
          <circle cx="10" cy="10" r="8.5" className="lines-draw" />
          <path d="M6 10.4l2.8 2.8L14.2 7.4" className="lines-draw-late" />
        </svg>
      ) : (
        <span aria-hidden="true" className="lines-pulse m-[6px] size-[10px] flex-none rounded-full bg-text" />
      )}
      <div className="grid min-w-0 flex-1 gap-1">
        <p role="status" className="m-0 text-md wrap-anywhere">
          {over ? (
            <>
              <span className="font-label">Connected.</span> {connected(asked.rule)}
            </>
          ) : (
            WAITS
          )}
        </p>
        {!over && (long || say) ? <p className="m-0 text-sm text-text-2 wrap-anywhere">{long ? (app.still ?? STILL) : say}</p> : null}
      </div>
      {over ? (
        <DoneButton at={done} onDone={onDone} />
      ) : null}
    </div>
  );
}
function DoneButton({ at, onDone }: { at: RefObject<HTMLButtonElement | null>; onDone: () => void }) {
  return (
    <button ref={at} type="button" onClick={onDone} className="wx-btn inline-flex cursor-pointer items-center rounded-sm border border-solid border-accent bg-accent px-3 py-1 text-sm font-label text-on-accent">
      Done
    </button>
  );
}

function BlockHere({ step, origin, copy }: { step: Extract<Step, { at: "block" }>; origin: string; copy: (text: string) => Promise<void> }) {
  const [copied, setCopied] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const { app, way, made } = step;
  const block = way === "key" ? app.key(origin, made?.key ?? "") : app.signIn?.(origin);
  if (!block) return null;
  return (
    <>
      <p className="m-0 text-sm font-label wrap-anywhere">{way === "key" ? `${made?.name ?? app.name}: its key is in this. It is shown this once.` : `${app.name} signs in. There is no secret to keep.`}</p>
      <div className="flex flex-wrap items-start gap-2">
        <code data-block="" className={`${CODE} min-w-0 flex-[999_1_20rem] rounded-sm border border-solid border-border-2 bg-surface p-2 whitespace-pre-wrap select-all`}>
          {block.text}
        </code>
        <Button
          tone="primary"
          className="flex-[1_0_auto]"
          onClick={() =>
            void copy(block.text).then(
              () => setCopied(true),
              () => setWhy(NOT_COPIED),
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {why ? <Notice kind="warning">{why}</Notice> : null}
      {block.paste.map((line, i) => (
        <p key={i} className="m-0 text-sm text-text-2 wrap-anywhere">
          {line.map((part) => (typeof part === "string" ? part : <code key={part.code} className={`${CODE} select-all`}>{part.code}</code>))}
        </p>
      ))}
    </>
  );
}

export function ApplicationsPanel({ door, origin, owner, copy = clipboard, every = EVERY }: { door: ApplicationsDoor; origin: string; /** Whether the one looking is this Lines' owner, for the words alone. */ owner: boolean; copy?: (text: string) => Promise<void>; every?: number }) {
  const [list, setList] = useState<Listing | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [asked, setAsked] = useState<FirstAsk | null>(null);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [kept, setKept] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lost] = useState(() => left);
  const openAt = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLHeadingElement>(null);

  const look = async (): Promise<Listing | null> => {
    const got = await door.list();
    if (typeof got === "string") {
      setWhy(got);
      return null;
    }
    setList(got);
    return got;
  };
  useEffect(() => {
    left = null;
    void look();
  }, []);

  // A key that is on the page, and has not been used yet: nothing takes the person away from it without a word.
  const holding = step?.at === "block" && step.way === "key" && step.made !== null && asked === null ? step.made.name : null;
  const held = useRef<string | null>(null);
  useEffect(() => {
    held.current = holding;
    if (holding === null) return;
    const free = askBeforeLeaving((go) => setLeaving({ go }));
    const unload = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", unload);
    return () => {
      free();
      removeEventListener("beforeunload", unload);
    };
  }, [holding]);
  useEffect(
    () => () => {
      left = held.current;
    },
    [],
  );
  /** Goes, or asks first while a key would be lost. */
  const leaveFor = (go: () => void) => (holding === null ? go() : setLeaving({ go }));

  const close = () => {
    setStep(null);
    setAsked(null);
    void look();
    // The button is back once the step has gone.
    setTimeout(() => openAt.current?.querySelector("button")?.focus(), 0);
  };
  const signIn = async (app: App) => {
    // From the server's own time, so an ask from before is not taken for the first.
    const got = await look();
    if (got) setStep({ at: "block", app, way: "signed-in", made: null, waits: { since: got.now } });
  };
  const pick = (app: App) => (app.first === "key" && list?.keys ? setStep({ at: "name", app }) : void signIn(app));
  const end = async (a: Application) => {
    setBusy(true);
    setWhy(null);
    const no = await door.end(a);
    setBusy(false);
    setSure(null);
    setKept(null);
    await look();
    if (no) setWhy(no);
    top.current?.focus();
  };

  const keys = list?.keys === true;
  const apps = [...APPS, OTHER].filter((a) => keys || a.signIn);
  const rows = list?.applications ?? [];
  const other = step?.at === "block" ? (step.way === "key" ? (step.app.signIn ? "signed-in" : null) : keys ? "key" : null) : null;
  const idOf = (a: Application) => `${a.way} ${a.id} ${a.person ?? ""}`;

  return (
    <section data-applications="" aria-label="Applications" className="grid max-w-[40rem] grid-cols-[minmax(0,1fr)] gap-3">
      <style>{MOTION}</style>
      <h3 ref={top} tabIndex={-1} className="m-0 text-sm font-label outline-none">
        Applications
      </h3>
      <p className="m-0 text-sm text-text-2">{ABOUT}</p>
      {list?.missing ? <Notice kind="warning">{list.missing}</Notice> : null}
      {step === null ? (
        <>
          {lost ? <Notice kind="warning">{leftWith(lost)}</Notice> : null}
          {list === null ? null : rows.length ? (
            <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] p-0">
              {rows.map((a) => (
                <Row
                  key={idOf(a)}
                  a={a}
                  began={list.began}
                  busy={busy}
                  sure={sure === idOf(a)}
                  kept={kept === idOf(a)}
                  onAsk={() => setSure(idOf(a))}
                  onKeep={() => {
                    setSure(null);
                    setKept(idOf(a));
                  }}
                  onEnd={() => void end(a)}
                />
              ))}
            </ul>
          ) : (
            <p className="m-0 text-sm text-text-2">{NONE}</p>
          )}
          {list?.elsewhere ? <Notice kind="warning">{askedElsewhere(list.rule === null)}</Notice> : null}
          {list === null ? null : list.rule === null ? (
            list.elsewhere ? null : <Notice kind="warning">{nothingOn(owner)}</Notice>
          ) : (
            <div ref={openAt}>
              <Button
                tone="primary"
                onClick={() => {
                  setWhy(null);
                  setStep({ at: "pick" });
                }}
              >
                Connect an application
              </Button>
            </div>
          )}
        </>
      ) : (
        <div key={step.at === "block" ? `block ${step.way}` : step.at} data-step={step.at} className="lines-rise grid grid-cols-[minmax(0,1fr)] gap-3">
          {step.at === "pick" ? <Pick apps={apps} keys={keys} onPick={pick} onClose={close} /> : null}
          {step.at === "name" ? (
            <Name
              app={step.app}
              taken={rows.filter((a) => !a.by && !a.ended).map((a) => a.name)}
              door={door}
              onBack={() => setStep({ at: "pick" })}
              onSignIn={step.app.signIn ? () => void signIn(step.app) : undefined}
              onMade={(made) => {
                // Something else may be able only to sign in, so its first ask may come either way.
                setStep({ at: "block", app: step.app, way: "key", made, waits: { key: made.id, ...(step.app.id === OTHER.id && made.at ? { since: made.at } : {}) } });
              }}
            />
          ) : null}
          {step.at === "block" ? (
            <>
              <Heading
                side={
                  asked ? null : (
                    <Button tone="quiet" onClick={() => leaveFor(() => setStep({ at: "pick" }))}>
                      Back
                    </Button>
                  )
                }
              >
                <span className="font-label">{asked ? (step.made?.name ?? asked.name ?? step.app.name) : step.app.name}</span>{" "}
                <span className="text-text-2">{step.app.id === OTHER.id && !asked ? step.app.under : step.way === "key" ? "a key" : "signs in"}</span>
              </Heading>
              {leaving && !asked ? (
                <div data-leaving="" className="grid gap-3">
                  <Notice kind="warning">{LEAVING}</Notice>
                  <div className="flex flex-wrap gap-2">
                    <Button tone="primary" autoFocus onClick={() => setLeaving(null)}>
                      Stay here
                    </Button>
                    <Button
                      onClick={() => {
                        held.current = null;
                        setLeaving(null);
                        leaving.go();
                      }}
                    >
                      Leave
                    </Button>
                  </div>
                </div>
              ) : null}
              {/* Kept while it asks, so Stay here brings the very same key back. */}
                <div className={leaving && !asked ? "hidden" : "grid grid-cols-[minmax(0,1fr)] gap-3"}>
                  {asked ? null : <BlockHere step={step} origin={origin} copy={copy} />}
                  <Wait
                    door={door}
                    waits={step.waits}
                    app={step.app}
                    say={sayThis(step.app, step.way, list?.rule)}
                    every={every}
                    asked={asked}
                    onAsked={(a) => {
                      setAsked(a);
                      setLeaving(null);
                      // It is in use, so the page has no more use for the key itself.
                      setStep({ ...step, made: step.made ? { ...step.made, key: "" } : null });
                    }}
                    onDone={close}
                  />
                  {other && !asked ? (
                    <button type="button" className={LINK} onClick={() => (other === "key" ? setStep({ at: "name", app: step.app }) : leaveFor(() => void signIn(step.app)))}>
                      {other === "key" ? "Use a key instead" : "Sign in instead"}
                    </button>
                  ) : null}
                </div>
            </>
          ) : null}
        </div>
      )}
      {why ? <Notice kind="warning">{why}</Notice> : null}
    </section>
  );
}
