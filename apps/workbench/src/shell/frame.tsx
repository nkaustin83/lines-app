// The shell, as the base built it, with Lines' foot under the rail and Settings' own pages on the stage: the base's bench.frame, which is
// handed every region. Nothing in the base is changed. Each region is the base's, but for the rail, which has the foot added, and, while a
// page is open, the stage, the top bar's words and Back.
import { FindButton, type ModeSetting, type MountParts, railView, Shell, showSettings, Stopped, TopBar, usePhone, useRailView } from "@wxbase/shell";
import { Button, Tag } from "@wxbase/ui";
import { SettingsGroup } from "@wxbase/shell";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { askedName, ofRules } from "../rules/rule-views.ts";
import { READ_AGAIN, READING_RULES, type Ruleset, type RulesetDoor } from "../ruleset/ruleset-view.tsx";
import { Sentences } from "../ruleset/sentences.tsx";
import { READING_RUNS, type RunBook } from "../seam/runs.ts";
import { type Here, RailFoot } from "./rail-foot.tsx";
import { recordHere } from "./record-here.ts";
import { PAGE, type SettingsPage, type SettingsPages, WHERE } from "./settings-pages.ts";

export type Bodies = Readonly<Partial<Record<SettingsPage, ReactNode>>>;
const noPages = () => () => {};
const noPage = () => null;

/** The place under an open page, by its name, for the way back to it. */
const UNDER: Record<string, string> = { brief: "Needs you", canvas: "Rules", run: "Runs", record: "the record", collection: "the list" };

/** No ring: the base's own is two-tone, an outline and a shadow, and it sits outside any layer, so only the element's own style is over it. */
const NO_RING = { outline: "none", boxShadow: "none" } as const;

function Page({ at, back, body, close, byAddress }: { at: SettingsPage; back: string; body: ReactNode; close: () => void; byAddress: boolean }) {
  const page = useRef<HTMLDivElement>(null);
  // A page that opens has the focus, so a person at the keyboard, or hearing the page, is where it begins.
  useEffect(() => page.current?.focus({ preventScroll: true }), [at]);
  return (
    <div ref={page} tabIndex={-1} role="region" aria-label={WHERE[at]} data-settings-page={at} style={byAddress ? NO_RING : undefined} className="h-full min-h-0 overflow-y-auto rounded-lg border border-border bg-surface outline-none">
      <div className="mx-auto grid w-full max-w-[60rem] grid-cols-[minmax(0,1fr)] content-start gap-4 p-4">
        <div className="flex">
          <Button onClick={close}>{back}</Button>
        </div>
        {body}
      </div>
    </div>
  );
}

/** Settings' two rows, under the person's own picks. */
export function SettingsRows({ pages, waiting }: { pages: SettingsPages; waiting?: Here["waiting"] }) {
  const at = useSyncExternalStore(pages.listen, pages.now);
  const n = useSyncExternalStore(waiting?.listen ?? noPages, waiting?.now ?? (() => 0));
  return (
    <SettingsGroup title="This Lines">
      <div className="grid gap-px">
        {pages.offered.map((p) => (
          <button
            key={p}
            type="button"
            data-rail-go=""
            data-settings-row={p}
            aria-current={at === p ? "page" : undefined}
            // On its way down, in the same breath as the shell hears it. On a phone the shell shuts its rail at a press on such a row,
            // Settings folds away with the rail, and a press heard on its way up would find this row gone.
            onClickCapture={() => pages.open(p)}
            className={`wx-btn flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-sm text-rail-text hover:bg-rail-border ${at === p ? "bg-rail-border" : ""}`}
          >
            <span className="min-w-0 flex-1 truncate">{PAGE[p]}</span>
            {p === "people" && n ? <Tag tone="caution">{`${n} waiting`}</Tag> : null}
            <span aria-hidden="true" className="text-rail-text-2">
              ›
            </span>
          </button>
        ))}
      </div>
    </SettingsGroup>
  );
}

/** Needs you, for a visitor, who has no yes to give: what would be here, and the way in. The base's own words stay as they are, under it. */
function VisitorNeeds({ signIn, stage }: { signIn: () => void; stage: ReactNode }) {
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
      <div data-visitor-needs="" className="flex flex-wrap items-center gap-3 rounded-sm border border-border-2 px-3 py-2">
        <p className="m-0 min-w-0 flex-[1_1_auto] text-sm text-text-2">What waits for you shows here once you sign in.</p>
        <Button onClick={signIn}>Sign in</Button>
      </div>
      <div className="min-h-0">{stage}</div>
    </div>
  );
}

