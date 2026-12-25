// Rules, as one place: every rule in sections, with its state, a button for a new rule, and the form a rule is written in.
// Lines' own part, by Nate's words, Dec 9: "IT IS OKAY FOR LINES TO HAVE LINES SPECIFIC COMPONENTS THAT ARE NOT IN WX BASE."
// Why it is Lines' own: the base's Collection draws one flat list of a label and a value, with no sections, no filter, no
// marks, and no button, and its draft frame covered every other place until 0.7.5, door 15. It uses the base's parts where there is one:
// Button, Tag, Notice, and Mention, which opens a rule's own float. The form is inside Rules, so it covers nothing else.
//
// It knows nothing of where rules are kept. A door is given to it: the workbench's, rules-door.ts, or the lab's, which
// pretends.
import type { Rule } from "@eve-lines/shapes";
import { keepClear, Mention, type MountSurface, opensRef } from "@wxbase/shell";
import { Button, cx, Notice, Tag } from "@wxbase/ui";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";

import { RULE_SURFACE_CSS } from "../drafts/rule-surface-css.ts";
import { RuleFields } from "../drafts/rule-surface.tsx";
import { aboutLines } from "./about-lines.ts";
import { stays } from "./change.ts";
import { type Converted, pickOf } from "./convert.ts";
import { Does } from "./does.tsx";
import { insightsOf } from "./insight.ts";
import { Sentences } from "./sentences.tsx";
import { type LapKeeper, lapKeeper, type LapListener, rowOf, type Running } from "./convert-lap.ts";
import { type Elsewhere, keptElsewhere } from "./elsewhere.ts";
import { liveNext, liveWords, type Updating } from "./live.ts";
import { NewRule } from "./new-rule.tsx";
import type { LeftAt } from "./left.ts";
import type { May } from "./may.ts";
import { Pick, PickOrAdd } from "./pick.tsx";
import { NO_SUCH, ONLY_OWNER, STILL_DRAFT } from "./sign-at.ts";
import { type Ask, type Asks, askStore, NOT_THERE, opensIn } from "./asks.ts";
import type { TakenIn } from "./take-in.ts";
import type { SettingsPages } from "../shell/settings-pages.ts";
import type { OpenPull, Where as Folder } from "./place.ts";
import { asType, type Form, oneSided, TYPE_WORDS, typeOf, TYPES } from "./types.ts";
import { LabelPanel } from "./label-panel.tsx";
import type { LabelDoor, RaceDoor } from "./race.ts";
import { RacePanel } from "./race-panel.tsx";
import { reveal } from "./reveal.ts";
import { ConvertLap, LAP_CSS } from "./convert-lap-view.tsx";
import { RACE_CSS } from "./race-track.tsx";
import {
  type BriefAt,
  BY_WORDS,
  type Change,
  changesOf,
  copyToProject,
  defaultView,
  isBlank,
  isDefault,
  type Labels,
  type ListName,
  type Lists,
  type Narrow,
  NARROW_WORDS,
  narrowChoices,
  parseView,
  type RulesetItem,
  SECTION_WORDS,
  type SectionBy,
  sectionsOf,
  sectionWords,
  runAt,
  tagsOf,
  type View,
  type Where,
  WHERE_WORDS,
  NO_BRIEF,
  whereOf,
} from "./ruleset.ts";

export type Ruleset = { items: readonly RulesetItem[]; lists: Lists; problems: readonly { file: string; problem: string }[]; folder: Folder | null; /** What the Brief runs, or null where that is not known. */ briefOf?: BriefAt; /** The newest change the running Lines does not have yet, of any rule. */ updating?: Updating | null; /** A yes here goes into a pull request, and counts once the owner merges it. */ merges?: boolean; /** The rules are kept in a repo that is not this Lines' own, so it runs none of them. */ elsewhere?: Elsewhere | null; /** The rules are being read again, as after a press. A check waits on this, never on a time. */ reading?: boolean | undefined; /** Set until rules kept on a server have been read once: they are being read, or could not be. Nothing of them is known yet, and what the page was built with is not shown in their place. */ waits?: "reading" | "unread" | null };
export type RulesetDoor = {
  /** The same one until something changes. */
  now(): Ruleset;
  /** Whether this person may make a press: every one that does something asks here, and is not drawn where they may not. */
  may: May;
  listen(heard: () => void): () => void;
  /** Starts a draft, and gives its key. With no rule given, a blank one, and the same blank one until it is written in. */
  start(rule?: Rule, labels?: Labels, advice?: readonly string[]): string;
  /** New rule: a blank draft of a type, and where it runs. The same blank one until it is written in. */
  write?(form: Form, where: Where): string;
  /** Where a rule runs, changed, for the owner. It stays accepted, and its lines stay signed. */
  where?: ((key: string, to: Where) => Promise<Converted>) | undefined;
  /** The draft a row opens: itself, or, for a rule in the folder no one has accepted, a draft of the same words. */
  edit(key: string): string;
  /** A draft sent to the owner, taken in as the owner's own once the server lets it go: its new key, or why not, in words. */
  takeIn?: ((key: string) => Promise<TakenIn>) | undefined;
  /** Opens the folder the rules are in, in the browser's own box. */
  openFolder(): Promise<void>;
  /** Reads the rules again. */
  refresh?(): Promise<void>;
  /** Rules to read, and nothing to write: a built page. */
  readOnly: boolean;
  /** `advice` is what eve says of it now, when eve is who changed it. */
  save(key: string, rule: Rule, labels: Labels, advice?: readonly string[]): void;
  remove(key: string): void;
  add(list: ListName, slug: string): void;
  /** `on` hears the press as it goes, sector by sector: convert-lap.ts. */
  convert(key: string, on?: LapListener): Promise<Converted>;
  /** How many sectors a Convert has here, and where the splits of the last ones are kept. Left out where nothing converts. */
  lap?: { sectors: 3 | 4; now?: () => 3 | 4; key: string } | undefined;
  /** Undo, Turn off, Turn on, Reopen, or Delete, for a rule or a draft. It asks first, and `yes` is the press that answers. */
  change(key: string, change: Change, yes: boolean): Promise<Converted>;
  /** wb-14: labeling a rule's cases, where there is a server to keep them. */
  labels?: LabelDoor | undefined;
  /** Send to owner, in place of Convert, for a person who is not the owner: the orchestrator's call, Dec 11, B. */
  send?: ((key: string) => Promise<Converted>) | undefined;
  /** Races, and the signing of their lines, where there is a server to run one. */
  race?: RaceDoor | undefined;
  /** The rule this page was opened to sign, given once: sign-at.ts. */
  toSign?: (() => string | null) | undefined;
  /** How Rules was left, so coming back finds it that way. */
  left: LeftAt;
  /** One line under the title, when what is shown is not all real. */
  note?: string | undefined;
  viewKey: string;
};

/** What this person may do to this rule. */
const mayOn = (door: Pick<RulesetDoor, "may">, item: RulesetItem): May => (press) => door.may(press, item);

