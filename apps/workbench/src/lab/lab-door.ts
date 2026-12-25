// The lab's Rules: where it keeps what a person tries, and a Convert that pretends. Everything stays in this tab, so it
// survives a reload, starts over in a new tab, and never reaches Lines' rules, drafts, or answers.
import type { Rule } from "@eve-lines/shapes";

import { emptyRule, parseRuleDraft } from "../drafts/rule-draft.ts";
import type { ReadRule } from "../rules/read-rules.ts";
import { changer } from "../ruleset/change.ts";
import { converter, needsOf } from "../ruleset/convert.ts";
import { keptDrafts, labelsOf } from "../ruleset/drafts.ts";
import { leftIn } from "../ruleset/left.ts";
import { mayOf } from "../ruleset/may.ts";
import { isBlank, type Labels, type Lists, noLabels, runAt, type RulesetItem, type SignedLine } from "../ruleset/ruleset.ts";
import type { Ruleset, RulesetDoor } from "../ruleset/ruleset-view.tsx";
import { LAB_BRIEF, LAB_DRAFTS, LAB_GONE, LAB_LABELS, LAB_LISTS, LAB_RULES } from "./lab-rules.ts";

type Store = Pick<Storage, "getItem" | "setItem">;
type Kept = { rule: Rule; labels: Labels };
type Me = { readonly kind: "person"; readonly id: string; readonly name: string };

