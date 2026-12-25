// The workbench on the base's own mount, AppMount, for every page that shows it: main.tsx, for a visitor and for the owner on
// their own machine, and admin.tsx, for an admin signed in on the web. The mount owns the wiring: the dock, the pane, the
// floats, the rail, Find, and an error boundary around each region. Lines gives it its app, its owner, its seam, its places,
// and Rules.
import { findIn, type Person, type Pointer, prepare } from "@wxbase/contracts";
import { AppMount, appStore, defaultSettings, type KeyStore, modeShown, type MountParts, type MountPlace, plantFromUrl, type Settings, settingsStore, ShellPage, useSystemDark } from "@wxbase/shell";
import { type ComponentProps, StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";

import { drawnIn, FIGURES, WORDS } from "./first-fonts.ts";
import { defaults, looks, MARK } from "./page.ts";
import { builtAt, project } from "./rules/rule-files.ts";
import { AS_BUILT } from "./rules/rule-views.ts";
import { inFloat } from "./ruleset/in-float.ts";
import type { RulesDoor } from "./ruleset/rules-door.ts";
import { rulesetSurface } from "./ruleset/ruleset-view.tsx";
import { linesSeam } from "./seam/lines-seam.ts";
import type { FirstRead, Shell } from "./seam/lines-seam.ts";
import type { RunBook } from "./seam/runs.ts";
import type { TalkDoor } from "./hosted/talk-door.ts";
import { type Bodies, LinesFrame, SettingsRows } from "./shell/frame.tsx";
import { recordHere } from "./shell/record-here.ts";
import type { Here } from "./shell/rail-foot.tsx";
import type { SettingsPages } from "./shell/settings-pages.ts";
import type { Looking } from "./who.ts";

/** Lines' look, in the system's light or dark, on a page with no workbench to pick it. */
export function inLook(): void {
  document.documentElement.dataset["look"] = defaults.look;
  document.documentElement.dataset["mode"] = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** The wait for the first read of rules kept on a server, or null where the page shows what it was built with. */
const firstReadOf = (door: RulesDoor): FirstRead | null => {
  const { everRead } = door;
  if (!everRead) return null;
  const onStage = (p: Pointer) => {
    const at = recordHere(location);
    return at !== null && at.app === p.app && at.type === p.type && at.id === p.id;
  };
  return { read: () => everRead(), tried: async () => (await door.settled?.(), door.rulesNow() !== null), onStage };
};

/** The seam over Rules. `where` is what a float says of a rule read live, or null for a page that shows the rules it was built with. */
export const seamOver = (door: RulesDoor, owner: string, where: string | null, shell?: Shell, runs?: RunBook, talk?: TalkDoor) => {
  const first = firstReadOf(door);
  return linesSeam({
    owner,
    ...(first ? { first } : {}),
    ...(talk ? { talk } : {}),
    ...(shell ? { shell } : {}),
    ...(runs ? { runs } : {}),
    find: (things, typed) => findIn(prepare(things), typed),
    rules() {
      const now = door.rulesNow();
      if (!now) return null;
      const { rules, items, yeses, brief, elsewhere } = now;
      // A member's page reads what it was built with, whenever it reads: the time is the build's, and never now.
      const readAt = where === null ? null : now.readAt;
      return { rules, yeses, readAt: readAt ?? builtAt, how: readAt === null || where === null ? AS_BUILT : where, ...(where === null ? { heads: "Rules, as the page was built" } : {}), more: inFloat(items, door.may, brief, elsewhere === true || door.readOnly), mine: door.may("sign") };
    },
  });
};

const placesSaying = (unread: string | null): MountPlace[] => [
  // Needs you says only "Nothing needs you right now.", Nate's words on wb-needs-you-words, Dec 9, through door 12, taken at
  // 0.6.4: checked is null, so the base leaves out "I checked". browser/needs-you.spec.ts.
  { id: "brief", name: "Needs you", find: "Needs you, the Brief", layout: "brief", rail: "home", scope: "Lines", back: "the Brief", brief: { checked: null, stale: unread } },
  // Every rule, in sections, with New rule in it. Nate passed it in the lab, Dec 9.
  { id: "rules", name: "Rules", layout: "canvas", scope: "Every rule", back: "Rules", surface: "rules" },
];

/**
 * Lines' runs, on the signed-in page: the Run layout lists them, and the rail's Current work lists each run going, which opens the Run
 * layout. Planning's shell order, Part 3: "Current work in the rail lists runs going."
 */
const RUNS: MountPlace = { id: "runs", name: "Runs", layout: "run", scope: "Lines' runs", back: "Runs", find: "Runs: races, Briefs, drafts and yeses" };
export const placesWith = (going: readonly { id: string; title: string | { text: string } }[], unread: string | null = null): MountPlace[] => [
  ...placesSaying(unread),
  RUNS,
  ...going.map((r) => ({ id: `going:${r.id}`, name: (typeof r.title === "string" ? r.title : r.title.text).replace(/\.$/, ""), layout: "run" as const, rail: "current" as const, back: "Runs" })),
];

/** The mount, with the runs going read from the book as they change. */
/** Who a comment may name, read when it comes and again each time the page is looked at, so a slow first answer is never final. */
type PeopleSource = () => Promise<readonly Person[]>;

/** What Needs you could not read just now, in words, or null: the Brief says it in the open. */
type Unread = { says(): string | null; listen(heard: () => void): () => void };
const ALL_READ: Unread = { says: () => null, listen: () => () => {} };

/** What the rail's foot and Settings show: who is here, and Settings' own pages, where there are any. */
export type ForShell = { here: Here; pages?: SettingsPages | undefined; bodies?: Bodies | undefined; /** Whether a card is for someone who asks to join, by its id: its Open it is People. */ asksToJoin?: ((card: string) => boolean) | undefined };

/**
 * The person's settings, kept by this page in place of the mount, through the mount's own `settings`, so the menu at the rail's foot and the
 * base's Settings read and write the same ones. Kept where the mount kept them, under the same key, so no one's picks are lost. The page
 * that keeps them puts them on the page itself, as the mount does.
 */
const IDS = looks.map((l) => l.id);
const FIRST: Settings = { ...defaultSettings, ...defaults };
function useOwnSettings(store: KeyStore, user: string) {
  const [kept] = useState(() => settingsStore(appStore(store, "lines"), IDS, FIRST));
  const [value, setValue] = useState(() => kept.read(user));
  const dark = useSystemDark();
  useEffect(() => {
    const html = document.documentElement;
    html.dataset["look"] = value.look;
    html.dataset["mode"] = modeShown(value.mode, dark);
    html.dataset["spacing"] = value.spacing;
  }, [value, dark]);
  const onChange = (next: Partial<Settings>) => {
    const all = { ...value, ...next };
    kept.write(user, all);
    setValue(all);
  };
  return { value, onChange };
}

function Mounted({ door, runs, people: peopleOf, shell, unread = ALL_READ, ...props }: Omit<ComponentProps<typeof AppMount>, "places" | "people" | "settings" | "bench"> & { door: RulesDoor; runs?: RunBook | undefined; people?: PeopleSource | undefined; shell: ForShell; unread?: Unread | undefined }) {
  const notRead = useSyncExternalStore(unread.listen, unread.says);
  const settings = useOwnSettings(props.store ?? localStorage, props.me.id);
  const [going, setGoing] = useState(() => runs?.going() ?? []);
  const [people, setPeople] = useState<readonly Person[] | undefined>(undefined);
  useEffect(() => {
    if (!peopleOf) return;
    let live = true;
    const read = () => void peopleOf().then((p) => live && p.length > 0 && setPeople(p), () => {});
    read();
    addEventListener("focus", read);
    return () => {
      live = false;
      removeEventListener("focus", read);
    };
  }, [peopleOf]);
  useEffect(() => {
    if (!runs) return;
    const stop = runs.watch(() => setGoing(runs.going()));
    void runs.refresh();
    return stop;
  }, [runs]);
  const { here, pages, bodies = {}, asksToJoin } = shell;
  const bench = {
    frame: (parts: MountParts) => <LinesFrame parts={parts} rules={door} runs={runs} asksToJoin={asksToJoin} here={here} pages={pages ?? null} bodies={bodies} mode={settings.value.mode} onMode={(mode) => settings.onChange({ mode })} />,
    ...(pages ? { settings: () => <SettingsRows pages={pages} waiting={here.waiting} /> } : {}),
  };
  return <AppMount {...props} {...(people ? { people } : {})} settings={settings} bench={bench} places={runs ? placesWith(going, notRead) : placesSaying(notRead)} />;
}

type Chat = ComponentProps<typeof AppMount>["chat"];
/** `chat` is the dock's chat: false where no agent answers, or its own words. Door 17, opened at 0.6.6. */
/** `store`: where the base keeps what a person keeps, when it is not this browser alone: shell Part 5, on the signed-in page. */
export function mountWorkbench({ door, seam, plug, me, chat, runs, store, unread, people, shell }: { door: RulesDoor; seam: ReturnType<typeof seamOver>; plug: ComponentProps<typeof AppMount>["plug"]; me: Looking; chat?: Chat; runs?: RunBook; store?: KeyStore; unread?: Unread; /** Who a comment may name: People's, shell Part 6, read after the page is up, never waited on. */ people?: PeopleSource; /** Who is here, for the rail's foot, and Settings' own pages. */ shell: ForShell }): void {
  // What another window or program changed is read when this page is looked at again.
  addEventListener("focus", () => void door.refresh());
  addEventListener("storage", () => door.draftsElsewhere());
  if (runs) addEventListener("focus", () => void runs.refresh());

  const surfaces = { rules: rulesetSurface(door, shell.pages ?? null) };
  // The base's door for a planted failure, by 0.5.0's note: ?break=stage, pane, float, dock, or surface makes that region
  // throw until its Try again. Only in development, where the kit's browser checks run. A person never meets it.
  const plant = import.meta.env.DEV ? plantFromUrl() : undefined;
  const root = document.getElementById("root");
  if (!root) throw new Error("The workbench page has no root element.");
  const page = (
    <StrictMode>
      <ShellPage>
        <Mounted door={door} app={{ id: "lines", name: "Lines", scope: project ? `${project}'s issues` : "Decision rules", mark: { image: MARK } }} me={me} seam={seam} plug={plug} agent="eve" chat={chat} surfaces={surfaces} looks={looks} defaults={defaults} plant={plant} runs={runs} shell={shell} unread={unread} {...(store ? { store } : {})} {...(people ? { people } : {})} />
      </ShellPage>
    </StrictMode>
  );
  drawnIn([WORDS, FIGURES], () => createRoot(root).render(page));
}