const focus = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
/** What a press did: focused, so it is heard, and brought into view, so it is seen. */
const arrive = (el: HTMLElement | null) => {
  focus(el);
  reveal(el);
};
/**
 * What a press did, and the rule whose row it was pressed on, where that row is still there to say it. `no` is one that did nothing: a
 * refusal, or an ask before anything is done.
 */
type Said = { words: string; on: string | null; no?: boolean };
/** Until the rules have been read once, and the press that tries again: said the same on a rule's own page. */
export const READING_RULES = "Lines is reading your rules.";
export const READ_AGAIN = "Read them again";
/** What Rules was asked to show, and which asking it is, so asking again for the same thing opens it again. */
type Look = Ask & { readonly n: number };

/** Green is for what was done, and for nothing else. A no is in the base's own warning, as it is on a row that is still there. */
function SaidHere({ words, no = false }: { words: string; no?: boolean | undefined }) {
  if (no) {
    return (
      <div role="status" data-said="no" ref={arrive} tabIndex={-1} className="max-w-[46rem] rounded-sm">
        <Notice kind="warning"><Sentences words={words} /></Notice>
      </div>
    );
  }
  return (
    <p role="status" data-said="done" ref={arrive} tabIndex={-1} className="m-0 max-w-[46rem] rounded-sm border border-good px-3 py-2 text-sm wrap-anywhere">
      <Sentences words={words} />
    </p>
  );
}

/**
 * A draft's answers, each with its sentence, on its row: what Convert accepts. One press accepts, Nate's pick of Dec 9, so the words are
 * there before it and not behind another press.
 */
