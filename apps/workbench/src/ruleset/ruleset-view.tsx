// Rules, as one place: every rule in sections, with its state, a button for a new rule, and the form a rule is written in.
// Lines' own part, by Nate's words, Dec 9: "IT IS OKAY FOR LINES TO HAVE LINES SPECIFIC COMPONENTS THAT ARE NOT IN WX BASE."
// Why it is Lines' own: the base's Collection draws one flat list of a label and a value, with no sections, no filter, no
// marks, and no button, and its draft frame covers every other place, door 15. It uses the base's parts where there is one:
// Button, Tag, Notice, and Mention, which opens a rule's own float. The form is inside Rules, so it covers nothing else.
//
// It knows nothing of where rules are kept. A door is given to it: the workbench's, rules-door.ts, or the lab's, which
// pretends.
import type { Rule } from "@eve-lines/shapes";
import { Mention, type MountSurface, opensRef } from "@wxbase/shell";
import { Button, cx, Notice, Tag } from "@wxbase/ui";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";

import { RULE_SURFACE_CSS } from "../drafts/rule-surface-css.ts";
import { RuleFields } from "../drafts/rule-surface.tsx";
import type { Converted } from "./convert.ts";
import { insightsOf } from "./insight.ts";
import type { LeftAt } from "./left.ts";
import { Pick, PickOrAdd } from "./pick.tsx";
import type { Where } from "./place.ts";
import { LabelPanel } from "./label-panel.tsx";
import type { LabelDoor, RaceDoor } from "./race.ts";
import { RacePanel } from "./race-panel.tsx";
import { RACE_CSS } from "./race-track.tsx";
import {
  answerShape,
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
  tagsOf,
  type View,
} from "./ruleset.ts";

export type Ruleset = { items: readonly RulesetItem[]; lists: Lists; problems: readonly { file: string; problem: string }[]; folder: Where | null; /** The rules are being read again, as after a press. A check waits on this, never on a time. */ reading?: boolean | undefined };
export type RulesetDoor = {
  /** The same one until something changes. */
  now(): Ruleset;
  listen(heard: () => void): () => void;
  /** Starts a draft, and gives its key. With no rule given, a blank one, and the same blank one until it is written in. */
  start(rule?: Rule, labels?: Labels, advice?: readonly string[]): string;
  /** The draft a row opens: itself, or, for a rule in the folder no one has accepted, a draft of the same words. */
  edit(key: string): string;
  /** Opens the folder the rules are in, in the browser's own box. */
  openFolder(): Promise<void>;
  /** Rules to read, and nothing to write: a built page. */
  readOnly: boolean;
  /** `advice` is what eve says of it now, when eve is who changed it. */
  save(key: string, rule: Rule, labels: Labels, advice?: readonly string[]): void;
  remove(key: string): void;
  add(list: ListName, slug: string): void;
  convert(key: string): Promise<Converted>;
  /** Undo, Turn off, Turn on, Reopen, or Delete, for a rule or a draft. It asks first, and `yes` is the press that answers. */
  change(key: string, change: Change, yes: boolean): Promise<Converted>;
  /** wb-14: labeling a rule's cases, where there is a server to keep them. */
  labels?: LabelDoor | undefined;
  /** Send to owner, in place of Convert, for a person who is not the owner: the orchestrator's call, Dec 11, B. */
  send?: ((key: string) => Promise<Converted>) | undefined;
  /** Races, and the signing of their lines, where there is a server to run one. */
  race?: RaceDoor | undefined;
  /** For the owner on the web: People, opened from Rules, since the base has one Canvas place, door 18. How many wait for a yes. */
  people?: { waiting(): number; listen(heard: () => void): () => void; body: ReactNode } | undefined;
  /** The signed-in person's own: who they are here, and GitHub linked or not. Nate's order of Dec 16, C5. */
  account?: { body: ReactNode } | undefined;
  /** How Rules was left, so coming back finds it that way. */
  left: LeftAt;
  /** One line under the title, when what is shown is not all real. */
  note?: string | undefined;
  viewKey: string;
};