const parsed = (store: Store, key: string): unknown => {
  try {
    return JSON.parse(store.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

export function labDoor({ read, signed, fileLines, store, me, owner, drafter }: { read: readonly ReadRule[]; signed: readonly string[]; fileLines: readonly string[]; store: Store; me: Me; owner: string; drafter: string }): RulesetDoor & { rules(): ReadRule[] } {
  const [draftsKey, convertedKey, listsKey, offKey, undoneKey, goneKey, deletedKey] = ["drafts", "converted", "lists", "off", "undone", "gone", "deleted"].map((k) => `lines-lab.${k}`) as [string, string, string, string, string, string, string];
  if (store.getItem(draftsKey) === null) store.setItem(draftsKey, JSON.stringify(LAB_DRAFTS));
  const drafts = keptDrafts(store, draftsKey, drafter);
  let lists = (parsed(store, listsKey) as Lists | null) ?? LAB_LISTS;
  let converted: Kept[] = ((parsed(store, convertedKey) as Kept[] | null) ?? []).flatMap((k) => {
    const got = parseRuleDraft(k.rule);
    return "value" in got ? [{ rule: got.value, labels: labelsOf(k.labels) }] : [];
  });
  // The rules turned off, which stay off until they are turned on, and the rules sent back to a draft, which are not in Rules until they are converted again.
  let off = (parsed(store, offKey) as string[] | null) ?? [];
  let undone = (parsed(store, undoneKey) as string[] | null) ?? [];
  // Rules converted whose folder is gone, as stale-issues was.
  let gone = (parsed(store, goneKey) as string[] | null) ?? [...LAB_GONE];
  const setOff = (ids: string[]) => store.setItem(offKey, JSON.stringify((off = ids)));
  const setUndone = (ids: string[]) => store.setItem(undoneKey, JSON.stringify((undone = ids)));
  // Where each rule moved to runs.
  const moved = (parsed(store, "lines-lab.moved") as Record<string, "brief" | "asked"> | null) ?? {};
  const ears = new Set<() => void>();

  const inRules = (): RulesetItem[] => {
    const real = read.flatMap((r) => ("rule" in r ? [{ rule: r.rule, labels: LAB_LABELS[r.rule.id] ?? noLabels(), state: !r.rule.acceptedBy ? ("draft" as const) : signed.includes(r.rule.id) ? ("signed" as const) : ("accepted" as const), fileLine: fileLines.includes(r.rule.id) }] : []));
    const before: { rule: Rule; labels: Labels; state: RulesetItem["state"]; fileLine: boolean; signedLines?: readonly SignedLine[] }[] = [...real, ...LAB_RULES];
    const all = before.filter((r) => !undone.includes(r.rule.id) && !converted.some((c) => c.rule.id === r.rule.id));
    return [
      ...all.map((r) => ({ key: `rule:${r.rule.id}`, rule: r.rule, labels: moved[r.rule.id] ? runAt(r.labels, moved[r.rule.id]!, LAB_BRIEF) : r.labels, state: r.state, fileLine: r.fileLine, signedLines: r.signedLines, uncommitted: false, off: off.includes(r.rule.id), converted: false, noDelete: false, waiting: false, madeUp: r.rule.madeUp === true, needs: null })),
      ...converted.map((c) => ({ key: `rule:${c.rule.id}`, rule: c.rule, labels: moved[c.rule.id] ? runAt(c.labels, moved[c.rule.id]!, LAB_BRIEF) : c.labels, state: "accepted" as const, uncommitted: true, off: off.includes(c.rule.id), converted: true, waiting: false, noDelete: before.some((r) => r.rule.id === c.rule.id), madeUp: false, needs: null })),
    ];
  };
  const build = (): Ruleset => ({
    items: [...drafts.list().map((d) => ({ key: d.key, rule: d.rule, labels: d.labels, state: "draft" as const, uncommitted: false, off: false, converted: false, noDelete: false, waiting: false, madeUp: false, needs: needsOf(d.rule, d.labels), advice: d.advice })), ...gone.map((id) => ({ key: `rule:${id}`, rule: { ...emptyRule(drafter), id }, labels: noLabels(), state: "gone" as const, uncommitted: false, off: false, converted: true, noDelete: false, waiting: false, madeUp: true, needs: null })), ...inRules()],
    lists,
    problems: read.flatMap((r) => ("problem" in r ? [{ file: r.file, problem: r.problem }] : [])),
    folder: null,
    briefOf: LAB_BRIEF,
  });
  let now = build();
  const changed = () => {
    now = build();
    for (const e of ears) e();
  };
  drafts.listen(changed);

  const convert = converter({
    owner,
    holds: ({ id }) => {
      const r = inRules().find((x) => x.rule.id === id);
      return r ? JSON.stringify(r.rule) : null;
    },
    write: async ({ rule, labels }, at, lap) => {
      lap.start(2);
      converted = [...converted.filter((c) => c.rule.id !== rule.id), { rule: { ...rule, acceptedBy: owner, acceptedAt: at }, labels }];
      store.setItem(convertedKey, JSON.stringify(converted));
      setUndone(undone.filter((id) => id !== rule.id));
      lap.end();
      lap.start(3);
      changed();
      lap.end();
      return `${rule.id} is in Rules, accepted, and not committed yet. This is the lab, so nothing was really written.`;
    },
  });

  const PRETEND = "This is the lab, so nothing was really written.";
  const change = changer({
    owner,
    find: (key) => build().items.find((i) => i.key === key),
    async write({ key, rule, labels, state }, what, at) {
      const id = rule.id;
      if (what === "delete") {
        const record = `${id || "The draft"} is deleted, and the delete is on record. ${PRETEND}`;
        if (state === "draft") {
          // A draft was never a rule, so its record is the device's own: its words, and when.
          const kept = (parsed(store, deletedKey) as object[] | null) ?? [];
          store.setItem(deletedKey, JSON.stringify([...kept, { rule, labels, deletedAt: at }]));
          drafts.remove(key);
          return record;
        }
        converted = converted.filter((c) => c.rule.id !== id);
        store.setItem(convertedKey, JSON.stringify(converted));
        store.setItem(goneKey, JSON.stringify((gone = gone.filter((x) => x !== id))));
        changed();
        return record;
      }
      if (what === "undo") {
        converted = converted.filter((c) => c.rule.id !== id);
        store.setItem(convertedKey, JSON.stringify(converted));
        setUndone([...undone, id]);
        drafts.save({ key: `undone-${id}`, rule: { ...rule, acceptedBy: null, acceptedAt: null }, labels, savedAt: at });
        return `${id} is a draft again, and your yes and the undo are both on record. ${PRETEND}`;
      }
      if (what === "reopen") return `${id}'s Reopen is saved. ${PRETEND}`;
      setOff(what === "off" ? [...off, id] : off.filter((x) => x !== id));
      changed();
      return `${id} is ${what}. ${PRETEND}`;
    },
  });

  return {
    now: () => now,
    listen: (e) => {
      ears.add(e);
      return () => void ears.delete(e);
    },
    start(rule = emptyRule(drafter), labels = noLabels(), advice) {
      const blank = isBlank({ rule, labels }) ? drafts.list().find(isBlank) : undefined;
      if (blank) {
        drafts.save({ ...blank, rule, labels, savedAt: new Date().toISOString() });
        return blank.key;
      }
      const key = `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      drafts.save({ key, rule, labels, savedAt: new Date().toISOString(), advice });
      return key;
    },
    write(form, where) {
      return this.start(emptyRule(drafter, form), { ...runAt(noLabels(), where, LAB_BRIEF), type: "label" });
    },
    async where(key, to) {
      const id = key.slice("rule:".length);
      moved[id] = to;
      store.setItem("lines-lab.moved", JSON.stringify(moved));
      changed();
      return { outcome: "done", says: `${id} runs ${to === "brief" ? "in the Brief" : "only when asked"}. ${PRETEND}` };
    },
    edit: (key) => key,
    openFolder: async () => {},
    readOnly: false,
    may: mayOf({ standing: "owner", can: { where: true } }),
    save: (key, rule, labels) => drafts.save({ key, rule, labels, savedAt: new Date().toISOString() }),
    remove: (key) => drafts.remove(key),
    add(list, slug) {
      if (lists[list].includes(slug)) return;
      lists = { ...lists, [list]: [...lists[list], slug] };
      store.setItem(listsKey, JSON.stringify(lists));
      changed();
    },
    lap: { sectors: 3, key: "lines-lab.convert-laps" },
    async convert(key, on) {
      const d = drafts.list().find((x) => x.key === key);
      if (!d) return { outcome: "refused", why: "That draft is gone. Nothing changed." };
      const got = await convert({ rule: d.rule, labels: d.labels }, me, on);
      if (got.outcome === "done") drafts.remove(key);
      return got;
    },
    change: (key, what, yes) => change(key, what, yes, me),
    left: leftIn(store, "lines-lab.left"),
    note: "The lab: nothing here reaches Lines, and Convert only pretends. The rules under Eve are yours, with the labels you picked. Every rule marked Made up, and has-steps, are examples, with one of each type. A new tab starts it over.",
    viewKey: "lines-lab.rules-view",
    /** Every rule on the page, as the floats read them. */
    rules: () => inRules().map((i) => ({ folder: i.rule.id, file: i.madeUp ? "The lab, made up" : i.uncommitted ? "The lab, not committed" : `rules/${i.rule.id}/rule.json`, rule: i.rule })),
  };
}
