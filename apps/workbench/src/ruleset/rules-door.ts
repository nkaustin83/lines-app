// The workbench's Rules, for its owner: the rules in their Lines folder, read live once they grant it, and the rules as the page
// was built until then; the drafts kept on this device; and Convert, which writes to that folder. A visitor's is read-only-door.ts.
import type { Rule, Yes } from "@eve-lines/shapes";
import type { Actor } from "@wxbase/contracts";

import { emptyRule } from "../drafts/rule-draft.ts";
import type { ReadRule } from "../rules/read-rules.ts";
import type { FolderDoor } from "./browser-folder.ts";
import { changer } from "./change.ts";
import { converter, needsOf } from "./convert.ts";
import { formOf, keptDrafts, labelsOf } from "./drafts.ts";
import type { Dir } from "./folder.ts";
import { leftIn } from "./left.ts";
import { liveWatch, raceWaitsUntil } from "./live.ts";
import { moveOldDrafts } from "./move-drafts.ts";
import { asLabels, type Host, type OpenPull, type Place } from "./place.ts";
import type { RaceDoor } from "./race.ts";
import type { Inbox, Outbox } from "../hosted/hosted-place.ts";
import { type Read, readRuleset, rulesOf } from "./read.ts";
import { localTime, withAdded } from "./times.ts";
import { type BriefAt, isBlank, type Labels, type Lists, noLabels, runAt, type RulesetItem } from "./ruleset.ts";
import { mayAccept } from "../seam/only-owner.ts";
import { Refused } from "./place.ts";
import type { Ruleset, RulesetDoor } from "./ruleset-view.tsx";
import { typeOf } from "./types.ts";

type Given = { built: Read; me: Actor & { id: string }; owner: string; /** Every form the owner is known by, when more than `owner`: C12 break 7. */ owners?: readonly string[]; store: Pick<Storage, "getItem" | "setItem">; drafter: string; /** A folder to pick, and where its rules are, or why it is not one. */ folder?: FolderDoor; placeOf?: (dir: Dir) => Promise<Place | string>; /** Or a place that is open already. */ host?: Host; /** Reopen shows on a rule's row. In the lab first: the workbench takes it once Nate has seen it there. */ reopens?: boolean; /** The owner's drafts sent by others. */ inbox?: Inbox; /** Where one who is not the owner sends a draft. */ outbox?: Outbox; /** Waits, between two looks for an update. */ wait?: (ms: number) => Promise<void> };
/** What the floats read: every rule on the page, its labels, and whether it is committed. */
export type RulesNow = { rules: ReadRule[]; items: readonly RulesetItem[]; live: boolean; /** What the Brief runs. */ brief: BriefAt; /** The owner's yeses, oldest first, as last read. */ yeses: readonly Yes[] };
export type RulesDoor = RulesetDoor & { rulesNow(): RulesNow; refresh(): Promise<void>; draftsElsewhere(): void };

// One he converted, whose folder is gone, is in no rule file: it shows only once the folder is open.
const AS_BUILT = "These are your rules as this page was started, and one you converted may not be here.";