const focus = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });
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
      {to ? <p className="m-0 text-sm text-text-2">{"problem" in got ? got.problem : `It becomes ${got.rule.id}, a draft with the same words. It needs its own race and its own signed lines, so it carries none of this rule's.`}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button tone="primary" disabled={"problem" in got} onClick={() => ("problem" in got ? undefined : onOpen(door.start(got.rule, got.labels)))}>
          Copy it
        </Button>
        <Button tone="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** One press of Convert, on a row or under the form: what it says back when it did not convert, and whether it is at work. */
function useConvert(door: RulesetDoor, key: string, onDone: (words: string) => void) {
  const [told, setTold] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const got = await (door.send ?? door.convert)(key);
    setBusy(false);
    if (got.outcome === "done") return onDone(got.says);
    setTold(got.outcome === "asks" ? got.says : got.why);
  };
  return { told, setTold, busy, convert: () => void run() };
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

function ChangePanel({ changing }: { changing: ReturnType<typeof useChange> }) {
  if (!changing.asking) return null;
  return (
    <div ref={reveal} data-change-panel="" className="grid max-w-[46rem] gap-2 rounded-sm border border-border-2 bg-bg-2 p-3">
      <p className="m-0 text-sm">{changing.asking.says}</p>
      <div className="flex flex-wrap gap-2">
        {changing.asking.ok ? (
          <Button tone="primary" disabled={changing.busy} onClick={() => (changing.asking ? changing.press(changing.asking.change, true) : undefined)}>
            {CHANGE_WORDS[changing.asking.change].yes}
          </Button>
        ) : null}
        <Button tone="quiet" onClick={changing.drop}>
          {changing.asking.ok ? "Cancel" : "Close"}
        </Button>
      </div>
    </div>
  );
}

/** A button for each thing that can be done to a rule now. */
function ChangeButtons({ item, changing }: { item: RulesetItem; changing: ReturnType<typeof useChange> }) {
  return changesOf(item).map((c) => (
    <Button key={c} disabled={changing.busy} onClick={() => changing.press(c)}>
      {CHANGE_WORDS[c].button}
    </Button>
  ));
}

type RowProps = { item: RulesetItem; ruleset: Ruleset; door: RulesetDoor; under: SectionBy[]; onOpen: (key: string) => void; onSaid: (words: string) => void };
function Row({ item, ruleset, door, under, onOpen, onSaid }: RowProps) {
  const [copying, setCopying] = useState(false);
  const [racing, setRacing] = useState(false);
  const [labeling, setLabeling] = useState(false);
  const { told, busy, convert } = useConvert(door, item.key, onSaid);
  const changing = useChange(door, item.key, onSaid);
  const { rule, labels } = item;
  const draft = item.state === "draft";
  // What its section does not already say. Tags always show.
  const says = [!under.includes("workflow") && labels.workflow ? sectionWords("workflow", labels.workflow) : "", !under.includes("type") && labels.type ? sectionWords("type", labels.type) : "", ...labels.tags].filter(Boolean);
  // Nate's shell order, Dec 16, Part 1: a rule in the repo is the record lines/rule/<folder>, the one Lines' seam resolves, so a right
  // click anywhere on its row, its name and its panels too, offers Open, Pin, Add to the tray, and Add a note. A note's folded corner
  // shows after its name, drawn by the base's own Mention.
  // A draft only in this browser is no record yet, and is not marked.
  const record = item.key.startsWith("rule:") && item.state !== "gone" ? { app: "lines", type: "rule", id: item.key.slice("rule:".length), label: rule.id || item.key.slice("rule:".length) } : null;
  return (
    <li ref={record ? opensRef(record) : undefined} data-rule-row={rule.id || item.key} data-record={record ? record.id : undefined} data-record-label={record ? record.label : undefined} className="relative grid gap-1 border-b border-border px-4 py-3 last:border-b-0">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-label wrap-anywhere">
          {draft && !door.readOnly ? (
            <button type="button" className="wx-btn wx-opens p-0 text-left" onClick={() => onOpen(item.key)}>
              {rule.id || "A rule with no id yet"}
            </button>
          ) : item.state === "gone" ? (
            rule.id
          ) : (
            <Mention to={{ app: "lines", type: "rule", id: rule.id, label: rule.id }}>{rule.id}</Mention>
          )}
        </span>
        {item.state === "gone" ? null : (
          <span data-answer-shape="">
            <Tag>{answerShape(rule)}</Tag>
          </span>
        )}
        <States item={item} />
      </div>
      <p className="m-0 max-w-[46rem] text-sm text-text-2 wrap-anywhere">{item.state === "gone" ? "You converted it, and its folder is not in rules/ any more. Delete closes it." : rule.question || "No question yet."}</p>
      {item.off ? <p className="m-0 text-sm text-text-2">Off: nothing runs it until you turn it on.</p> : null}
      {item.needs ? <p className="m-0 text-sm text-attn">Before it can be converted, {item.needs}.</p> : null}
      {draft && !door.readOnly
        ? insightsOf(rule, labels)
            .filter((i) => i.rethink || i.id === "runs")
            .map((i) => (
              <p key={i.id} data-row-insight="" className={cx("m-0 max-w-[46rem] text-sm", i.rethink ? "text-attn" : "text-text-2")}>
                {i.says}
              </p>
            ))
        : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-xs text-text-2 wrap-anywhere">{says.join(" · ")}</span>
        {door.readOnly ? null : draft && changing.asking ? null : draft ? (
          <>
            <ChangeButtons item={item} changing={changing} />
            <Button onClick={() => onOpen(item.key)}>Keep writing</Button>
            {door.send ? (
              <Button tone="primary" disabled={busy} onClick={convert}>
                Send to owner
              </Button>
            ) : item.needs ? null : (
              <Button tone="primary" disabled={busy} onClick={convert}>
                Convert
              </Button>
            )}
          </>
        ) : copying || racing || labeling || changing.asking ? null : (
          <>
            {door.labels && item.state !== "gone" ? <Button onClick={() => setLabeling(true)}>Label cases</Button> : null}
            {door.race && item.state !== "gone" ? <Button onClick={() => setRacing(true)}>Race</Button> : null}
            {item.state === "gone" ? null : <Button onClick={() => setCopying(true)}>Copy to project</Button>}
            <ChangeButtons item={item} changing={changing} />
          </>
        )}
      </div>
      {told ? <Notice kind="warning">{told}</Notice> : null}
      <ChangePanel changing={changing} />
      {racing && door.race ? (
        <RacePanel
          rule={rule.id}
          race={door.race}
          onDone={() => setRacing(false)}
          onSaid={(words) => {
            setRacing(false);
            onSaid(words);
          }}
        />
      ) : null}
      {labeling && door.labels ? <LabelPanel rule={rule.id} door={door.labels} onDone={() => setLabeling(false)} /> : null}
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

/** Words, with GitHub's addresses in them as links. Only Lines' own server puts one there. */
const linked = (words: string) => words.split(/(https:\/\/github\.com\/[\w./#-]*[\w/])/).map((w, i) => (i % 2 ? <a key={w} href={w} className="underline" target="_blank" rel="noreferrer">{w}</a> : w));

function List({ ruleset, door, said, onOpen, onSaid }: { ruleset: Ruleset; door: RulesetDoor; said: string | null; onOpen: (key: string) => void; onSaid: (words: string) => void }) {
  const [view, setView] = useState<View>(() => readView(door.viewKey));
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
  const sections = sectionsOf(ruleset.items, view, ruleset.lists);
  const shown = sections.reduce((n, s) => n + s.items.length, 0);
  const narrowed = NARROWS.filter((n) => view.show[n] !== null);
  const under = view.then === "none" ? [view.by] : [view.by, view.then];
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 font-display text-xl font-label">Rules</h2>
          <p data-rules-count="" className="m-0 text-sm text-text-2">
            {shown === ruleset.items.length ? plural(shown) : `${shown} of ${plural(ruleset.items.length)}`}, by {SECTION_WORDS[view.by].toLowerCase()}
            {view.then === "none" ? "" : `, then ${SECTION_WORDS[view.then].toLowerCase()}`}
          </p>
        </div>
        <Button aria-expanded={filtering} onClick={() => setFiltering(!filtering)}>
          {filtering ? "Hide the filter" : "Filter"}
        </Button>
        {door.readOnly ? null : (
          <Button tone="primary" onClick={() => onOpen("")}>
            New rule
          </Button>
        )}
      </header>
      {door.note ? <p className="m-0 max-w-[46rem] text-sm text-text-2">{door.note}</p> : null}
      {ruleset.folder?.says ? (
        <div data-rules-folder="" className="flex flex-wrap items-center gap-3 rounded-sm border border-border-2 px-3 py-2">
          <p className="m-0 min-w-0 flex-1 basis-[16rem] text-sm text-text-2">{ruleset.folder.says}</p>
          {ruleset.folder.press && !ruleset.folder.bar ? <Button onClick={() => void door.openFolder()}>{ruleset.folder.press}</Button> : null}
        </div>
      ) : null}
      {said ? (
        <p role="status" ref={focus} tabIndex={-1} className="m-0 max-w-[46rem] rounded-sm border border-good px-3 py-2 text-sm">
          {linked(said)}
        </p>
      ) : null}
      {filtering ? <Filter ruleset={ruleset} view={view} onView={change} /> : null}
      {narrowed.length || !isDefault(view) ? (
        <div className="flex flex-wrap items-center gap-2">
          {narrowed.map((n) => (
            <Button key={n} className="rounded-full" aria-label={`Stop showing only ${NARROW_WORDS[n].toLowerCase()} ${sectionWords(n, view.show[n] ?? "")}`} onClick={() => change({ ...view, show: { ...view.show, [n]: null } })}>
              {NARROW_WORDS[n]}: {sectionWords(n, view.show[n] ?? "")} ×
            </Button>
          ))}
          <Button tone="quiet" onClick={() => change(defaultView())}>
            Back to project, then rule type
          </Button>
        </div>
      ) : null}
      {ruleset.problems.map((p) => (
        <Notice key={p.file} kind="warning">
          {p.file}: {p.problem}
        </Notice>
      ))}
      {sections.length ? null : <p className="m-0 text-sm text-text-2">{ruleset.items.length ? "No rule fits this filter." : door.readOnly ? "No rules yet." : "No rules yet. New rule writes one."}</p>}
      {sections.map((s) => {
        const open = !shut.includes(s.value);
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
                        <Row key={i.key} item={i} ruleset={ruleset} door={door} under={under} onOpen={onOpen} onSaid={onSaid} />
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
function Write({ item, ruleset, door, onBack }: { item: RulesetItem; ruleset: Ruleset; door: RulesetDoor; onBack: (said: string | null) => void }) {
  const { told, setTold, busy, convert } = useConvert(door, item.key, onBack);
  const changing = useChange(door, item.key, onBack);
  const [tags, setTags] = useState(item.labels.tags.join(", "));
  const { rule, labels } = item;
  const change = (next: Rule, l: Labels = labels) => {
    setTold(null);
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
          <p className="m-0 text-sm text-text-2">A draft, kept as you type. Go anywhere and come back, and it opens here again. Back to Rules closes it.</p>
        </div>
        <Button onClick={() => onBack(null)}>Back to Rules</Button>
      </header>
      <div className="grid max-w-[46rem] gap-4">
        <div data-rule-labels="" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] items-start gap-3">
          {kept("project", "Project")}
          {kept("workflow", "Workflow")}
          <PickOrAdd label="Rule type, what it does" what="rule type" value={labels.type ?? ""} list={ruleset.lists.type} onPick={(v) => label({ type: v || null })} onAdd={(slug) => door.add("type", slug)} />
          <label className="grid gap-1 text-xs text-text-2">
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
        <RuleFields value={rule} change={(next) => change(next)} />
        {told ? <Notice kind="warning">{told}</Notice> : null}
        <Insights item={item} />
        <p className="m-0 text-sm text-text-2">{door.send ? "Send to owner puts a copy in the owner's Rules, who may change it and convert it. Yours stays here." : item.needs ? `Before it can be converted, ${item.needs}.` : "Convert puts it in Rules, accepted. Its lines are signed apart, after a race."}</p>
        <div className="flex flex-wrap gap-2">
          <Button tone="primary" disabled={busy || (!door.send && item.needs !== null)} onClick={convert}>
            {door.send ? "Send to owner" : "Convert"}
          </Button>
          <Button onClick={() => onBack(null)}>Back to Rules</Button>
          <ChangeButtons item={item} changing={changing} />
        </div>
        <ChangePanel changing={changing} />
      </div>
    </>
  );
}

/** What to know before a rule is converted, in the form, above Convert. It advises, and never blocks. */
function Insights({ item }: { item: RulesetItem }) {
  if (isBlank(item)) return null;
  return (
    <section data-rule-insight="" aria-label="Before you convert it" className="grid gap-1 rounded-sm border border-border-2 bg-bg-2 px-3 py-2">
      <h3 className="m-0 text-sm font-label">Before you convert it</h3>
      <ul className="m-0 grid gap-1 pl-4 text-sm">
        {insightsOf(item.rule, item.labels).map((i) => (
          <li key={i.id} className={i.rethink ? "text-attn" : "text-text-2"}>
            {i.says}
          </li>
        ))}
      </ul>
      {item.advice?.length ? (
        <div data-eve-says="" className="grid gap-1 border-t border-border pt-2">
          <h4 className="m-0 text-sm font-label">What eve says of the draft it wrote</h4>
          <ul className="m-0 grid gap-1 pl-4 text-sm">
            {item.advice.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="m-0 text-xs text-text-2">eve is a model, so it can be wrong. None of this is kept in the rule.</p>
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
function useKeptScroll(root: HTMLElement | null, left: LeftAt, what: string) {
  useEffect(() => {
    const at = root?.getRootNode();
    if (!(at instanceof ShadowRoot)) return;
    const host = at.host;
    const want = left.read().scroll[what] ?? 0;
    let there = false;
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
  }, [root, left, what]);
}

/** Who is signed in, and where a change goes: one slim line, at the top of Rules whatever is under it. Nate's pick, Dec 11. */
function Bar({ at, onPress }: { at: Where; onPress: () => void }) {
  return (
    <div data-rules-bar="" className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-bg-2 py-1 pr-1 pl-4">
      {at.bar?.map((t) => (
        <span key={t.about} title={`${t.about}: ${t.words}`} className="flex min-w-0">
          <span className="sr-only">{t.about}: </span>
          <Tag className="bg-surface" {...(t.tone ? { tone: t.tone } : {})}>{t.words}</Tag>
        </span>
      ))}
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

/** People, or Your account, in place of the list, with the way back to it. */
function PanelHere({ body, onBack }: { body: ReactNode; onBack: () => void }) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onBack}>Back to Rules</Button>
      </div>
      {body}
    </>
  );
}
const noPeople = () => () => {};
const none = () => 0;

/**
 * Door 21, docs/handoff/door-missing.md: Rules is a Canvas, a shadow root, so a right click in it reaches the base's menu as the
 * Canvas's host, and the base's recordAt starts above every row. Until the base reads the event's path, as door 13 does for a field,
 * Lines marks the host as it is clicked, from inside the root: the row's record under the pointer, or Rules itself elsewhere. And the
 * menu's Open clicks what it found, the host, so a click on the host itself is passed to the row's name, the base's own Mention.
 */
const RULES_RECORD = { app: "lines", type: "rules", id: "all", label: "Rules" };
function useRecordsThroughCanvas(root: HTMLElement | null) {
  useEffect(() => {
    const shadow = root?.getRootNode();
    if (!(shadow instanceof ShadowRoot)) return;
    let opens: HTMLElement | null = null;
    const mark = (e: Event) => {
      const at = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-record]") : null;
      opens = at?.querySelector<HTMLElement>("[data-mention]") ?? null;
      opensRef(at?.dataset["record"] ? { app: "lines", type: "rule", id: at.dataset["record"], label: at.dataset["recordLabel"] ?? at.dataset["record"] } : RULES_RECORD)(shadow.host);
    };
    // The menu's Open: a click on the host itself, not one that came up from inside it.
    const open = (e: Event) => {
      if (e.composedPath()[0] === shadow.host && opens?.isConnected) opens.click();
    };
    shadow.addEventListener("contextmenu", mark, true);
    shadow.addEventListener("pointerdown", mark, true);
    shadow.host.addEventListener("click", open);
    return () => {
      shadow.removeEventListener("contextmenu", mark, true);
      shadow.removeEventListener("pointerdown", mark, true);
      shadow.host.removeEventListener("click", open);
    };
  }, [root]);
}

function Rules({ door }: { door: RulesetDoor }) {
  const ruleset = useSyncExternalStore(door.listen, door.now);
  const waiting = useSyncExternalStore(door.people?.listen ?? noPeople, door.people?.waiting ?? none);
  const [panel, setPanel] = useState<"people" | "account" | null>(null);
  const press = (which: "people" | "account") => setPanel(panel === which ? null : which);
  const [writing, setWritingNow] = useState<string | null>(() => door.left.read().writing);
  const [said, setSaid] = useState<string | null>(null);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const item = writing === null ? undefined : ruleset.items.find((i) => i.key === writing && i.state === "draft");
  useKeptScroll(root, door.left, item ? item.key : "list");
  useRecordsThroughCanvas(root);
  const setWriting = (key: string | null) => {
    door.left.keep({ writing: key });
    setWritingNow(key);
  };
  const open = (key: string) => {
    setSaid(null);
    setWriting(key ? door.edit(key) : door.start());
  };
  return (
    <div ref={setRoot} data-ruleset="" data-reading={ruleset.reading ? "" : undefined} className="[overflow-anchor:none] text-text">
      {ruleset.folder?.bar ? <Bar at={ruleset.folder} onPress={() => void door.openFolder()} /> : null}
      <div className="mx-auto grid w-full max-w-[60rem] content-start gap-4 p-4">
      {(door.people || door.account) && !item ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {door.account ? (
            <Button aria-pressed={panel === "account"} onClick={() => press("account")}>
              Your account
            </Button>
          ) : null}
          {door.people ? (
            <Button aria-pressed={panel === "people"} onClick={() => press("people")}>
              People
              {waiting ? <Tag tone="caution" className="ml-2">{`${waiting} waiting`}</Tag> : null}
            </Button>
          ) : null}
        </div>
      ) : null}
      {panel && !item ? (
        <PanelHere body={panel === "people" ? door.people?.body : door.account?.body} onBack={() => setPanel(null)} />
      ) : item ? (
        <Write
          key={item.key}
          item={item}
          ruleset={ruleset}
          door={door}
          onBack={(words) => {
            setWriting(null);
            setSaid(words);
          }}
        />
      ) : (
        <List ruleset={{ ...ruleset, items: ruleset.items.filter((i) => i.state !== "draft" || !isBlank(i)) }} door={door} said={said} onOpen={open} onSaid={setSaid} />
      )}
      </div>
    </div>
  );
}

// The Canvas resets the color scheme with everything else, so a pick's own list would draw in light on a dark page. Given
// back here, and the rule fields take the page's own type.
const CSS = `${RULE_SURFACE_CSS}${RACE_CSS}
:host { color-scheme: inherit; }
.rule-draft { padding: 0; max-width: none; font-family: var(--wx-font-ui); font-size: var(--wx-base); }
`;
export const rulesetSurface = (door: RulesetDoor): MountSurface => ({ what: "Rules", owner: "Lines", parts: true, css: CSS, body: <Rules door={door} /> });
