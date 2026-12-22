// Which of Settings' own pages is open on the stage: Integrations, or People. Nate's words, Dec 19: "Your Account needs to be named
// "Integrations" and moved into settings. People also needs to be moved into settings."
//
// The base's Settings is in the rail, which is too narrow for either, so a row there opens its page on the stage. The base's places are
// its own, and until 0.6.7 an app had one Canvas, door 18. So a page is a mark in the address, ?settings=people, beside the base's own, and one entry
// in the browser's history: Back leaves it, a reload keeps it, and going to any place closes it.
import { leave } from "../ruleset/leave.ts";

export type SettingsPage = "integrations" | "people";
export const PAGE = { integrations: "Integrations", people: "People" } as const;
/** How a person is told where a page is, everywhere a sentence names one. */
export const WHERE = { integrations: "Settings, Integrations", people: "Settings, People" } as const;

const PARAM = "settings";
const isPage = (v: unknown): v is SettingsPage => v === "integrations" || v === "people";

/** The little of a window this reads and writes. */
export type Where = { readonly location: { readonly href: string }; readonly history: Pick<History, "state" | "pushState" | "replaceState" | "back"> };
export type SettingsPages = {
  readonly offered: readonly SettingsPage[];
  now(): SettingsPage | null;
  listen(heard: () => void): () => void;
  open(page: SettingsPage): void;
  close(): void;
  /** Read again, as after the browser's Back. */
  read(): void;
  /** Called as the shell is drawn: a place that was gone to since the page opened closes it. */
  moved(): void;
};

type Kept = { linesSettings?: boolean } & Record<string, unknown>;
const stateOf = (w: Where): Kept => (w.history.state && typeof w.history.state === "object" ? (w.history.state as Kept) : {});
const placeIn = (href: string) => {
  const q = new URL(href).searchParams;
  return `${q.get("layout") ?? ""}:${q.get("of") ?? ""}`;
};

export function settingsPages(w: Where, offered: readonly SettingsPage[]): SettingsPages {
  const inAddress = () => {
    const at = new URL(w.location.href).searchParams.get(PARAM);
    return isPage(at) && offered.includes(at) ? at : null;
  };
  let at = inAddress();
  let place = placeIn(w.location.href);
  const ears = new Set<() => void>();
  const tell = () => {
    for (const e of ears) e();
  };
  const addressWith = (page: SettingsPage | null) => {
    const url = new URL(w.location.href);
    if (page) url.searchParams.set(PARAM, page);
    else url.searchParams.delete(PARAM);
    return url.href;
  };
  /** Takes the page out of the entry the browser is on. */
  const strike = () => {
    const { linesSettings: _, ...rest } = stateOf(w);
    w.history.replaceState(rest, "", addressWith(null));
  };
  return {
    offered,
    now: () => at,
    listen(heard) {
      ears.add(heard);
      return () => void ears.delete(heard);
    },
    open: (page) => {
      if (at === page || !offered.includes(page)) return;
      leave(() => {
        // One entry for Settings, whichever page it shows, so one Back leaves it.
        if (at) w.history.replaceState(stateOf(w), "", addressWith(page));
        else w.history.pushState({ ...stateOf(w), linesSettings: true }, "", addressWith(page));
        at = page;
        place = placeIn(w.location.href);
        tell();
      });
    },
    close: () => {
      if (!at) return;
      leave(() => {
        at = null;
        if (stateOf(w).linesSettings) w.history.back();
        else strike();
        tell();
      });
    },
    read: () => {
      const next = inAddress();
      place = placeIn(w.location.href);
      if (next === at) return;
      at = next;
      tell();
    },
    moved: () => {
      if (!at || placeIn(w.location.href) === place) return;
      // The base kept the mark as it wrote the new place's address: it is no part of that place.
      at = null;
      place = placeIn(w.location.href);
      strike();
      tell();
    },
  };
}