/**
 * A page before what it shows has been read: that Lines reads it, or why it could not and the way to try again. It says nothing of what is
 * not read. The base's own stage stays under it, unseen, since a phone's strip keeps its room by it.
 */
function Waits({ of, waits, says, press, under }: { of: "rules" | "runs"; waits: "reading" | "unread"; says: string; press: { label: string; go: () => unknown }; under: ReactNode }) {
  return (
    <>
      <div {...{ [`data-${of}-wait`]: waits }} className="flex max-w-[46rem] flex-wrap items-center gap-3 self-start">
        <p role="status" className="m-0 min-w-0 flex-[1_1_auto] text-text-2">
          <Sentences words={says} />
        </p>
        {waits === "unread" ? <Button onClick={() => void press.go()}>{press.label}</Button> : null}
      </div>
      <div hidden>{under}</div>
    </>
  );
}
/** A rule's own page before the rules have been read. */
function RulesWait({ now, waits, door, under }: { now: Ruleset; waits: "reading" | "unread"; door: Pick<RulesetDoor, "openFolder" | "refresh">; under: ReactNode }) {
  const { folder } = now;
  return <Waits of="rules" waits={waits} says={waits === "unread" ? (folder?.says ?? "Your rules could not be read.") : READING_RULES} press={{ label: folder?.press ?? READ_AGAIN, go: () => (folder?.press ? door.openFolder() : door.refresh?.()) }} under={under} />;
}

/**
 * The dock, with room for what the page is about while a rule's own page waits. The base names that in a line of its own over the ask box, once
 * it is known. The same line, unseen, keeps its room until then, so the box does not move. A phone has no such line, and one that is there
 * already is enough. The dock stands in one place here, waiting or not, so a person who types in it keeps the cursor.
 */
