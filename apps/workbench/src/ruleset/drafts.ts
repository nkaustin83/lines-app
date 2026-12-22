// The rules a person is writing, kept on this device as they type, finished or not. Planning's word, Dec 9: "I can leave and
// come back. A half-filled form survives a reload." The base kept only a draft that fits its shape until 0.7.5, door 15, so Lines keeps
// its own: what was typed is kept as typed, and only Convert asks whether it fits.
import { doesOf, type Rule } from "@eve-lines/shapes";

import { draftedBy } from "../../server/names.ts";
import { emptyRule } from "../drafts/rule-draft.ts";
import { type Labels, noLabels } from "./ruleset.ts";
import { blankOptions, type Form } from "./types.ts";

export type RulesetDraft = { key: string; rule: Rule; labels: Labels; savedAt: string; advice?: readonly string[] | undefined; /** When it was last sent to the owner. */ sentAt?: string | undefined };
export type RulesetDrafts = {
  /** The same list until it changes. */
  list(): readonly RulesetDraft[];
  save(d: RulesetDraft): void;
  remove(key: string): void;
  listen(heard: () => void): () => void;
  /** Reads them again, for a change another tab made. */
  refresh(): void;
};

const text = (v: unknown) => (typeof v === "string" ? v : "");
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const orNull = (v: unknown) => (typeof v === "string" && v ? v : null);

/** A kept rule as the form can hold it: every word kept, and a blank where a field was lost. Never accepted. */
export function formOf(raw: unknown, drafter: string): Rule {
  const r = obj(raw);
  const blank = emptyRule(drafter);
  const options = (Array.isArray(r["options"]) ? r["options"] : []).map((o) => ({ id: text(obj(o)["id"]), sentence: text(obj(o)["sentence"]) }));
  // Its type, when it is a Flag or a Rate. A Sort never says it.
  const form: Form = r["form"] === "flag" || r["form"] === "rate" ? r["form"] : "sort";
  options.push(...blankOptions(form).slice(options.length));
  return {
    ...blank,
    ...(form === "sort" ? {} : { form }),
    id: text(r["id"]),
    question: text(r["question"]),
    options,
    wayOut: orNull(r["wayOut"]),
    floor: r["floor"] === "skip" ? "skip" : "ask",
    undo: r["undo"] !== false,
    outsideEffect: r["outsideEffect"] === true,
    askOnly: words(r["askOnly"]),
    draftedBy: draftedBy(text(r["draftedBy"])) || drafter,
  };
}

export function labelsOf(raw: unknown): Labels {
  const r = obj(raw);
  return { ...noLabels(), project: orNull(r["project"]), workflow: orNull(r["workflow"]), type: typeof r["type"] === "string" && r["type"] ? doesOf(r["type"]) : null, ...(r["runs"] === "asked" ? { runs: "asked" as const } : {}), tags: words(r["tags"]) };
}

type Store = Pick<Storage, "getItem" | "setItem">;

export function keptDrafts(store: Store, key: string, drafter: string): RulesetDrafts {
  const read = (): RulesetDraft[] => {
    try {
      const v: unknown = JSON.parse(store.getItem(key) ?? "[]");
      return (Array.isArray(v) ? v : []).flatMap((d) => {
        const o = obj(d);
        return text(o["key"]) ? [{ key: text(o["key"]), rule: formOf(o["rule"], drafter), labels: labelsOf(o["labels"]), savedAt: text(o["savedAt"]), ...(words(o["advice"]).length ? { advice: words(o["advice"]) } : {}), ...(text(o["sentAt"]) ? { sentAt: text(o["sentAt"]) } : {}) }] : [];
      });
    } catch {
      return [];
    }
  };
  let all = read();
  const ears = new Set<() => void>();
  // Each change starts from what is kept now, so two tabs never write over each other's drafts.
  const write = (next: RulesetDraft[]) => {
    all = next;
    store.setItem(key, JSON.stringify(next));
    for (const e of ears) e();
  };
  return {
    list: () => all,
    save: (d) => {
      const kept = read();
      // What eve said of a draft stays with it as it is changed.
      // What eve said, and when it was sent, stay with it as it is changed.
      write(kept.some((x) => x.key === d.key) ? kept.map((x) => (x.key === d.key ? { ...d, ...(d.advice ?? x.advice ? { advice: d.advice ?? x.advice } : {}), ...(d.sentAt ?? x.sentAt ? { sentAt: d.sentAt ?? x.sentAt } : {}) } : x)) : [d, ...kept]);
    },
    remove: (k) => write(read().filter((d) => d.key !== k)),
    refresh() {
      all = read();
      for (const e of ears) e();
    },
    listen: (e) => {
      ears.add(e);
      return () => void ears.delete(e);
    },
  };
}
