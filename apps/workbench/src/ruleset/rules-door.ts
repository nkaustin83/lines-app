// The workbench's Rules, for its owner: the rules in their Lines folder, read live once they grant it, and the rules as the page
// was built until then; the drafts kept on this device; and Convert, which writes to that folder. A visitor's is read-only-door.ts.
import { NOT_THERE } from "./asks.ts";
import type { Elsewhere } from "./elsewhere.ts";
import type { Rule, Yes } from "@eve-lines/shapes";
import type { Actor } from "@wxbase/contracts";

import { emptyRule } from "../drafts/rule-draft.ts";
import type { ReadRule } from "../rules/read-rules.ts";
import type { FolderDoor } from "./browser-folder.ts";
import { changer } from "./change.ts";
import { type Converted, converter, needsOf } from "./convert.ts";
import type { LapListener, Teller } from "./convert-lap.ts";
import { keptDrafts } from "./drafts.ts";
import type { Dir } from "./folder.ts";
import { leftIn } from "./left.ts";
import { liveWatch, raceWaitsUntil } from "./live.ts";
import { mayOf, type Standing } from "./may.ts";
import { moveOldDrafts } from "./move-drafts.ts";
import { asLabels, type Host, type OpenPull, type Place, type Went } from "./place.ts";
import { ends, type RaceDoor } from "./race.ts";
import type { Inbox, Outbox } from "../hosted/hosted-place.ts";
import { nothingRead, type Read, readRuleset, rulesOf } from "./read.ts";
import { localTime, withAdded } from "./times.ts";
import { type BriefAt, isBlank, type Labels, type Lists, noLabels, runAt, type RulesetItem } from "./ruleset.ts";
import { mayAccept } from "../seam/only-owner.ts";
import { Refused } from "./place.ts";
import type { Ruleset, RulesetDoor } from "./ruleset-view.tsx";
import { takesIn, type TakenIn, wordsSent } from "./take-in.ts";
import { typeOf } from "./types.ts";

type Given = { /** What the page was built with, for a page that reads no server. Where one keeps the rules, the door has none of them until it has read them, so nothing on the page can say what the build says. */ built?: Read; me: Actor & { id: string }; owner: string; /** Every form the owner is known by, when more than `owner`: C12 break 7. */ owners?: readonly string[]; store: Pick<Storage, "getItem" | "setItem">; drafter: string; /** A folder to pick, and where its rules are, or why it is not one. */ folder?: FolderDoor; placeOf?: (dir: Dir) => Promise<Place | string>; /** Or a place that is open already. */ host?: Host; /** Reopen shows on a rule's row. In the lab first: the workbench takes it once Nate has seen it there. */ reopens?: boolean; /** The owner's drafts sent by others. */ inbox?: Inbox; /** Where one who is not the owner sends a draft. */ outbox?: Outbox; /** Who the server says this person is here. With none said, the owner is known by name, and anyone else only reads. */ standing?: Standing; /** The rules that have a race to read, and the way to hear of one more. */ raced?: { rules(): readonly string[]; watch(f: () => void): unknown }; /** Waits, between two looks for an update. */ wait?: (ms: number) => Promise<void> };
/** What the floats read: every rule on the page, its labels, and whether it is committed. */
export type RulesNow = { rules: ReadRule[]; items: readonly RulesetItem[]; /** When they were last read from where they are kept, or null where they are as the page was built. */ readAt: string | null; /** What the Brief runs. */ brief: BriefAt; /** The rules are in a repo this Lines does not run. */ elsewhere?: boolean; /** The owner's yeses, oldest first, as last read. */ yeses: readonly Yes[] };
export type RulesDoor = RulesetDoor & { /** Null until rules kept on a server have been read once. Every reader answers for that: it says so, or waits. */ rulesNow(): RulesNow | null; refresh(): Promise<void>; /** Ends with the read under way, and says whether the rules could be read. */ settled?(): Promise<boolean>; /** Ends once the rules have been read for the first time, however many tries that takes. */ everRead?(): Promise<void>; draftsElsewhere(): void };

