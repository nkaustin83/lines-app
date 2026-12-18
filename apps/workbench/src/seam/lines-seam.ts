// Lines' seam: the engine the base's mount talks to, through the Seam door. It reads the rules Rules shows, for a rule's
// float. On the signed-in page it also tells what waits on the owner, and At a glance's figures, by Nate's shell order of Dec 16,
// handed in as `shell`, from what Lines keeps. Otherwise it says so truthfully: there is nothing to find, and there is no talk. No
// demo data, and nothing made up.
//
// It does nothing yet. A rule is accepted in Rules, by Nate's press of Convert: ruleset/convert.ts, by Nate's pick on planning's
// card, Dec 9, "Yes, one press accepts it". Still, only Nate accepts: rule 11, so each act and decide asks mayAccept first.
import type { Act, Actor, Channel, EntityView, Feed, Found, Glance, Heard, HistoryEntry, Outcome, Output, Pointer, Proposal, Run } from "@wxbase/contracts";
import type { MountSeam } from "@wxbase/shell";

import type { ReadRule } from "../rules/read-rules.ts";
import { type More, ruleViews } from "../rules/rule-views.ts";
import type { feedOf, glanceOf, needViews, ShellNow } from "./needs.ts";
import { mayAccept } from "./only-owner.ts";
import type { RunBook } from "./runs.ts";

/** The rules on the page, and how the floats read them. None: Rules is empty. */
export type RulesRead = { rules: readonly ReadRule[]; readAt: string; more?: More; how?: string };
type Options = {
  owner: string | undefined;
  rules?: () => RulesRead;
  now?: () => string;
  /**
   * What waits on the owner and what Lines keeps, read fresh when asked, and how each is shown: Nate's shell order, Dec 16, Parts 0
   * and 2. Handed in by the signed-in page alone, so the page anyone may read holds none of it: scripts/check-hosted.mjs.
   */
  shell?: Shell;
  /**
   * Lines' runs, for the Work pane, the Run layout, and Current work: races, the morning Brief, eve's drafts and the owner's yeses.
   * Planning's shell order, Part 3, in Nate's "now" order of Dec 17. Handed in by the signed-in page alone.
   */
  runs?: RunBook;
};
export type Shell = { read: () => Promise<ShellNow>; feed: typeof feedOf; glance: typeof glanceOf; views: typeof needViews };

export function linesSeam({ owner, rules, now = () => new Date().toISOString(), shell, runs }: Options): MountSeam {
  const none = (what: string) => Promise.reject(new Error(`Lines has no ${what} yet.`));
  const view = (p: Pointer) => {
    const read = rules?.() ?? { rules: [], readAt: now() };
    return ruleViews(read.rules, read.readAt, read.more, read.how)(p);
  };

  return {
    // Rules, read only: the list, each rule, and each option. Lines reads nothing else yet.
    resolve: async (ref: Pointer): Promise<EntityView> => {
      const found = view(ref) ?? (shell ? shell.views(await shell.read())(ref) : null);
      return found ?? none(`${ref.type} ${ref.id}`);
    },
    actions: async () => [],

    // Nothing on the page acts through here yet. Only Nate could: mayAccept first, before anything.
    async act(act: Act): Promise<Outcome> {
      const may = mayAccept(act.caller.who, owner);
      return { outcome: "refused", why: may.ok ? "Lines does nothing here yet. Nothing changed." : may.why };
    },

    // Lines asks no proposal of anyone yet. Still, only Nate accepts: mayAccept first.
    async decide(proposal: string, _yes: boolean, who: Actor): Promise<{ proposal: Proposal; outcome: Outcome | null }> {
      const may = mayAccept(who, owner);
      if (!may.ok) throw new Error(may.why);
      throw new Error(`Lines has no proposal ${proposal} waiting. Nothing changed.`);
    },

    // Each run's events from 0, then live; where it is; and what it made. A race's proposed lines are an output, never a proposal here:
    // signing them stays the owner's typed press on the race panel.
    events: (id, listen) => (runs ? runs.events(id, listen) : () => {}),
    run: async (id: string): Promise<Run> => runs?.run(id) ?? none(`run ${id}`),
    runs: async (): Promise<Run[]> => runs?.runs() ?? [],
    outputs: async (id: string): Promise<Output[]> => runs?.outputs(id) ?? [],
    // Needs you tells the truth: what waits on the owner. With nothing, no card, and the Brief's own words stay.
    feed: async (): Promise<Feed> => (shell ? shell.feed(await shell.read()) : { app: "lines", asOf: now(), cards: [] }),
    glance: async (): Promise<Glance[]> => (shell ? shell.glance(await shell.read()) : []),
    history: async (): Promise<HistoryEntry[]> => [],
    resume: async (): Promise<Outcome> => ({ outcome: "refused", why: "Lines has no run to pick up. Nothing changed." }),
    undo: async (): Promise<Outcome> => ({ outcome: "refused", why: "Lines has nothing to take back yet. Nothing changed." }),
    search: async (): Promise<Found> => ({ kinds: [], hits: [] }),
    post: async () => ({ posted: false, why: "Lines keeps no talk yet. Nothing was said." }),
    talk: async (on: Pointer): Promise<Channel> => ({ on: { ...on, label: on.id }, gone: false, lines: [], seen: null }),
    seen: async () => {},
    heard: async (): Promise<Heard> => ({ talk: [], named: [], threads: [] }),
    landed: () => () => {},
  };
}
