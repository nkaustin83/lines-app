// Lines' seam: the engine the base's mount talks to, through the Seam door. It reads the rules Rules shows, for a rule's
// float. On the signed-in page it also tells what waits on the owner, and At a glance's figures, by Nate's shell order of Dec 16,
// handed in as `shell`, from what Lines keeps. Otherwise it says so truthfully: there is nothing to find, and there is no talk. No
// demo data, and nothing made up.
//
// It does nothing yet. A rule is accepted in Rules, by Nate's press of Convert: ruleset/convert.ts, by Nate's pick on planning's
// card, Dec 9, "Yes, one press accepts it". Still, only Nate accepts: rule 11, so each act and decide asks mayAccept first.
import type { Act, Actor, Channel, EntityView, Feed, Found, Glance, Heard, HistoryEntry, Outcome, Output, Pointer, Proposal, Run, Search } from "@wxbase/contracts";
import type { Yes } from "@eve-lines/shapes";
import type { MountSeam } from "@wxbase/shell";

import type { ReadRule } from "../rules/read-rules.ts";
import { type More, notReadView, ofRules, ruleViews } from "../rules/rule-views.ts";
import type { feedOf, glanceOf, needViews, ShellNow } from "./needs.ts";
import { mayAccept } from "./only-owner.ts";
import type { TalkDoor } from "../hosted/talk-door.ts";
import type { RunBook } from "./runs.ts";
import { type Drafted, findRules, historyAbout, type Matcher, trailOf } from "./trail.ts";

/** The rules on the page, and how the floats read them. None: Rules is empty. */
export type RulesRead = { rules: readonly ReadRule[]; readAt: string; more?: More; how?: string; /** What Find heads them with, where that is not "Rules" alone. */ heads?: string; /** The owner's yeses, oldest first: the trail, and who signed. */ yeses?: readonly Yes[]; /** The owner reads them. To anyone else, what only the owner may do names the owner. */ mine: boolean };
type Options = {
  owner: string | undefined;
  /** Null while they are not known: `first` is the wait for them. */
  rules?: () => RulesRead | null;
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
  /**
   * The base's matcher, findIn over prepare, for Find: shell Part 4. Handed in by the page, since node's tests load the base's code
   * another way, base-at-run.ts. Without it, Find finds nothing here, truthfully.
   */
  find?: Matcher;
  /**
   * Each rule's comments, shell Part 6: post, talk, seen, heard and landed, through the server. Handed in by the signed-in page alone.
   * Without it there is no talk, truthfully.
   */
  talk?: TalkDoor;
  /**
   * Where the rules come from a server, nothing is said of one before they have been read: what the page was built with may be old, and a
   * line it holds may no longer be signed. Left out where the page shows the rules it was built with, and says so.
   */
  first?: FirstRead;
};
/** The wait for the first read of rules that are kept on a server. */
export type FirstRead = {
  /** Ends with the read under way, and says whether they have been read. */
  tried(): Promise<boolean>;
  /** Ends once they have been read, however many tries that takes. */
  read(): Promise<void>;
  /** Whether this is what the page on the stage is about. */
  onStage(p: Pointer): boolean;
};
export type Shell = { read: () => Promise<ShellNow>; feed: typeof feedOf; glance: typeof glanceOf; views: typeof needViews };