// One he converted, whose folder is gone, is in no rule file: it shows only once the folder is open.
const AS_BUILT = "These are your rules as this page was started, and one you converted may not be here.";

/** Said after why, where the rules come from a server and have not been read once. What the page was built with may be old, so it is not shown in their place. */
const NEVER_READ = "Lines could not read your rules. None of them shows here yet.";

/** Why Convert stopped before it wrote anything: the read it starts with failed. A refusal is in its own words, such as a sign-in that ended. GitHub is named only where the server names it. */
const notRead = (e: unknown, hosted: boolean): string => {
  if (e instanceof Refused) return `${e.message} Nothing changed.`;
  const what = !hosted ? "Your Lines folder could not be read just now." : e instanceof Error && e.message.startsWith("This Lines did not answer") ? "This Lines did not answer just now." : e instanceof Error && e.message.startsWith("GitHub") ? "GitHub could not be read just now." : "Your rules could not be read just now.";
  return `${what} Nothing changed. Press Convert again.`;
};

export function rulesDoor({ built, me, owner, owners, store, drafter, folder, placeOf, host, reopens = false, inbox, outbox, standing, raced, wait }: Given): RulesDoor {
  const key = (what: string) => `wx.lines.${what}.${me.id}`;
  const drafts = keptDrafts(store, key("ruleset-drafts"), drafter);
  moveOldDrafts(store, me.id, drafts);
  const added = (): Partial<Lists> => {
    try {
      return (JSON.parse(store.getItem(key("ruleset-lists")) ?? "{}") ?? {}) as Partial<Lists>;
    } catch {
      return {};
    }
  };
  let read = host || !built ? nothingRead() : built;
  let place: Place | null = host?.place ?? null;
  // The folder picked before, waiting on a press to be read again.
  let waiting: Dir | null = null;
  let trouble: string | null = null;
  /** Why the last read failed, or null when it did not. */
  let unread: unknown = null;
  /** When the rules were last read, or null while they never were. */
  let readAt: string | null = null;
  let told = () => {};
  const first = new Promise<void>((done) => (told = done));
  const ears = new Set<() => void>();

  const folderNow = (): Ruleset["folder"] => {
    if (host) return host.line(trouble);
    if (!folder?.can) return { says: `${AS_BUILT} Choosing your Lines folder works in Chrome and Edge, and not in this browser, so here they can be read, and not changed.`, press: null };
    if (place) return trouble ? { says: trouble, press: "Read it again" } : null;
    return { says: trouble ?? `${AS_BUILT} ${waiting ? "Open your Lines folder" : "Pick your Lines folder, the one with rules in it,"} to read them as they are now, and to convert.`, press: waiting ? "Open my Lines folder" : "Pick my Lines folder" };
  };
  const draftItems = (): RulesetItem[] => drafts.list().map((d) => ({ key: d.key, rule: d.rule, labels: d.labels, state: "draft", uncommitted: false, waiting: false, off: false, converted: false, noDelete: false, madeUp: false, needs: needsOf(d.rule, d.labels), advice: d.advice, sentAt: d.sentAt }));
  // Sent by others, for the owner: each opens as a draft of the owner's own, once the server has let it go.
  const sentItems = (): RulesetItem[] =>
    (inbox?.list() ?? []).map((s) => {
      const { rule, labels } = wordsSent(s.by, s.rule, s.labels);
      return { key: `sent:${s.id}`, rule, labels, state: "draft", uncommitted: false, waiting: false, off: false, converted: false, noDelete: false, madeUp: false, needs: needsOf(rule, labels), sentBy: s.by };
    });
  const sentOf = (k: string) => (k.startsWith("sent:") ? sentItems().find((i) => i.key === k) : undefined);
  /** The draft this row shows, and when it was sent: the server lets go of that one alone. */
  const asSent = (k: string) => ((id) => ({ id, sentAt: inbox?.list().find((s) => s.id === id)?.sentAt ?? "" }))(k.slice("sent:".length));
  const takes = inbox ? takesIn({ inbox, drafts, store, key: key("taking"), drafter, start: (rule, labels) => door.start(rule, labels) }) : null;
  // What the running Lines does not have yet, asked again until it does.
  const live = liveWatch({ seen: { read: () => { try { return JSON.parse(store.getItem(key("seen-merged")) ?? "null"); } catch { return null; } }, keep: (s) => store.setItem(key("seen-merged"), JSON.stringify(s)) }, ask: () => (host?.behind ? host.behind() : Promise.resolve(null)), changed: () => changed(), ...(wait ? { wait } : {}) });
  const yesAt = (id: string): number | null => {
    const last = (read.yeses ?? []).findLast((y) => y.rule === id);
    return last ? Date.parse(last.at) : null;
  };
  const inRules = (): RulesetItem[] => rulesOf(read, owner).map((i) => ({ ...i, fileLine: reopens && i.fileLine, ...(i.state === "draft" ? { needs: needsOf(i.rule, i.labels) } : {}), live: live.of(i.rule.id) }));
  // A draft in the folder being written again here shows once: the one being written.
  const items = (): RulesetItem[] => {
    const mine = draftItems();
    const all = [...sentItems(), ...mine, ...inRules().filter((i) => i.state !== "draft" || !mine.some((d) => d.rule.id === i.rule.id))];
    return pulls.length ? all.map((i) => ({ ...i, pull: pulls.find((p) => p.rule !== null && p.rule === i.rule.id) })) : all;
  };
  // The yeses that wait in a pull request, as GitHub last said.
  let pulls: readonly OpenPull[] = [];
  // Set where the rules are in a repo that is not this Lines' own: nothing here runs them, and no deploy carries them.
  let elsewhere: Elsewhere | null = null;
  let reads = 0;
  const build = (): Ruleset => ({ items: items(), lists: withAdded(read.lists, added()), problems: read.problems, folder: folderNow(), briefOf: read.briefOf ?? null, updating: live.updating(), merges: place?.waits?.() ?? false, reading: reads > 0, waits: !host || readAt !== null ? null : reads > 0 || unread === null ? "reading" : "unread", elsewhere });
  let now = build();
  const changed = () => {
    now = build();
    for (const e of ears) e();
    follow();
  };
  // Each Convert whose lap is still on its way to the flag: one for each rule, the newest. Where a commit goes to a deploy, its row's
  // "is live" is the one truth: the running build holds the rule. So the lap ends on that, and on the deploy's own watch with it.
  const laps = new Map<string, { went: Went; lap: Teller; /** GitHub has listed its pull request. */ seen: boolean; /** The branch held it accepted before this one. */ was: boolean }>();
  /** Another press on a rule: its row says what that one did, and a lap of it is over. */
  const letGo = (id: string) => {
    const l = laps.get(id);
    laps.delete(id);
    l?.lap.over();
  };
  const inForce = (id: string) => inRules().some((i) => i.rule.id === id && i.state !== "draft" && i.state !== "gone");
  /** Another build came up, so what it holds is asked at once, and not at the row's next turn. Only then: never from the answer itself. */
  const cameUp = () => {
    changed();
    if ([...laps].some(([id, l]) => l.went.via === "commit" && live.of(id)?.at === "updating" && host?.deploy?.(l.went.at) !== "waits")) void live.look();
  };
  const follow = () => {
    for (const [id, l] of [...laps]) {
      if (l.went.via === "pr") {
        // Merged, or closed: GitHub lists it no more, or the branch holds the rule accepted. Then the row's own words take over.
        const listed = pulls.some((p) => p.url === l.went.url);
        if ((l.seen && !listed) || (!l.was && inForce(id))) letGo(id);
        else l.seen ||= listed;
        continue;
      }
      const [row, deploy] = [live.of(id)?.at, host?.deploy?.(l.went.at) ?? "unknown"];
      const there = row ? row === "live" && deploy !== "waits" : deploy === "live";
      if (!there && !(row ? row === "slow" : deploy === "slow")) continue;
      laps.delete(id);
      if (!there) l.lap.stop("Not live yet. Look on Vercel.");
      else {
        l.lap.end();
        host?.landed?.(l.went.at);
      }
    }
  };
  drafts.listen(changed);
  /** A sent draft, taken as the owner's own: gone from the server, and then a draft on this device. */
  const takeIn = async (k: string): Promise<TakenIn> => {
    const s = sentOf(k);
    return s && takes ? takes.take({ ...asSent(k), rule: s.rule, labels: s.labels }) : { why: NOT_THERE };
  };

  // Reads the folder as it is now. One read at a time, and each starts after the one before it ends, so what is read after
  // a write holds what was written.
  let reading: Promise<void> = Promise.resolve();
  // The drafts here whose yes waits in a pull request. Each is kept, since one may be closed and never merged; and once the branch holds
  // that rule accepted, word for word, it goes, or the rule would stand twice. One written on since then stays.
  const pulled = (): string[] => {
    try {
      const v: unknown = JSON.parse(store.getItem(key("pulled-drafts")) ?? "[]");
      return Array.isArray(v) ? v.filter((k) => typeof k === "string") : [];
    } catch {
      return [];
    }
  };
  const keepPulled = (keys: readonly string[]) => store.setItem(key("pulled-drafts"), JSON.stringify([...new Set(keys)]));
  const dropMerged = () => {
    const waiting = pulled();
    if (!waiting.length) return;
    const merged = waiting.filter((k) => {
      const d = drafts.list().find((x) => x.key === k);
      return !d || inRules().some((i) => i.state !== "draft" && i.state !== "gone" && i.rule.id === d.rule.id && words(i.rule) === words(d.rule));
    });
    if (!merged.length) return;
    keepPulled(waiting.filter((k) => !merged.includes(k)));
    for (const k of merged) drafts.remove(k);
  };
  const readNow = async (from: Place): Promise<void> => {
    reads++;
    changed();
    try {
      const { files, answers, behind, pulls: open, elsewhere: away } = await from.read();
      elsewhere = away ?? null;
      read = await readRuleset(files, answers, owners ?? owner);
      pulls = open ?? [];
      live.read(behind, yesAt, from.waits?.() ?? false);
      dropMerged();
      trouble = null;
      unread = null;
      readAt = new Date().toISOString();
      told();
    } catch (e) {
      unread = e ?? new Error();
      const why = e instanceof Error && e.message ? ends(e.message) : null;
      trouble = host ? (readAt === null ? [why, NEVER_READ].filter(Boolean).join(" ") : `${why ?? "Your rules could not be read."} These are your rules as last read.`) : `Your Lines folder could not be read, so these are your rules as last read${e instanceof Error && e.message ? `: ${e.message}` : "."}`;
    }
    reads--;
    changed();
  };
  const refresh = (): Promise<void> => {
    if (!place) return Promise.resolve();
    const from = place;
    reading = reading.then(() => readNow(from));
    return reading;
  };
  const take = async (d: Dir): Promise<boolean> => {
    if (!placeOf) return false;
    const got = await placeOf(d).catch((e: unknown) => `That folder could not be read${e instanceof Error && e.message ? `: ${e.message}` : "."}`);
    if (typeof got === "string") {
      trouble = got;
      changed();
      return false;
    }
    place = got;
    waiting = null;
    await refresh();
    return true;
  };
  /** The folder, opened or picked in the browser's own box. It needs a press. */
  const openFolder = async (): Promise<boolean> => {
    if (place) return refresh().then(() => trouble === null);
    if (!folder) return false;
    const before = waiting;
    if (before && (await folder.ask(before)) && (await take(before))) return true;
    if (before) {
      // Not granted, or not Lines any more: the next press picks afresh.
      waiting = null;
      changed();
      return false;
    }
    const picked = await folder.pick();
    if (!picked || !(await take(picked))) return false;
    await folder.keep(picked);
    return true;
  };
  // A folder granted before, still granted, is read with no press.
  void (async () => {
    if (host) {
      host.listen?.(cameUp);
      return refresh();
    }
    const before = await folder?.kept();
    if (!folder || !before || place) return;
    if (await folder.open(before).catch(() => false)) await take(before);
    else {
      waiting = before;
      changed();
    }
  })();

  // The same words asked another way are other words, so its type counts.
  const words = (r: Pick<Rule, "question" | "options" | "form">) => JSON.stringify([typeOf(r), r.question, r.options]);
  const convert = converter({
    owner,
    async holds(rule) {
      await refresh();
      // The rules as last read may not have one that is there now, so Convert would replace it and not ask first. So it stops here.
      if (unread !== null) throw new Refused(notRead(unread, host !== undefined));
      const r = read.rules.find((x) => x.folder === rule.id);
      if (!r) return null;
      if (!("rule" in r)) return `${r.file}: ${r.problem}`;
      // The same words, already there and not accepted, or a draft from his own Undo: nothing is lost.
      const ruling = read.rulings[r.folder];
      const free = !ruling?.accepted && (ruling?.takenBack || words(r.rule) === words(rule));
      return free ? null : JSON.stringify(r.rule);
    },
    async write(draft, at, lap) {
      if (!place) throw new Error("your Lines folder is not open");
      const { id } = draft.rule;
      let went: Went | null = null;
      lap.start(2);
      const says = await place.convert(draft, at, (w) => (went = w));
      lap.end({ splits: (went as Went | null)?.splits });
      live.pressed(id);
      laps.delete(id);
      lap.start(3);
      await refresh();
      // The yes is saved all the same, and where is in what the press says. So it never reads as nothing done, and is not pressed again.
      if (unread !== null) lap.stop(`${says} Your rules could not be read back just now, so it may not show here yet. There is nothing to press again.`);
      else {
        lap.end();
        const to = went as Went | null;
        if (to && host?.deploy && (to.via === "pr" || !elsewhere)) {
          if (to.via === "pr") lap.hold(4, to.url);
          else lap.start(4, { url: to.url });
          laps.set(id, { went: to, lap, seen: false, was: inForce(id) });
          follow();
        }
      }
      return says;
    },
    now: () => localTime(),
  });

  const CLOSED = "That writes to your Lines folder, and it is not open. Press it again to pick it, the one with rules in it. Nothing changed.";
  const change = changer({
    owner,
    find: (k) => items().find((i) => i.key === k),
    own: (k) => drafts.list().some((d) => d.key === k),
    async write({ key: k, rule, labels, state, sentAt }, what, at) {
      const { id } = rule;
      if (k.startsWith("rule:")) {
        if (!place) throw new Error("your Lines folder is not open");
        try {
          const says = await place.press({ id, state, words: read.rulings[id]?.words ?? null, rule }, what, at);
          live.pressed(id);
          letGo(id);
          return says;
        } finally {
          await refresh();
        }
      }
      // A draft only on this device has no yes, so its record is the device's own: its words, and when.
      const deleted = key("deleted-drafts");
      const before = ((): unknown[] => {
        try {
          const v: unknown = JSON.parse(store.getItem(deleted) ?? "[]");
          return Array.isArray(v) ? v : [];
        } catch {
          return [];
        }
      })();
      store.setItem(deleted, JSON.stringify([...before, { rule, labels, deletedAt: at }]));
      drafts.remove(k);
      return `${id || "The draft"} is deleted. A copy of its words stays on this device.${sentAt ? " The owner keeps the copy you sent." : ""}`;
    },
    now: () => localTime(),
  });

  /** A Convert pressed at that time: before a sent draft is taken in, or a folder is opened. */
  const convertAt = async (at: number, k: string, on?: LapListener): Promise<Converted> => {
    if (k.startsWith("sent:")) {
      const got = await takeIn(k);
      if (!("key" in got)) return { outcome: "refused", why: got.why };
      return convertAt(at, got.key, on);
    }
    const d: { rule: Rule; labels: Labels } | undefined = drafts.list().find((x) => x.key === k) ?? inRules().find((x) => x.key === k);
    if (!d) return { outcome: "refused", why: "That draft is gone. Nothing changed." };
    if (!place && !(await openFolder())) return { outcome: "refused", why: trouble ?? "Convert writes to your Lines folder, and it is not open. Press Convert again to pick it, the one with rules in it. Nothing changed." };
    const got = await convert({ rule: d.rule, labels: d.labels }, me, on, at);
    if (got.outcome === "done") {
      if (place?.waits?.()) keepPulled([...pulled(), k]);
      else drafts.remove(k);
    }
    return got;
  };

  const door: RulesDoor = {
    now: () => now,
    listen: (e) => {
      ears.add(e);
      return () => void ears.delete(e);
    },
    readOnly: false,
    may: mayOf({
      standing: standing ?? (mayAccept(me, owner).ok ? "owner" : "visitor"),
      can: { label: host?.labels !== undefined, race: host?.race !== undefined, where: !outbox, send: outbox !== undefined },
      raced: (id) => raced?.rules().includes(id) ?? false,
    }),
    // What a race signs is on GitHub at once, so Rules reads it again.
    labels: host?.labels,
    race: host?.race ? { ...host.race, run: async (want, how) => {
      // What is on the branch now may be newer than this page: a pull request just merged, or a yes given elsewhere. So it is read once more
      // before anything is spent, and a race that would start into a deploy does not start.
      if (host.behind) await refresh();
      const until = raceWaitsUntil(live.updating());
      if (until !== null && Date.now() < until) return { why: "The race did not start, since an update of Lines is on its way. Nothing was called." };
      return (host.race as RaceDoor).run(want, how);
    }, sign: async (...a) => {
      const got = await (host.race as RaceDoor).sign(...a);
      if (got.outcome === "done") {
        live.pressed(a[0].rule);
        letGo(a[0].rule);
      }
      void refresh();
      return got;
    } } : undefined,
    start(rule = emptyRule(drafter), labels = noLabels(), advice) {
      const blank = isBlank({ rule, labels }) ? drafts.list().find(isBlank) : undefined;
      if (blank) {
        drafts.save({ ...blank, rule, labels, savedAt: localTime() });
        return blank.key;
      }
      const k = `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      drafts.save({ key: k, rule, labels, savedAt: localTime(), advice });
      return k;
    },
    write: (form, where) => door.start(emptyRule(drafter, form), { ...runAt(noLabels(), where, read.briefOf ?? null, withAdded(read.lists, added())), type: "label" }),
    // The owner's alone, as a yes is, though it is none: the Brief asks them about every new issue.
    ...(!outbox
      ? {
          where: async (k, to) => {
            const may = mayAccept(me, owner);
            if (!may.ok) return { outcome: "refused" as const, why: may.why };
            const i = inRules().find((x) => x.key === k);
            if (!i || i.state === "draft" || i.state === "gone") return { outcome: "refused" as const, why: "Only an accepted rule runs anywhere. Nothing changed." };
            if (!place?.where) return { outcome: "refused" as const, why: place ? `Where it runs is changed on your hosted Lines, or with lines runs ${i.rule.id} ${to}. Nothing changed.` : CLOSED };
            try {
              const says = await place.where(i.rule.id, to);
              live.pressed(i.rule.id);
              letGo(i.rule.id);
              return { outcome: "done" as const, says };
            } catch (e) {
              return { outcome: "refused" as const, why: e instanceof Refused ? `${e.message.replace(/ Nothing changed\.$/, "")} Nothing changed.` : `It could not be written${e instanceof Error && e.message ? `: ${e.message}` : ""}. Look in Rules before you press again.` };
            } finally {
              await refresh();
            }
          },
        }
      : {}),
    ...(takes ? { takeIn } : {}),
    edit(k) {
      const inFolder = inRules().find((i) => i.key === k);
      if (!inFolder) return k;
      // A rule no one has accepted yet, in rules/: the same words open as a draft here.
      const same = drafts.list().find((d) => d.rule.id === inFolder.rule.id && words(d.rule) === words(inFolder.rule));
      return same?.key ?? door.start(inFolder.rule, inFolder.labels);
    },
    save: (k, rule, labels, advice) => drafts.save({ key: k, rule, labels, savedAt: localTime(), advice }),
    remove: (k) => drafts.remove(k),
    add(list, slug) {
      const all = withAdded({ project: [], workflow: [], type: [] }, added());
      store.setItem(key("ruleset-lists"), JSON.stringify({ ...all, [list]: [...new Set([...all[list], slug])] }));
      changed();
    },
    // Three where no deploy follows: a folder, the lab, and a commit in a repo that is not this Lines' own. A pull request is held at the fourth.
    lap: { sectors: host?.deploy ? 4 : 3, now: () => (host?.deploy && (!elsewhere || place?.waits?.()) ? 4 : 3), key: key(`convert-laps.${host ? "repo" : "folder"}`) },
    convert: (k, on) => convertAt(Date.now(), k, on),
    async change(k, what, yes) {
      // Before anything is read, or a slow read would make a yes look later than it was.
      const at = Date.now();
      const sent = sentOf(k);
      if (sent && what === "delete") {
        const name = sent.rule.id || "This draft";
        if (!yes) return { outcome: "asks", says: `Delete ${name}, sent by ${sent.sentBy}? It goes from your Rules. Their own copy stays with them.` };
        const why = takes ? await takes.remove(asSent(k)) : NOT_THERE;
        return why === null ? { outcome: "done", says: `${name} is gone from your Rules. ${sent.sentBy}'s own copy stays with them.` } : { outcome: "refused", why };
      }
      if (k.startsWith("rule:")) {
        if (!place && !(await openFolder().catch(() => false))) return { outcome: "refused", why: trouble ?? CLOSED };
        await refresh();
      }
      return change(k, what, yes, me, at);
    },
    async openFolder() {
      try {
        await (host ? host.pressed() : openFolder());
      } catch (e) {
        trouble = host && e instanceof Error ? e.message : `Your Lines folder could not be opened${e instanceof Error && e.message ? `: ${e.message}` : "."}`;
        changed();
      }
    },
    left: leftIn(store, key("rules-left")),
    viewKey: key("rules-view"),
    rulesNow: () => {
      if (now.waits) return null;
      const items = inRules();
      return { readAt, items, brief: read.briefOf ?? null, elsewhere: elsewhere !== null, yeses: read.yeses ?? [], rules: read.rules.map((r) => ("rule" in r ? { ...r, rule: items.find((i) => i.key === `rule:${r.folder}`)?.rule ?? r.rule } : r)) };
    },
    refresh: () => Promise.all([refresh(), inbox?.refresh()]).then(() => undefined),
    settled: () => reading.then(() => unread === null),
    ...(host ? { everRead: () => first } : {}),
    draftsElsewhere: () => drafts.refresh(),
    ...(outbox
      ? {
          async send(k: string) {
            const d = drafts.list().find((x) => x.key === k);
            if (!d) return { outcome: "refused" as const, why: "That draft is gone. Nothing was sent." };
            const why = await outbox({ key: k, rule: d.rule, labels: asLabels(d.labels) });
            if (why) return { outcome: "refused" as const, why };
            drafts.save({ ...d, sentAt: localTime() });
            return { outcome: "done" as const, says: `${d.rule.id || "Your draft"} is sent to the owner, who may change it and convert it. Your copy stays here.` };
          },
        }
      : {}),
  };
  // One more rule with a race to read is one more press on its row. While a race goes this is heard many times a second, so only a new rule counts.
  let withRace = raced?.rules().join() ?? "";
  raced?.watch(() => {
    const now = raced.rules().join();
    if (now === withRace) return;
    withRace = now;
    changed();
  });
  // Last, since what was read may start a draft here: the words of a take whose page could not tell.
  inbox?.listen((justRead) => {
    if (justRead) takes?.settle();
    changed();
  });
  void inbox?.refresh();
  return door;
}