function DockRoom({ page, waits, children }: { /** The page's address. */ page: string; waits: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [kept, keep] = useState<string | null>(null);
  if (waits && kept !== page) keep(page);
  if (!waits && kept !== null && kept !== page) keep(null);
  // The rules are read a moment before the base has drawn its line, so the room goes when the line has come, and for good.
  useLayoutEffect(() => {
    const el = box.current;
    if (waits || kept === null || !el) return undefined;
    const look = () => void (el.querySelector("[data-chip]") && keep(null));
    look();
    const seen = new MutationObserver(look);
    seen.observe(el, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, [waits, kept]);
  return (
    <div ref={box} className="group/dock contents">
      {kept === null ? null : (
        <div aria-hidden="true" data-dock-room="" className="invisible flex max-desk:hidden group-has-[[data-chip]]/dock:hidden">
          <span className="flex items-center rounded-full border py-px pr-1 pl-3 text-sm">
            <span>&nbsp;</span>
            <span className="size-5" />
          </span>
        </div>
      )}
      {children}
    </div>
  );
}

export function LinesFrame({ parts, rules, runs, here, pages, bodies, asksToJoin, mode, onMode }: { parts: MountParts; rules: Pick<RulesetDoor, "now" | "listen" | "openFolder" | "refresh">; runs?: Pick<RunBook, "waits" | "why" | "watch" | "refresh"> | undefined; /** Whether a card is for someone who asks to join, by its id: mount.tsx. */ asksToJoin?: ((card: string) => boolean) | undefined; here: Here; pages: SettingsPages | null; bodies: Bodies; mode: ModeSetting; onMode: (mode: ModeSetting) => void }) {
  const { regions } = parts;
  const at = useSyncExternalStore(pages?.listen ?? noPages, pages?.now ?? noPage);
  const phone = usePhone();
  const ruleset = useSyncExternalStore(rules.listen, rules.now);
  const record = regions.layout === "record" ? recordHere(location) : null;
  const waiting = ruleset.waits && record && ofRules(record) ? record : null;
  // Runs, before the server has said them: the base would say that there are none.
  const runsWait = useSyncExternalStore(runs?.watch ?? noPages, runs?.waits ?? noPage);
  const view = useRailView();
  // A place that was gone to, from the rail, Find, a tab or a link, closes the page. Before the paint, so the page never covers it.
  useLayoutEffect(() => pages?.moved());
  useEffect(() => {
    if (!pages) return undefined;
    addEventListener("popstate", pages.read);
    return () => removeEventListener("popstate", pages.read);
  }, [pages]);
  // On a wide screen the rail shows Settings beside its page, as a list beside what it opens, and leaving either leaves both. A phone's
  // rail goes as the page comes, and starts on its list each time, as the base has it.
  const was = useRef({ at: null as SettingsPage | null, view });
  useEffect(() => {
    const before = was.current;
    was.current = { at, view };
    if (phone) return;
    if (at && !before.at) showSettings();
    else if (!at && before.at) railView.set("rail");
    else if (at && before.view === "settings" && view === "rail") pages?.close();
  }, [at, view, phone, pages]);
  const shown = at && bodies[at] ? at : null;
  // The page this Lines was opened at, by its address or a reload. It takes the focus as any page does, but a browser then draws the
  // keyboard's ring around the whole of it, with no key pressed. Once a person has gone anywhere else, every page is as it was.
  const [first, setFirst] = useState(at);
  useEffect(() => {
    if (at !== first) setFirst(null);
  }, [at, first]);
  const close = () => pages?.close();
  // The place under the page is still the base's, so going to that very place, by its row, its tab or Find, is no move to the base. Here
  // it is: the page closes. A press that did move has closed it already, by moved().
  const goesNowhere = (el: Element | null) => {
    if (!shown || !el) return;
    if (el.closest('[data-tab][aria-current="page"], [data-rail-go][aria-current="page"]:not([data-settings-row])')) return close();
    const found = el.closest('[data-find-row="go"]');
    if (found && !found.id.endsWith("place:settings")) setTimeout(() => pages?.now() === shown && close());
  };
  // Each card of what waits names where the yes is given, and the base's Open it goes there. For someone who asks to join that is People, a
  // page over the place, so its press is taken here: it opens over Needs you, and one Back is Needs you again. The base would go to Rules first.
  const pressed = (e: React.MouseEvent) => {
    const el = e.target instanceof Element ? e.target : null;
    const card = el?.closest("[data-open-it]")?.closest<HTMLElement>("[data-card]")?.dataset["card"];
    if (!pages || card === undefined || !asksToJoin?.(card)) return goesNowhere(el);
    e.stopPropagation();
    pages.open("people");
  };
  // In Find the box keeps the focus, and Enter takes the row that is lit.
  const keyed = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && e.target instanceof Element && e.target.closest("[data-find-box]")) goesNowhere(document.querySelector('[data-find-row][aria-selected="true"]'));
  };
  const back = `Back to ${UNDER[regions.layout] ?? "Lines"}`;
  return (
    <div data-lines-frame="" onClickCapture={pressed} onKeyDownCapture={keyed} className="contents">
      <Shell
        {...regions}
        {...(here.signIn && regions.layout === "brief" ? { stage: <VisitorNeeds signIn={here.signIn} stage={regions.stage} /> } : {})}
        {...(runs && runsWait && regions.layout === "run" ? { stage: <Waits of="runs" waits={runsWait} says={runsWait === "unread" ? runs.why() : READING_RUNS} press={{ label: READ_AGAIN, go: runs.refresh }} under={regions.stage} /> } : {})}
        {...(waiting && ruleset.waits ? { stage: <RulesWait now={ruleset} waits={ruleset.waits} door={rules} under={regions.stage} />, heading: askedName(waiting), headed: false } : {})}
        dock={
          <DockRoom page={location.search} waits={waiting !== null}>
            {regions.dock}
          </DockRoom>
        }
        rail={
          <>
            {regions.rail}
            <RailFoot here={here} pages={pages} mode={mode} onMode={onMode} />
          </>
        }
        {...(shown
          ? {
              top: (
                <TopBar crumb={["Lines", "Settings", PAGE[shown]]}>
                  <FindButton />
                </TopBar>
              ),
              stage: (
                <Stopped key={`settings-${shown}`} region="stage" back={{ label: back, go: close }}>
                  <Page at={shown} back={back} body={bodies[shown]} close={close} byAddress={first === shown} />
                </Stopped>
              ),
              // The page's one top heading, which the base draws for a screen reader since 0.6.11, is the page's own name, not the place's
              // under it. A record under it would have the base draw none, since a record's title is its page's heading.
              heading: PAGE[shown],
              headed: false,
              // The page draws its own name. On a phone the base would draw it a second time over a place no tab names, as a rule's own page.
              titled: false,
              chatAt: null,
              filter: null,
              steps: { canBack: true, canForward: false, onBack: close, onForward: () => {} },
              ...(regions.trade ? { trade: { ...regions.trade, traded: false } } : {}),
            }
          : {})}
      />
    </div>
  );
}