function Answers({ rule }: { rule: Rule }) {
  if (!rule.options.length) return null;
  return (
    <dl data-row-answers="" className="m-0 grid max-w-[46rem] gap-1 text-sm">
      {rule.options.map((o, i) => (
        <div key={`${i}-${o.id}`} className="min-w-0 text-balance wrap-anywhere">
          <dt className="inline font-label">{o.id || "No name yet"}: </dt>
          <dd className="m-0 inline text-text-2">{o.sentence || "No sentence yet."}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Beside Convert while a race goes on this page. It says so, and never stops the press. */
function RaceGoes({ racing, merges }: { racing: string | null; merges: boolean }) {
  return racing ? <p data-race-goes={racing} role="status" className="m-0 max-w-[46rem] text-sm text-attn"><Sentences words={`A race of ${racing} is going. ${merges ? "Merging a pull request" : "Convert"} starts an update of Lines, which could cut it off. Wait for it to end first.`} /></p> : null;
}

const PULL_HOLDS: Record<string, string> = { accepted: "Its accept", signed: "Its signed lines" };
/** A yes that waits in a pull request, on its rule's row, until it is merged or closed: after a reload too. It counts once the owner merges it. */
function PullOpen({ pull, mine }: { pull: OpenPull; mine: boolean }) {
  return (
    <p data-pull-open="" role="status" className="m-0 max-w-[46rem] rounded-sm border border-border-2 px-3 py-2 text-sm wrap-anywhere">
      <Sentences words={`${PULL_HOLDS[pull.kind ?? ""] ?? "A change to it"} ${pull.kind === "signed" ? "wait" : "waits"} in a pull request. ${mine ? "Merge it" : "The owner merges it"} on GitHub with a merge commit, not squashed, and it counts: ${pull.url}`} />
    </p>
  );
}
const plural = (n: number) => `${n} ${n === 1 ? "rule" : "rules"}`;

function States({ item }: { item: RulesetItem }) {
  return (
    <>
      {item.madeUp ? <Tag>Made up</Tag> : null}
      {item.state === "gone" ? <Tag tone="caution">Folder gone</Tag> : item.state === "draft" ? <Tag tone="caution">Draft</Tag> : item.state === "signed" ? <Tag tone="good">Signed</Tag> : <Tag tone="good">Accepted</Tag>}
      {item.uncommitted || item.waiting ? <Tag tone="caution">Not committed yet</Tag> : null}
      {item.sentBy ? <Tag>{`Sent by ${item.sentBy}`}</Tag> : item.sentAt ? <Tag>Sent to the owner</Tag> : null}
      {item.off ? <Tag>Off</Tag> : null}
    </>
  );
}

/** Copy to project, on a rule's row: pick the project, read what it makes, and it opens as a draft. */
function CopyPanel({ item, ruleset, door, onDone, onOpen }: { item: RulesetItem; ruleset: Ruleset; door: RulesetDoor; onDone: () => void; onOpen: (key: string) => void }) {
  const [to, setTo] = useState("");
  const got = copyToProject(item, to, ruleset.items.map((i) => i.rule.id));
  return (
    <div ref={reveal} data-copy-panel="" className="grid max-w-[46rem] gap-2 rounded-sm border border-border-2 bg-bg-2 p-3">
      <PickOrAdd label={`Copy ${item.rule.id} to`} what="project" value={to} list={ruleset.lists.project.filter((p) => p !== item.labels.project)} onPick={setTo} onAdd={(p) => door.add("project", p)} />
      {to ? <p className="m-0 text-sm text-text-2"><Sentences words={"problem" in got ? got.problem : `It becomes ${got.rule.id}, a draft with the same words. It needs its own race and its own signed lines, so it carries none of this rule's.`} /></p> : null}
      <div className="flex flex-wrap gap-2">
        <Does may={mayOn(door, item)} press="copy" tone="primary" disabled={"problem" in got} onClick={() => ("problem" in got ? undefined : onOpen(door.start(got.rule, got.labels)))}>
          Copy it
        </Does>
        <Button tone="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * One press of Convert, on a row or under the form: what it says back when it did not convert, and whether it is at work. From the press
 * on it is a lap, convert-lap.ts, which says what the press did or why it stopped. `lapped` is whether there was one.
 * `tell` says why a press did nothing: here, or by `onGone` where the draft has gone from here, so its words are not lost with its row.
 */
function useConvert(door: RulesetDoor, item: RulesetItem, laps: LapKeeper | null, onDone: (words: string, lapped: boolean) => void, onGone: (words: string) => void) {
  const [told, setTold] = useState<string | null>(null);
  const tell = (words: string) => (door.now().items.some((i) => i.key === item.key) ? setTold(words) : onGone(words));
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setTold(null);
    const lap = door.send ? undefined : laps?.begin(item.rule.id, item.key);
    const got = await (door.send ? door.send(item.key) : door.convert(item.key, lap?.hear)).finally(() => setBusy(false));
    const lapped = lap?.began() ?? false;
    if (got.outcome === "done") {
      lap?.says(got.says);
      return onDone(got.says, lapped);
    }
    // It asks before it replaces a rule, so the lap never left the first sector: the ask is what there is to read.
    if (got.outcome === "asks") lap?.drop();
    else if (lapped) return;
    tell(got.outcome === "asks" ? got.says : got.why);
  };
  return { told, setTold, tell, busy, convert: () => void run() };
}

const CHANGE_WORDS: Record<Change, { button: string; yes: string }> = {
  off: { button: "Turn off", yes: "Turn it off" },
  on: { button: "Turn on", yes: "Turn it on" },
  reopen: { button: "Reopen", yes: "Reopen it" },
  undo: { button: "Undo", yes: "Back to a draft" },
  delete: { button: "Delete", yes: "Delete it" },
};

/** What a rule's row asks before it is turned off or on, or goes back to a draft: in its own place, with a yes and a no. */
function useChange(door: RulesetDoor, key: string, onDone: (words: string) => void) {
  const [asking, setAsking] = useState<{ change: Change; says: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (change: Change, yes: boolean) => {
    setBusy(true);
    const got = await door.change(key, change, yes);
    setBusy(false);
    if (got.outcome === "done") {
      setAsking(null);
      return onDone(got.says);
    }
    setAsking({ change, says: got.outcome === "asks" ? got.says : got.why, ok: got.outcome === "asks" });
  };
  return { asking, busy, press: (change: Change, yes = false) => void run(change, yes), drop: () => setAsking(null) };
}

function ChangePanel({ may, changing }: { may: May; changing: ReturnType<typeof useChange> }) {
  if (!changing.asking) return null;
  return (
    <div ref={reveal} data-change-panel="" className="grid max-w-[46rem] gap-2 rounded-sm border border-border-2 bg-bg-2 p-3">
      <p className="m-0 text-sm wrap-anywhere"><Sentences words={changing.asking.says} /></p>
      <div className="flex flex-wrap gap-2">
        {changing.asking.ok ? (
          <Does may={may} press={changing.asking.change} tone="primary" disabled={changing.busy} onClick={() => (changing.asking ? changing.press(changing.asking.change, true) : undefined)}>
            {CHANGE_WORDS[changing.asking.change].yes}
          </Does>
        ) : null}
        <Button tone="quiet" onClick={changing.drop}>
          {changing.asking.ok ? "Cancel" : "Close"}
        </Button>
      </div>
    </div>
  );
}

/** A button for each thing that can be done to a rule now. */
function ChangeButtons({ item, may, changing }: { item: RulesetItem; may: May; changing: ReturnType<typeof useChange> }) {
  return changesOf(item).map((c) => (
    <Does key={c} may={may} press={c} disabled={changing.busy} onClick={() => changing.press(c)}>
      {CHANGE_WORDS[c].button}
    </Does>
  ));
}

/** Where a rule runs, on its row: what it is now, and the one press that changes it. It is a label, so nothing has to be accepted again. */
function WherePanel({ item, brief, door, onDone, onSaid }: { item: RulesetItem; brief: BriefAt; door: RulesetDoor; onDone: () => void; onSaid: (words: string) => void }) {
  const [told, setTold] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = whereOf(item.labels, brief) ?? "asked";
  const to: Where = now === "brief" ? "asked" : "brief";
  const press = async () => {
    setBusy(true);
    const got = (await door.where?.(item.key, to)) ?? { outcome: "refused" as const, why: "Nothing changed." };
    setBusy(false);
    if (got.outcome === "done") return onSaid(got.says);
    setTold(got.outcome === "asks" ? got.says : got.why);
  };
  return (
    <div ref={reveal} data-where-panel="" className="grid max-w-[46rem] gap-2 rounded-sm border border-border-2 bg-bg-2 p-3">
      <p className="m-0 text-sm">
        <Sentences words={`${item.rule.id} runs ${now === "brief" ? "in the Brief now, and is asked about each new GitHub issue" : "only when asked now: your coding agent asks it, and it adds nothing to an issue"}. ${to === "brief" ? (brief ? "In the Brief, it would be asked about each new GitHub issue." : "There is no Brief here for it to run in.") : "Only when asked, it would answer your coding agent, and add nothing to an issue."} Either way it ${stays(item)}`} />
      </p>
      {told ? <Notice kind="warning"><Sentences words={told} /></Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Does may={mayOn(door, item)} press="where" tone="primary" disabled={busy || (to === "brief" && !brief)} onClick={() => void press()}>
          {to === "brief" ? "Run it in the Brief" : "Run it only when asked"}
        </Does>
        <Button tone="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** A row's buttons, together: beside what the row says where they fit, and under it, from its left edge, where they do not. */
function RowButtons({ children }: { children: ReactNode }) {
  return (
    <div data-row-buttons="" className="flex max-w-full flex-wrap items-center gap-2">
      {children}
    </div>
  );
}

type RowProps = { item: RulesetItem; ruleset: Ruleset; door: RulesetDoor; under: SectionBy[]; /** What the last press on this row did. */ said: string | null; /** The page was opened to sign this rule: its race opens at the sign box. */ toSign?: boolean; /** A card asked for this row: it is brought into view, with a ring while it holds the focus. */ looked?: boolean; /** The rule a race goes for on this page. */ racing: string | null; onRacing: (rule: string | null) => void; onOpen: (key: string) => void; onSaid: (words: string) => void; /** Says it at the top of the list: this row has gone. */ onGone: (words: string) => void; laps: LapKeeper | null; /** The lap that shows on this row. */ run: Running | null; onConverted: (words: string, lapped: boolean) => void };
function Row({ item, ruleset, door, under, said, toSign = false, looked = false, racing: goes, onRacing, onOpen, onSaid, onGone, laps, run, onConverted }: RowProps) {
  const [copying, setCopying] = useState(false);
  const [racing, setRacing] = useState(toSign && door.race !== undefined);
  const [labeling, setLabeling] = useState(false);
  const [moving, setMoving] = useState(false);
  const { told, setTold, tell, busy, convert } = useConvert(door, item, laps, onConverted, onGone);
  const changing = useChange(door, item.key, onSaid);
  const [taking, setTaking] = useState(false);
  /** Opens a draft to write. One sent by another opens once it is the owner's own, and not before. */
  const write = async () => {
    if (!item.sentBy || !door.takeIn) return onOpen(item.key);
    setTold(null);
    setTaking(true);
    // Whatever comes of it, the row's buttons are there again.
    const got = await door.takeIn(item.key).finally(() => setTaking(false));
    return "key" in got ? onOpen(got.key) : tell(got.why);
  };
  const { rule, labels } = item;
  const may = mayOn(door, item);
  const mine = may("sign");
  const draft = item.state === "draft";
  const brief = ruleset.briefOf ?? null;
  const where = item.state === "gone" ? null : whereOf(labels, brief);
  // Where it runs, then what its section does not already say. Tags always show.
  const says = [where === "brief" ? "In the Brief" : where === "asked" ? WHERE_WORDS.asked : "", !under.includes("workflow") && labels.workflow ? sectionWords("workflow", labels.workflow) : "", !under.includes("type") && labels.type ? sectionWords("type", labels.type) : "", ...labels.tags].filter(Boolean);
  // Nate's shell order, Dec 16, Part 1: a rule in the repo is the record lines/rule/<folder>, the one Lines' seam resolves, so a right
  // click anywhere on its row, its name and its panels too, offers Open, Pin, Add to the tray, and Add a note. A note's folded corner
  // shows after its name, drawn by the base's own Mention.
  // A draft only in this browser is no record yet, and is not marked.
  // One truth: a lap that ended is let go of once something newer is on its way, and while it stands at the flag the row does not say it too.
  const lap = run && run.lap.secs.every((s) => s.at === "done") && item.live && item.live.at !== "live" ? null : run;
  const last = lap?.lap.secs[3];
  const record = item.key.startsWith("rule:") && item.state !== "gone" ? { app: "lines", type: "rule", id: item.key.slice("rule:".length), label: rule.id || item.key.slice("rule:".length) } : null;
  return (
    <li
      ref={record ? opensRef(record) : looked ? arrive : undefined}
      {...(looked ? { tabIndex: -1, "data-looked": "" } : {})}
      data-rule-row={rule.id || item.key}
      className="relative grid gap-1 border-b border-border px-4 py-3 last:border-b-0"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {/* As wide as the name, so on a phone the tags go to the next line and the name never breaks inside a word. */}
        <span data-rule-name="" className="min-w-0 max-w-full flex-auto font-label wrap-anywhere">
          {draft && may("write") ? (
            <button type="button" data-press="write" disabled={taking || busy} className="wx-btn wx-opens p-0 text-left" onClick={() => void write()}>
              {rule.id || "A rule with no id yet"}
            </button>
          ) : item.state === "gone" ? (
            rule.id
          ) : (
            <Mention to={{ app: "lines", type: "rule", id: rule.id, label: rule.id }}>{rule.id}</Mention>
          )}
        </span>
        {item.state === "gone" ? null : (
          <span data-rule-type={typeOf(rule)}>
            <Tag>{TYPE_WORDS[typeOf(rule)]}</Tag>
          </span>
        )}
        <States item={item} />
      </div>
      <p className="m-0 max-w-[46rem] text-sm text-text-2 wrap-anywhere"><Sentences words={item.state === "gone" ? (mine ? "You converted it, and its folder is not in rules/ any more. Delete closes it." : "The owner converted it, and its folder is not in rules/ any more. The owner's Delete closes it.") : rule.question || "No question yet."} /></p>
      {draft ? <Answers rule={rule} /> : null}
      {lap ? <ConvertLap run={lap} next={liveNext({ signed: item.state === "signed", runs: !draft && !item.off, asked: where === "asked", mine })} arrives={() => laps?.arrives(lap.id) ?? false} /> : null}
      {item.pull && !(last?.at === "held" && last.url === item.pull.url) ? <PullOpen pull={item.pull} mine={mine} /> : null}
      {said && !lap && !(item.pull && said.includes(item.pull.url)) ? <SaidHere words={said} /> : null}
      {item.off ? <p className="m-0 text-sm text-text-2"><Sentences words={`Off: nothing runs it until ${mine ? "you turn" : "the owner turns"} it on.`} /></p> : null}
      {oneSided(item.signedLines, { mine }) ? <p data-one-sided="" className="m-0 text-sm text-text-2"><Sentences words={oneSided(item.signedLines, { mine, asked: where === "asked" }) ?? ""} /></p> : null}
      {/* For those who are let in: a visitor can neither race a rule nor sign one. */}
      {(door.readOnly ? [] : aboutLines(item, may, { brief, elsewhere: Boolean(ruleset.elsewhere) })).map((l) => (
        <p key={l.says} data-about-lines={l.what} className={cx("m-0 max-w-[46rem] text-sm", l.what === "not-in-use" ? "text-attn" : "text-text-2")}>
          <Sentences words={l.says} />
        </p>
      ))}
      {toSign && !door.race ? <SaidHere no words={ONLY_OWNER} /> : null}
      {item.live && (!last || last.at === "waits") ? (
        <p data-rule-live={item.live.at} role="status" className="m-0 text-sm text-text-2">
          <Sentences words={liveWords(item.live, rule.id, { signed: item.state === "signed", runs: !draft && !item.off, asked: where === "asked", mine }) ?? ""} />
        </p>
      ) : null}
      {item.needs ? <p className="m-0 text-sm text-attn"><Sentences words={`Before it can be converted, ${!door.readOnly && item.needs === pickOf(labels) ? "press Keep writing and " : ""}${item.needs}.`} /></p> : null}
      {draft && !door.readOnly
        ? insightsOf(rule, labels, brief, mine)
            .filter((i) => i.rethink || i.id === "runs")
            .map((i) => (
              <p key={i.id} data-row-insight="" className={cx("m-0 max-w-[46rem] text-sm", i.rethink ? "text-attn" : "text-text-2")}>
                <Sentences words={i.says} />
              </p>
            ))
        : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {/* As wide as its words, so the buttons go under them where both do not fit on a line, and the words stay on one. */}
        <span className="min-w-0 flex-[1_1_auto] text-xs text-balance text-text-2 wrap-anywhere">{says.join(" · ")}</span>
        {door.readOnly ? null : draft && changing.asking ? null : draft ? (
          <RowButtons>
            <ChangeButtons item={item} may={may} changing={changing} />
            <Does may={may} press="write" disabled={taking || busy} onClick={() => void write()}>
              Keep writing
            </Does>
            <Does may={may} press="send" tone="primary" disabled={busy} onClick={convert}>
              Send to owner
            </Does>
            {item.needs ? null : (
              <Does may={may} press="convert" tone="primary" disabled={busy || taking || item.pull !== undefined} onClick={convert}>
                Convert
              </Does>
            )}
          </RowButtons>
        ) : copying || racing || labeling || moving || changing.asking ? null : (
          <RowButtons>
            {item.state === "gone" ? null : (
              <>
                <Does may={may} press="label" onClick={() => setLabeling(true)}>Label cases</Does>
                <Does may={may} press="race" onClick={() => setRacing(true)}>{may("run") ? "Race" : "See its race"}</Does>
                <Does may={may} press="where" onClick={() => setMoving(true)}>Where it runs</Does>
                <Does may={may} press="copy" onClick={() => setCopying(true)}>Copy to project</Does>
              </>
            )}
            <ChangeButtons item={item} may={may} changing={changing} />
          </RowButtons>
        )}
      </div>
      {draft && may("convert") && !item.needs ? <RaceGoes racing={goes} merges={ruleset.merges ?? false} /> : null}
      {told ? (
        // As far under the buttons as one line of them is under another.
        <div ref={reveal} data-told="" className="mt-1">
          <Notice kind="warning"><Sentences words={told} /></Notice>
        </div>
      ) : null}
      <ChangePanel may={may} changing={changing} />
      {racing && door.race ? (
        <RacePanel
          rule={rule}
          asked={where === "asked"}
          updating={ruleset.updating}
          onRacing={onRacing}
          signed={item.signedLines}
          race={door.race}
          may={may}
          toSign={toSign}
          onDone={() => setRacing(false)}
          onSaid={(words) => {
            setRacing(false);
            onSaid(words);
          }}
        />
      ) : null}
      {labeling && door.labels ? <LabelPanel rule={rule.id} door={door.labels} may={may} onDone={() => setLabeling(false)} /> : null}
      {moving ? (
        <WherePanel
          item={item}
          brief={brief}
          door={door}
          onDone={() => setMoving(false)}
          onSaid={(words) => {
            setMoving(false);
            onSaid(words);
          }}
        />
      ) : null}
      {copying ? <CopyPanel item={item} ruleset={ruleset} door={door} onDone={() => setCopying(false)} onOpen={onOpen} /> : null}
    </li>
  );
}

const readView = (key: string): View => {
  try {
    return parseView(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return defaultView();
  }
};

const BYS = Object.keys(SECTION_WORDS) as SectionBy[];
const NARROWS = Object.keys(NARROW_WORDS) as (keyof Narrow)[];
// A pick of "none yet" is the empty label, and a select keeps the empty value for "any", so it goes by this name there.
const NONE_YET = "+none";

/** Sections by, and show only. Kept on this device, so Rules opens the way it was left. */
function Filter({ ruleset, view, onView }: { ruleset: Ruleset; view: View; onView: (v: View) => void }) {
  const choices = narrowChoices(ruleset.items);
  const words = (by: keyof Narrow, v: string) => sectionWords(by, v);
  return (
    <div data-rules-filter="" className="grid gap-3 rounded-lg border border-border bg-bg-2 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Pick label="Sections by" value={view.by} choices={BYS.map((b) => ({ value: b, words: SECTION_WORDS[b] }))} onPick={(v) => onView({ ...view, by: v as SectionBy, then: view.then === v ? "none" : view.then })} />
        <Pick
          label="Then by"
          value={view.then}
          choices={[...BYS.filter((b) => b !== view.by).map((b) => ({ value: b as string, words: SECTION_WORDS[b] })), { value: "none", words: "Nothing" }]}
          onPick={(v) => onView({ ...view, then: v as View["then"] })}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {NARROWS.map((n) => (
          <Pick
            key={n}
            label={NARROW_WORDS[n]}
            none="Any"
            value={view.show[n] === null ? "" : view.show[n] === "" ? NONE_YET : view.show[n]}
            choices={[...choices[n], ...(view.show[n] !== null && !choices[n].includes(view.show[n]) ? [view.show[n]] : [])].map((v) => ({ value: v || NONE_YET, words: words(n, v) }))}
            onPick={(v) => onView({ ...view, show: { ...view.show, [n]: v === "" ? null : v === NONE_YET ? "" : v } })}
          />
        ))}
      </div>
    </div>
  );
}

function List({ ruleset, door, said, look, laps, runs, onOpen, onSaid }: { /** What this page, or a card, asked Rules to show, or null. */ look: Look | null; ruleset: Ruleset; door: RulesetDoor; said: Said | null; laps: LapKeeper | null; runs: readonly Running[]; onOpen: (key: string) => void; onSaid: (said: Said | null) => void }) {
  // The rule a race goes for here, so a Convert beside it can say what it would do.
  const [racing, setRacing] = useState<string | null>(null);
  const [leftView, setView] = useState<View>(() => readView(door.viewKey));
  const [filtering, setFilteringNow] = useState(() => door.left.read().filtering);
  const [shut, setShutNow] = useState<readonly string[]>(() => door.left.read().shut);
  const setFiltering = (on: boolean) => {
    door.left.keep({ filtering: on });
    setFilteringNow(on);
  };
  const setShut = (values: readonly string[]) => {
    door.left.keep({ shut: values });
    setShutNow(values);
  };
  const change = (v: View) => {
    localStorage.setItem(door.viewKey, JSON.stringify(v));
    setView(v);
  };
  // Asked for by an address or a card: it shows whatever the filter hides, or which section is shut. What was kept of both is not changed.
  // A rule to sign, not before the rules are read: as the page was built, it may be a draft still, or not signed yet.
  const toSign = look?.what === "race" ? look.rule : null;
  const unknown = Boolean(ruleset.reading || ruleset.waits);
  const wanted = look?.what === "draft" ? ruleset.items.find((i) => i.key === `sent:${look.id}`) : toSign === null || unknown ? undefined : ruleset.items.find((i) => i.rule.id === toSign && i.state !== "draft" && i.state !== "gone");
  // A draft that was here and has gone went by a press on its own row, which says so itself.
  const [met, setMet] = useState<number | null>(null);
  const asked = look?.n ?? null;
  useEffect(() => {
    if (wanted) setMet(asked);
  }, [wanted, asked]);
  const asLeft = sectionsOf(ruleset.items, leftView, ruleset.lists);
  const hidden = wanted !== undefined && !asLeft.some((s) => s.groups.some((g) => g.items.includes(wanted)));
  const view = hidden ? defaultView() : leftView;
  const sections = hidden ? sectionsOf(ruleset.items, view, ruleset.lists) : asLeft;
  const isShut = (s: (typeof sections)[number]) => shut.includes(s.value) && !(wanted && s.items.includes(wanted));
  const notThere = look?.what === "draft" ? (wanted || ruleset.reading || met === asked ? null : NOT_THERE) : toSign === null || wanted || unknown ? null : ruleset.items.some((i) => i.rule.id === toSign && i.state === "draft") ? STILL_DRAFT(toSign, door.may("sign")) : NO_SUCH(toSign);
  const shown = sections.reduce((n, s) => n + s.items.length, 0);
  const narrowed = NARROWS.filter((n) => view.show[n] !== null);
  const under = view.then === "none" ? [view.by] : [view.by, view.then];
  // Said on the row it was pressed on, while that row shows. A rule that went, or one the filter hides now, is said at the top.
  const onRow = said?.on != null && sections.some((s) => !isShut(s) && s.groups.some((g) => g.items.some((i) => i.rule.id === said.on))) ? said : null;
  // Each lap is on its rule's row, and one whose row is not here, or hidden, is at the top, by name.
  const shownKeys = new Set(sections.flatMap((s) => (isShut(s) ? [] : s.groups.flatMap((g) => g.items.map((i) => i.key)))));
  const placed = runs.map((r) => ({ run: r, key: rowOf(r, ruleset.items) }));
  const lapOn = (key: string) => placed.find((p) => p.key === key)?.run ?? null;
  const adrift = placed.filter((p) => p.key === null || !shownKeys.has(p.key)).map((p) => p.run);
  return (
    <>
      {/* Where the page is narrow, the line under the title goes under the buttons too, at the full width, so it stays one line. */}
      <header className="flex flex-wrap items-center gap-3 @max-wide:gap-y-1">
        <div className="min-w-0 flex-1 @max-wide:contents">
          <h2 className="m-0 font-display text-xl font-label @max-wide:flex-auto">Rules</h2>
          {ruleset.waits === "reading" ? <p data-rules-wait="reading" role="status" className="m-0 text-sm text-text-2 @max-wide:order-last @max-wide:basis-full"><Sentences words={READING_RULES} /></p> : null}
          {ruleset.waits ? null : (
            <p data-rules-count="" className="m-0 text-sm text-balance text-text-2 @max-wide:order-last @max-wide:basis-full">
              {shown === ruleset.items.length ? plural(shown) : `${shown} of ${plural(ruleset.items.length)}`}, by {BY_WORDS[view.by]}
              {view.then === "none" ? "" : `, then ${BY_WORDS[view.then]}`}
            </p>
          )}
        </div>
        <Button aria-expanded={filtering} onClick={() => setFiltering(!filtering)}>
          {filtering ? "Hide the filter" : "Filter"}
        </Button>
        <Does may={door.may} press="new" tone="primary" disabled={Boolean(ruleset.waits)} onClick={() => onOpen("")}>
          New rule
        </Does>
      </header>
      {door.note ? <p className="m-0 max-w-[46rem] text-sm text-text-2"><Sentences words={door.note} /></p> : null}
      {ruleset.folder?.says ? (
        <div data-rules-folder="" className="flex flex-wrap items-center gap-3 rounded-sm border border-border-2 px-3 py-2">
          <p className="m-0 min-w-0 flex-[1_1_auto] text-sm text-text-2"><Sentences words={ruleset.folder.says} /></p>
          {ruleset.folder.press && !ruleset.folder.bar ? <Button onClick={() => void door.openFolder()}>{ruleset.folder.press}</Button> : null}
          {ruleset.waits === "unread" && !ruleset.folder.press ? <Button onClick={() => void door.refresh?.()}>{READ_AGAIN}</Button> : null}
        </div>
      ) : null}
      {notThere && !said ? <SaidHere no words={notThere} /> : null}
      {said && !onRow ? <SaidHere words={said.words} no={said.no} /> : null}
      {adrift.map((r) => (
        <ConvertLap key={r.id} run={r} named next={null} arrives={() => laps?.arrives(r.id) ?? false} />
      ))}
      {filtering ? <Filter ruleset={ruleset} view={view} onView={change} /> : null}
      {narrowed.length || !isDefault(view) ? (
        <div className="flex flex-wrap items-center gap-2">
          {narrowed.map((n) => (
            <Button key={n} className="rounded-full" aria-label={`Stop showing only ${NARROW_WORDS[n].toLowerCase()} ${sectionWords(n, view.show[n] ?? "")}`} onClick={() => change({ ...view, show: { ...view.show, [n]: null } })}>
              {NARROW_WORDS[n]}: {sectionWords(n, view.show[n] ?? "")} ×
            </Button>
          ))}
          <Button tone="quiet" onClick={() => change(defaultView())}>
            Back to project, then what it does
          </Button>
        </div>
      ) : null}
      {ruleset.problems.map((p) => (
        <Notice key={p.file} kind="warning">
          <Sentences plain words={`${p.file}: ${p.problem}`} />
        </Notice>
      ))}
      {sections.length || ruleset.waits ? null : <p className="m-0 text-sm text-text-2"><Sentences words={ruleset.items.length ? "No rule fits this filter." : door.readOnly ? "No rules yet." : "No rules yet. New rule writes one."} /></p>}
      {sections.map((s) => {
        const open = !isShut(s);
        return (
          <section key={s.value} data-rules-section={s.value} className="grid gap-2">
            <h3 className="m-0 border-b border-border-2 pb-1 text-lg font-label">
              <button type="button" aria-expanded={open} className={cx("wx-btn flex w-full items-baseline gap-2 p-0 text-left", !s.value && "text-attn")} onClick={() => setShut(open ? [...shut, s.value] : shut.filter((v) => v !== s.value))}>
                <span aria-hidden="true" className="text-sm text-text-2">
                  {open ? "▾" : "▸"}
                </span>
                <span className="min-w-0 wrap-anywhere">{s.words}</span>
                <span className="text-sm font-normal text-text-2">{plural(s.items.length)}</span>
              </button>
            </h3>
            {open
              ? s.groups.map((g) => (
                  <div key={g.value} data-rules-group={g.value} className="grid gap-1 pb-2">
                    {g.words ? <h4 className="m-0 pt-1 text-sm font-label text-text-2">{g.words}</h4> : null}
                    <ul className="m-0 grid list-none rounded-lg border border-border bg-surface p-0">
                      {g.items.map((i) => (
                        <Row key={i === wanted ? `${i.key}:asked:${asked}` : i.key} toSign={i === wanted && toSign !== null} looked={i === wanted && toSign === null} item={i} ruleset={ruleset} door={door} under={under} said={onRow?.on === i.rule.id ? onRow.words : null} racing={racing} onRacing={setRacing} onOpen={onOpen} onGone={(words) => onSaid({ words, on: null, no: true })} laps={laps} run={lapOn(i.key)} onConverted={(words, lapped) => onSaid(lapped ? null : { words, on: i.rule.id || null })} onSaid={(words) => {
                          // Another press on the rule says its own, so its lap is over.
                          laps?.drop(i.rule.id);
                          onSaid({ words, on: i.rule.id || null });
                        }} />
                      ))}
                    </ul>
                  </div>
                ))
              : null}
          </section>
        );
      })}
    </>
  );
}

/** The form a rule is written in. Every change is kept as it is typed. */
function Write({ item, ruleset, door, laps, run, onBack }: { item: RulesetItem; ruleset: Ruleset; door: RulesetDoor; laps: LapKeeper | null; /** The lap of a Convert pressed here. */ run: Running | null; onBack: (said: string | null, lapped?: boolean, no?: boolean) => void }) {
  const { told, setTold, busy, convert } = useConvert(door, item, laps, onBack, (words) => onBack(words, false, true));
  const changing = useChange(door, item.key, onBack);
  const [tags, setTags] = useState(item.labels.tags.join(", "));
  const { rule, labels } = item;
  const may = mayOn(door, item);
  const brief = ruleset.briefOf ?? null;
  // What it held as each type, so a look at another type and back loses nothing.
  const [held, setHeld] = useState<Partial<Record<Form, Rule["options"]>>>({});
  const change = (next: Rule, l: Labels = labels) => {
    setTold(null);
    // One that stopped is over once the words change. One still at work goes on.
    if (!busy) laps?.drop(rule.id);
    door.save(item.key, next, l);
  };
  const label = (l: Partial<Labels>) => change(rule, { ...labels, ...l });
  const kept = (what: "project" | "workflow", words: string) => (
    <PickOrAdd label={words} what={what} value={labels[what] ?? ""} list={ruleset.lists[what]} onPick={(v) => label({ [what]: v || null })} onAdd={(slug) => door.add(what, slug)} />
  );
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 ref={focus} tabIndex={-1} className="m-0 font-display text-xl font-label wrap-anywhere outline-none">
            {rule.id || "A new rule"}
          </h2>
          <p className="m-0 text-sm text-text-2"><Sentences words="A draft, kept as you type. Go anywhere and come back, and it opens here again. Back to Rules closes it." /></p>
        </div>
        <Button onClick={() => onBack(null)}>Back to Rules</Button>
      </header>
      <div data-write="" className="grid max-w-[46rem] gap-4">
        <div data-rule-labels="" className="grid gap-3">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-[1_1_9rem]">
              <Pick
                label="Type"
                value={typeOf(rule)}
                choices={TYPES.map((t) => ({ value: t.form, words: TYPE_WORDS[t.form] }))}
                onPick={(v) => {
                  setHeld({ ...held, [typeOf(rule)]: rule.options });
                  change(asType(rule, v as Form, held[v as Form]));
                }}
              />
            </div>
            <div className="min-w-0 flex-[2_1_16rem]">
              <Pick
                label="Where it runs"
                value={whereOf(labels, brief) ?? ""}
                none={whereOf(labels, brief) ? undefined : "Pick where it runs"}
                choices={(["brief", "asked"] as const).filter((w) => w === "asked" || brief).map((w) => ({ value: w, words: WHERE_WORDS[w] }))}
                onPick={(v) => (v ? change(rule, runAt(labels, v as Where, brief, ruleset.lists)) : undefined)}
              />
              {brief || ruleset.waits ? null : <p className="m-0 mt-1 text-xs text-text-2"><Sentences words={NO_BRIEF} /></p>}
            </div>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-start gap-3">
          <PickOrAdd label="Does" what="thing it does" value={labels.type ?? ""} list={ruleset.lists.type} onPick={(v) => label({ type: v || null })} onAdd={(slug) => door.add("type", slug)} />
          {kept("project", "Project")}
          {kept("workflow", "Workflow")}
          <label className="grid gap-1 text-xs text-balance text-text-2">
            Tags, with commas between them
            <input
              type="text"
              className="min-w-0 rounded-sm border border-border-2 bg-bg px-2 py-1 text-sm text-text"
              value={tags}
              onChange={(e) => {
                setTags(e.target.value);
                label({ tags: tagsOf(e.target.value) });
              }}
            />
          </label>
          </div>
        </div>
        <RuleFields value={rule} change={(next) => change(next)} does={labels.type} asked={whereOf(labels, brief) === "asked"} />
        {item.pull ? <PullOpen pull={item.pull} mine={may("sign")} /> : null}
        {run ? <ConvertLap run={run} next={null} arrives={() => false} /> : null}
        {told ? (
          <Notice kind="warning"><Sentences words={told} /></Notice>
        ) : null}
        <Insights item={item} brief={brief} mine={may("convert")} elsewhere={Boolean(ruleset.elsewhere)} />
        <p data-convert-waits={!door.send && item.needs ? "" : undefined} className={cx("m-0 text-sm", !door.send && item.needs ? "text-attn" : "text-text-2")}><Sentences words={door.send ? "Send to owner puts a copy in the owner's Rules, who may change it and convert it. Yours stays here." : item.needs ? `Before it can be converted, ${item.needs}${item.needs === pickOf(labels) ? ", at the top of this form" : ""}.` : `${ruleset.merges ? "Convert opens a pull request. Once you merge it, the rule is in Rules, accepted." : "Convert puts it in Rules, accepted."} Its lines are signed apart, after a race.`} /></p>
        <div className="flex flex-wrap gap-2">
          <Does may={may} press="send" tone="primary" disabled={busy} onClick={convert}>
            Send to owner
          </Does>
          <Does may={may} press="convert" tone="primary" disabled={busy || item.needs !== null || item.pull !== undefined} onClick={convert}>
            Convert
          </Does>
          <Button onClick={() => onBack(null)}>Back to Rules</Button>
          <ChangeButtons item={item} may={may} changing={changing} />
        </div>
        <ChangePanel may={may} changing={changing} />
      </div>
    </>
  );
}

/** What to know before a rule is converted, in the form, above Convert. It advises, and never blocks. */
function Insights({ item, brief, mine, elsewhere }: { item: RulesetItem; brief: BriefAt; /** The owner reads it, who alone converts. */ mine: boolean; elsewhere: boolean }) {
  if (isBlank(item)) return null;
  const before = `Before ${mine ? "you convert" : "the owner converts"} it`;
  return (
    <section data-rule-insight="" aria-label={before} className="grid gap-1 rounded-sm border border-border-2 bg-bg-2 px-3 py-2">
      <h3 className="m-0 text-sm font-label">{before}</h3>
      <ul className="m-0 grid gap-1 pl-4 text-sm">
        {insightsOf(item.rule, item.labels, brief, mine, elsewhere).map((i) => (
          <li key={i.id} className={i.rethink ? "text-attn" : "text-text-2"}>
            <Sentences words={i.says} />
          </li>
        ))}
      </ul>
      {item.advice?.length ? (
        <div data-eve-says="" className="grid gap-1 border-t border-border pt-2">
          <h4 className="m-0 text-sm font-label">What eve says of the draft it wrote</h4>
          <ul className="m-0 grid gap-1 pl-4 text-sm">
            {item.advice.map((a) => (
              <li key={a}><Sentences plain words={a} /></li>
            ))}
          </ul>
          <p className="m-0 text-xs text-text-2"><Sentences words="eve is a model, so it can be wrong. None of this is kept in the rule." /></p>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Keeps how far down Rules is scrolled, its list and each form apart. The base's Canvas does the scrolling: the host this is
 * drawn in. Its styles come a moment after it is drawn, so it goes back to its place two frames later. On a busy machine the
 * page may still be too short to hold that place, and the browser stops it partway, so it tries again as the page grows, until
 * it is there, a person moves it themself, or three seconds pass. It keeps no place until then, or it would lose the right one. Rules opts out of the browser's scroll anchoring: a font that came late moved the scroll by a pixel or two,
 * and kept, it drifted on every reload.
 */
function useKeptScroll(root: HTMLElement | null, left: LeftAt, /** Null while there is nothing yet to scroll. */ what: string | null, /** What was asked for is brought into view itself, so the place it was left at is not. */ still = false) {
  useEffect(() => {
    const at = root?.getRootNode();
    if (!(at instanceof ShadowRoot) || what === null) return;
    const host = at.host;
    const want = left.read().scroll[what] ?? 0;
    let there = still;
    const arrive = () => {
      there = true;
      grows.disconnect();
      clearTimeout(late);
    };
    const go = () => {
      if (there) return;
      host.scrollTop = want;
      if (Math.abs(host.scrollTop - want) <= 1) arrive();
    };
    const grows = new ResizeObserver(go);
    const late = setTimeout(arrive, 3000);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        go();
        if (!there) grows.observe(root!);
      });
    });
    if (still) cancelAnimationFrame(frame);
    const BY_HAND = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const e of BY_HAND) host.addEventListener(e, arrive, { passive: true, once: true });
    const moved = () => {
      if (there) left.keep({ scroll: { ...left.read().scroll, [what]: Math.round(host.scrollTop) } });
    };
    host.addEventListener("scroll", moved, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      grows.disconnect();
      clearTimeout(late);
      for (const e of BY_HAND) host.removeEventListener(e, arrive);
      host.removeEventListener("scroll", moved);
    };
  }, [root, left, what, still]);
}

/**
 * What Rules brings into view stops under the slim bar, and not behind it: the Canvas that scrolls keeps as much room at its top as the bar
 * is tall, which on a phone may be two lines. So the first words of what a press said, or of a row asked for, are never covered.
 */
const staysOnTop = (bar: HTMLElement | null) => (bar ? keepClear(bar, "top", () => true) : undefined);

/**
 * Where a change goes: one slim line, at the top of Rules whatever is under it. Nate's pick, Dec 11. `room`: what goes there is not known
 * yet, so it holds its line, and nothing under it moves when the words come.
 */
function Bar({ at, room, onPress }: { at: Folder; room: boolean; onPress: () => void }) {
  return (
    <div ref={staysOnTop} data-rules-bar="" className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-bg-2 py-1 pr-1 pl-4">
      {at.bar?.map((t) => (
        <span key={t.about} title={`${t.about}: ${t.words}`} className="flex min-w-0">
          <span className="sr-only">{t.about}: </span>
          <Tag className="bg-surface" {...(t.tone ? { tone: t.tone } : {})}>{t.words}</Tag>
        </span>
      ))}
      {room && !at.bar?.length ? <span aria-hidden="true" data-bar-room="" className="invisible flex min-w-0"><Tag>-</Tag></span> : null}
      {at.press ? (
        <span className="ml-auto">
          <Button tone="quiet" onClick={onPress}>
            {at.press}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

const notHeard = () => () => {};

/**
 * Rules is a Canvas, a shadow root, and the base's menu reads a right click from the event's path since 0.6.8, door 21: a rule's row names
 * its own record, and is found by itself. Anywhere else in Rules is Rules itself, so its host is marked once, as the base has an app do.
 */
const RULES_RECORD = { app: "lines", type: "rules", id: "all", label: "Rules" };
const namesRules = (root: HTMLElement | null) => {
  const at = root?.getRootNode();
  if (at instanceof ShadowRoot) opensRef(RULES_RECORD)(at.host);
};

const noRuns: readonly Running[] = [];
function Rules({ door, laps, asks }: { door: RulesetDoor; laps: LapKeeper | null; asks: Asks }) {
  const ruleset = useSyncExternalStore(door.listen, door.now);
  const runs = useSyncExternalStore(laps?.listen ?? notHeard, laps?.now ?? (() => noRuns));
  // Asked for something, by the page's address or a card: the list shows, and a draft that was open is still there after.
  const [look, setLook] = useState<Look | null>(null);
  const [writing, setWritingNow] = useState<string | null>(() => door.left.read().writing);
  const [said, setSaid] = useState<Said | null>(null);
  // New rule, before a word is written: its type, then where it runs.
  const [starting, setStarting] = useState(false);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const show = (a: Ask) => {
      setSaid(null);
      setStarting(false);
      setLook((l) => ({ ...a, n: (l?.n ?? 0) + 1 }));
    };
    const hear = () => {
      const a = asks.take();
      if (a) show(a);
    };
    const sign = door.toSign?.() ?? null;
    if (sign !== null) show({ what: "race", rule: sign });
    hear();
    return asks.listen(hear);
  }, [door, asks]);
  const item = writing === null ? undefined : ruleset.items.find((i) => look === null && i.key === writing && i.state === "draft");
  useKeptScroll(root, door.left, item ? item.key : ruleset.waits ? null : "list", look !== null);
  const setWriting = (key: string | null) => {
    door.left.keep({ writing: key });
    setWritingNow(key);
  };
  const open = (key: string) => {
    setSaid(null);
    setLook(null);
    if (key || !door.write) return setWriting(key ? door.edit(key) : door.start());
    setStarting(true);
  };
  useEffect(() => namesRules(root), [root]);
  return (
    <div ref={setRoot} data-ruleset="" data-reading={ruleset.reading ? "" : undefined} className="[overflow-anchor:none] text-text">
      {ruleset.folder?.bar && (ruleset.folder.bar.length || ruleset.folder.press || ruleset.waits) ? <Bar at={ruleset.folder} room={Boolean(ruleset.waits)} onPress={() => void door.openFolder()} /> : null}
      <div className="mx-auto grid w-full max-w-[60rem] grid-cols-[minmax(0,1fr)] content-start gap-4 p-4">
      {ruleset.elsewhere ? (
        <div data-rules-elsewhere="" className="max-w-[46rem]">
          <Notice kind="warning"><Sentences words={keptElsewhere(ruleset.elsewhere, door.may("sign"))} /></Notice>
        </div>
      ) : null}
      {starting && door.write ? (
        <NewRule
          brief={ruleset.briefOf ?? null}
          mine={door.may("sign")}
          elsewhere={Boolean(ruleset.elsewhere)}
          onBack={() => setStarting(false)}
          onStart={(form, where) => {
            setStarting(false);
            setWriting(door.write?.(form, where) ?? null);
          }}
        />
      ) : item ? (
        <Write
          key={item.key}
          item={item}
          ruleset={ruleset}
          door={door}
          laps={laps}
          run={runs.find((r) => rowOf(r, ruleset.items) === item.key) ?? null}
          onBack={(words, lapped = false, no = false) => {
            // Back from a press in the form: the list opens at its top, where what it did is said. A lap then brings its row into view.
            if (words) door.left.keep({ scroll: { ...door.left.read().scroll, list: 0 } });
            setWriting(null);
            setSaid(words && !lapped ? { words, on: null, no } : null);
          }}
        />
      ) : (
        <List ruleset={{ ...ruleset, items: ruleset.items.filter((i) => i.state !== "draft" || !isBlank(i)) }} door={door} said={said} look={look} laps={laps} runs={runs} onOpen={open} onSaid={setSaid} />
      )}
      </div>
    </div>
  );
}

// The rule fields take the page's own type.
const CSS = `${RULE_SURFACE_CSS}${RACE_CSS}${LAP_CSS}
.rule-draft { padding: 0; max-width: none; font-family: var(--wx-font-ui); font-size: var(--wx-base); }
[data-looked]:focus { outline: var(--wx-focus-width) solid var(--wx-focus-ink); outline-offset: calc(-1 * var(--wx-focus-width)); }
`;
export const rulesetSurface = (door: RulesetDoor, pages: SettingsPages | null = null): MountSurface => {
  const asks = askStore();
  return { what: "Rules", owner: "Lines", parts: true, css: CSS, open: opensIn(asks, pages), body: <Rules door={door} asks={asks} laps={door.lap ? lapKeeper(door.lap, localStorage) : null} /> };
};