export function linesSeam({ owner, rules, now = () => new Date().toISOString(), shell, runs, find, talk, first }: Options): MountSeam {
  const isRule = (p: Pointer) => p.app === "lines" && p.type === "rule";
  const none = (what: string) => Promise.reject(new Error(`Lines has no ${what} yet.`));
  /** The rules, or null while they are not known. With none given, there are none, and that is known. */
  const read = (): RulesRead | null => (rules ? rules() : { rules: [], readAt: now(), mine: false });
  /**
   * The rules, once they are known, or null where they could not be read: the one way to them for whatever asks the seam. The page on the
   * stage says itself that they are being read, or could not be, and is drawn once they are. For a float the base asks once and keeps what it
   * is told, so a float is told that they could not be read.
   */
  const readFor = async (p?: Pointer): Promise<RulesRead | null> => {
    if (first && !read()) await (p && first.onStage(p) ? first.read() : first.tried());
    return read();
  };
  // eve's drafts on this page, for the trail. A draft is never committed, so only this page knows of one.
  const drafted = (): Drafted[] => (runs?.steps() ?? []).flatMap((s) => (s.drafted ? [{ run: s.id, at: s.at, ...s.drafted }] : []));

  return {
    // Rules, read only: the list, each rule, and each option. Lines reads nothing else yet.
    resolve: async (ref: Pointer): Promise<EntityView> => {
      const got = ofRules(ref) ? await readFor(ref) : null;
      if (ofRules(ref) && !got) return notReadView(ref, now());
      const found = (got && ruleViews(got.rules, got.readAt, got.more, got.how)(ref)) ?? (shell ? shell.views(await shell.read())(ref) : null);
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
    // The base asks once as Runs opens, and says "No runs yet." of an empty list. So the list is given once it is known: until then the page
    // says that the runs are being read, or could not be, in its own words: shell/frame.tsx.
    runs: async (): Promise<Run[]> => (await runs?.known(), runs?.runs() ?? []),
    outputs: async (id: string): Promise<Output[]> => runs?.outputs(id) ?? [],
    // Needs you tells the truth: what waits on the owner. With nothing, no card, and the Brief's own words stay.
    feed: async (): Promise<Feed> => (shell ? shell.feed(await shell.read()) : { app: "lines", asOf: now(), cards: [] }),
    glance: async (): Promise<Glance[]> => (shell ? shell.glance(await shell.read()) : []),
    // The trail, newest last: a rule's commits, each the owner's yes, with its time and who, and eve's drafts here. Given a rule, only
    // its own. No line carries an act, so the base shows no Undo by it: Undo stays a press in Rules.
    history: async (about?: Pointer): Promise<HistoryEntry[]> => {
      const got = about && ofRules(about) ? await readFor(about) : read();
      return historyAbout(trailOf(got?.yeses ?? [], got?.mine === true, drafted(), (id) => got?.more?.(id)?.asked === true), about);
    },
    resume: async (): Promise<Outcome> => ({ outcome: "refused", why: "Lines has no run to pick up. Nothing changed." }),
    undo: async (): Promise<Outcome> => ({ outcome: "refused", why: "Lines has nothing to take back yet. Nothing changed." }),
    // Find: rules by name, question and signer. Who asks may see every rule the page shows, so nothing is held back by who. Rules that could
    // not be read are not rules that were not found, so it fails, and the base says that Lines could not be searched.
    search: async (ask: Search, signal?: AbortSignal): Promise<Found> => {
      const got = await readFor();
      if (signal?.aborted) throw new DOMException("A newer search replaced this one.", "AbortError");
      if (!got) throw new Error("Lines could not read the rules just now.");
      return find ? findRules(ask, got.rules, got.yeses ?? [], find, got.heads) : { kinds: [], hits: [] };
    },
    // Each rule's channel, read by anyone signed in, said by people alone: shell Part 6. Nothing else has talk here.
    ...(talk ? { channels: isRule } : {}),
    post: async (p) => (talk && p.caller.who.kind === "person" ? talk.post(p, p.caller.who.id) : { posted: false, why: "Lines keeps no talk here. Nothing was said." }),
    talk: async (on: Pointer, who?: Actor): Promise<Channel> => (talk && isRule(on) && who?.kind === "person" ? talk.channel(on.id, who.id) : { on: { ...on, label: on.id }, gone: false, lines: [], seen: null }),
    seen: async (on: Pointer, _who: Actor, at: string) => (talk && isRule(on) ? talk.seen(on.id, at) : undefined),
    heard: async (who?: Actor): Promise<Heard> => (talk && who?.kind === "person" ? talk.heard(who.id) : { talk: [], named: [], threads: [] }),
    landed: (_who, tell) => (talk ? talk.landed(tell) : () => {}),
  };
}