export function rulesDoor({ built, me, owner, owners, store, drafter, folder, placeOf, host, reopens = false, inbox, outbox, wait }: Given): RulesDoor {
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
  let read = built;
  let place: Place | null = host?.place ?? null;
  // The folder picked before, waiting on a press to be read again.
  let waiting: Dir | null = null;
  let trouble: string | null = null;
  const ears = new Set<() => void>();

  const folderNow = (): Ruleset["folder"] => {
    if (host) return host.line(trouble);
    if (!folder?.can) return { says: `${AS_BUILT} Choosing your Lines folder works in Chrome and Edge, and not in this browser, so here they can be read, and not changed.`, press: null };
    if (place) return trouble ? { says: trouble, press: "Read it again" } : null;
    return { says: trouble ?? `${AS_BUILT} ${waiting ? "Open your Lines folder" : "Pick your Lines folder, the one with rules in it,"} to read them as they are now, and to convert.`, press: waiting ? "Open my Lines folder" : "Pick my Lines folder" };
  };
  const draftItems = (): RulesetItem[] => drafts.list().map((d) => ({ key: d.key, rule: d.rule, labels: d.labels, state: "draft", uncommitted: false, waiting: false, off: false, converted: false, noDelete: false, madeUp: false, needs: needsOf(d.rule, d.labels), advice: d.advice, sentAt: d.sentAt }));
  // Sent by others, for the owner: each opens as a draft of the owner's own, and goes from the server as it does.
  const sentItems = (): RulesetItem[] =>
    (inbox?.list() ?? []).map((s) => {
      const rule = formOf(s.rule, `${s.by}, sent to the owner`);
      const labels = labelsOf(s.labels);
      return { key: `sent:${s.id}`, rule, labels, state: "draft", uncommitted: false, waiting: false, off: false, converted: false, noDelete: false, madeUp: false, needs: needsOf(rule, labels), sentBy: s.by };
    });
  const sentOf = (k: string) => (k.startsWith("sent:") ? sentItems().find((i) => i.key === k) : undefined);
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
  let reads = 0;
  const build = (): Ruleset => ({ items: items(), lists: withAdded(read.lists, added()), problems: read.problems, folder: folderNow(), briefOf: read.briefOf ?? null, updating: live.updating(), merges: place?.waits?.() ?? false, reading: reads > 0 });
  let now = build();
  const changed = () => {
    now = build();
    for (const e of ears) e();
  };
  drafts.listen(changed);
  inbox?.listen(changed);
  void inbox?.refresh();
  /** A sent draft, taken as the owner's own: a draft on this device, and gone from the server. */
  const takeIn = (s: RulesetItem): string => {
    const k = door.start(s.rule, s.labels);
    void inbox?.take(s.key.slice("sent:".length));
    return k;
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
      const { files, answers, behind, pulls: open } = await from.read();
      read = await readRuleset(files, answers, owners ?? owner);
      pulls = open ?? [];
      live.read(behind, yesAt, from.waits?.() ?? false);
      dropMerged();
      trouble = null;
    } catch (e) {
      trouble = host ? `${e instanceof Error && e.message ? e.message : "Your rules could not be read."} These are your rules as last read.` : `Your Lines folder could not be read, so these are your rules as last read${e instanceof Error && e.message ? `: ${e.message}` : "."}`;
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
      host.listen?.(changed);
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
      const r = read.rules.find((x) => x.folder === rule.id);
      if (!r) return null;
      if (!("rule" in r)) return `${r.file}: ${r.problem}`;
      // The same words, already there and not accepted, or a draft from his own Undo: nothing is lost.
      const ruling = read.rulings[r.folder];
      const free = !ruling?.accepted && (ruling?.takenBack || words(r.rule) === words(rule));
      return free ? null : JSON.stringify(r.rule);
    },
    async write(draft, at) {
      if (!place) throw new Error("your Lines folder is not open");
      const says = await place.convert(draft, at);
      live.pressed(draft.rule.id);
      await refresh();
      return says;
    },
    now: () => localTime(),
  });

  const CLOSED = "That writes to your Lines folder, and it is not open. Press it again to pick it, the one with rules in it. Nothing changed.";
  const change = changer({
    owner,
    find: (k) => items().find((i) => i.key === k),
    async write({ key: k, rule, labels, state }, what, at) {
      const { id } = rule;
      if (k.startsWith("rule:")) {
        if (!place) throw new Error("your Lines folder is not open");
        try {
          const says = await place.press({ id, state, words: read.rulings[id]?.words ?? null, rule }, what, at);
          live.pressed(id);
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
      return `${id || "The draft"} is deleted. A copy of its words stays on this device.`;
    },
    now: () => localTime(),
  });

  const door: RulesDoor = {
    now: () => now,
    listen: (e) => {
      ears.add(e);
      return () => void ears.delete(e);
    },
    readOnly: false,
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
      if (got.outcome === "done") live.pressed(a[0].rule);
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
              return { outcome: "done" as const, says };
            } catch (e) {
              return { outcome: "refused" as const, why: e instanceof Refused ? `${e.message.replace(/ Nothing changed\.$/, "")} Nothing changed.` : `It could not be written${e instanceof Error && e.message ? `: ${e.message}` : ""}. Look in Rules before you press again.` };
            } finally {
              await refresh();
            }
          },
        }
      : {}),
    edit(k) {
      const sent = sentOf(k);
      if (sent) return takeIn(sent);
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
    async convert(k) {
      const sent = sentOf(k);
      if (sent) return door.convert(takeIn(sent));
      const d: { rule: Rule; labels: Labels } | undefined = drafts.list().find((x) => x.key === k) ?? inRules().find((x) => x.key === k);
      if (!d) return { outcome: "refused", why: "That draft is gone. Nothing changed." };
      if (!place && !(await openFolder())) return { outcome: "refused", why: trouble ?? "Convert writes to your Lines folder, and it is not open. Press Convert again to pick it, the one with rules in it. Nothing changed." };
      const got = await convert({ rule: d.rule, labels: d.labels }, me);
      if (got.outcome === "done") {
        if (place?.waits?.()) keepPulled([...pulled(), k]);
        else drafts.remove(k);
      }
      return got;
    },
    async change(k, what, yes) {
      const sent = sentOf(k);
      if (sent && what === "delete") {
        const name = sent.rule.id || "This draft";
        if (!yes) return { outcome: "asks", says: `Delete ${name}, sent by ${sent.sentBy}? It goes from your Rules. Their own copy stays with them.` };
        return (await inbox?.take(k.slice("sent:".length))) ? { outcome: "done", says: `${name} is gone from your Rules. ${sent.sentBy}'s own copy stays with them.` } : { outcome: "refused", why: "This Lines did not answer, so nothing changed. Try again." };
      }
      if (k.startsWith("rule:")) {
        if (!place && !(await openFolder().catch(() => false))) return { outcome: "refused", why: trouble ?? CLOSED };
        await refresh();
      }
      return change(k, what, yes, me);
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
      const items = inRules();
      return { live: place !== null, items, brief: read.briefOf ?? null, yeses: read.yeses ?? [], rules: read.rules.map((r) => ("rule" in r ? { ...r, rule: items.find((i) => i.key === `rule:${r.folder}`)?.rule ?? r.rule } : r)) };
    },
    refresh: () => Promise.all([refresh(), inbox?.refresh()]).then(() => undefined),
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
  return door;
}
