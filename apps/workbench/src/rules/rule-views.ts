// What Rules shows, through the base's own Collection and floats: the list of every rule, and a read-only float for each
// rule and each of its options. Each row opens a float, by the base's row S5, and nothing here acts: no view names an
// action. The words are the rule's own, as its file holds them, and plain words about its fields.
import type { EntityView, Evidence, Pointer, Ref, Row } from "@wxbase/contracts";

import { OPTION_WORDS, TYPE_WORDS, typeOf } from "../ruleset/types.ts";
import { when } from "../when.ts";
import type { ReadRule } from "./read-rules.ts";

const APP = "lines";
export const RULES_LIST: Ref = { app: APP, type: "rules", id: "all", label: "Rules" };

const ruleRef = (r: ReadRule): Ref => ({ app: APP, type: "rule", id: r.folder, label: "rule" in r ? r.rule.id : r.file });
const optionRef = (folder: string, option: string): Ref => ({ app: APP, type: "rule-option", id: `${folder}/${option}`, label: option });

/** Where a level sits on its scale: "2 of 3", and which end it is. */
const levelOf = ({ options }: { options: readonly { id: string }[] }, id: string): string => {
  const at = options.findIndex((o) => o.id === id);
  return `${at + 1} of ${options.length}${at === 0 ? ", the lowest" : at === options.length - 1 ? ", the highest" : ""}`;
};

const yesNo = (b: boolean) => (b ? "Yes" : "No");

/** The list's row for a rule: its id, and whether it is accepted, a draft, or does not fit. */
function rowOf(r: ReadRule): Row {
  if (!("rule" in r)) return { label: r.folder, value: r.problem, opens: ruleRef(r) };
  const { rule } = r;
  return { label: rule.id, value: rule.acceptedBy ? `Accepted by ${rule.acceptedBy}` : "A draft, not accepted", opens: ruleRef(r) };
}

/** What a rule's file does not hold: where it runs and its signed lines, its labels, whether its acceptance is in the engine's commit yet, and whether it is off. */
export type More = (id: string) => { /** It runs only when asked. */ asked?: boolean; about?: { label: string; value: string }[]; labels: { label: string; value: string }[]; uncommitted: boolean; off: boolean } | undefined;

/** Whether this is read from the rules: the list, a rule, or an option of one. */
export const ofRules = (p: Pointer): boolean => p.app === APP && ["rules", "rule", "rule-option"].includes(p.type);

/** The name it was asked for by: an option's without its rule's before it. */
export const askedName = (p: Pointer): string => (p.type === "rules" ? RULES_LIST.label : (p.id.split("/").at(-1) ?? p.id));

/** The view for any of those while the rules could not be read. It says nothing of the rule but the name it was asked for by. */
export function notReadView(p: Pointer, at: string): EntityView {
  const label = askedName(p);
  const me: Ref = { app: p.app, type: p.type, id: p.id, label };
  return {
    ref: me,
    title: label,
    crumb: [],
    badges: [],
    sections: [{ rows: [{ label: "Not read", value: "Lines could not read your rules just now. Reload the page to look again.", opens: me }] }],
    actions: [],
    evidence: [{ source: "no file, since none could be read", asOf: at, by: "system", stale: true }],
  };
}

/** How the rules were read, where they are the ones the page was built with. */
export const AS_BUILT = "as the page was built";

/** Read the rule files with this time, and answer the base's resolve for Rules, a rule, or an option. */
export function ruleViews(read: readonly ReadRule[], readAt: string, more: More = () => undefined, how = AS_BUILT) {
  const fromFile = (file: string): Evidence => ({ source: `${file}, ${how}`, asOf: readAt, by: "system", stale: false });
  const fromAll: Evidence = { source: `rules/*/rule.json, ${how}`, asOf: readAt, by: "system", stale: false };

  const list = (): EntityView => ({
    ref: RULES_LIST,
    title: "Rules",
    crumb: [],
    badges: [],
    sections: read.length ? [{ rows: read.map(rowOf) }] : [],
    actions: [],
    evidence: [fromAll],
  });

  const rule = (r: ReadRule): EntityView => {
    const me = ruleRef(r);
    if (!("rule" in r)) {
      return {
        ref: me,
        title: r.file,
        crumb: [RULES_LIST],
        badges: [{ label: "Does not fit", tone: "failure" }],
        sections: [{ label: "Its problem", rows: [{ label: "The problem", value: r.problem, opens: me }] }],
        actions: [],
        evidence: [fromFile(r.file)],
      };
    }
    const x = r.rule;
    const form = typeOf(x);
    const { many } = OPTION_WORDS[form];
    return {
      ref: me,
      title: x.question,
      crumb: [RULES_LIST],
      badges: [
        x.acceptedBy ? { label: "Accepted", tone: "good" } : { label: "A draft", tone: "caution" },
        ...(more(r.folder)?.uncommitted ? [{ label: "Not committed yet", tone: "caution" } as const] : []),
        ...(more(r.folder)?.off ? [{ label: "Off" } as const] : []),
        ...(x.madeUp ? [{ label: "Made up", tone: "caution" } as const] : []),
        ...(x.outsideEffect ? [{ label: "Reaches outside the app", tone: "caution" } as const] : []),
      ],
      sections: [
        { label: form === "flag" ? "What each answer means" : form === "rate" ? "Levels, lowest first" : "Options", rows: x.options.map((o) => ({ label: o.id, value: o.sentence, opens: optionRef(r.folder, o.id) })) },
        {
          label: "About the rule",
          rows: [
            // The base says where a rule was read from at the foot of a float, and nowhere on a rule's own page. So a rule that is as old as the page says it here. The date and its time stay on one line.
            ...(how === AS_BUILT ? [{ label: "Last read", value: `When this page was built, ${when(readAt).replace(/\s/g, "\u00a0")}`, opens: me }] : []),
            { label: "Type", value: TYPE_WORDS[form], opens: me },
            { label: "Its name", value: x.id, opens: me },
            ...(more(r.folder)?.about ?? []).map((l) => ({ ...l, opens: me })),
            ...(more(r.folder)?.labels ?? []).map((l) => ({ ...l, opens: me })),
            { label: "With no signed line", value: more(r.folder)?.asked ? "Nothing runs it, and your coding agent cannot ask it yet." : x.floor === "ask" ? "It asks about every case." : "It adds nothing.", opens: me },
            ...(form === "sort" ? [{ label: "The way out", value: x.wayOut ?? "None", opens: x.wayOut ? optionRef(r.folder, x.wayOut) : me }] : []),
            { label: `${many.replace(/^./, (c) => c.toUpperCase())} that only ask`, value: x.askOnly.length ? x.askOnly.join(", ") : "None", opens: me },
            { label: "Can be undone", value: yesNo(x.undo), opens: me },
            { label: "Reaches outside the app", value: yesNo(x.outsideEffect), opens: me },
            { label: "Drafted by", value: x.draftedBy, opens: me },
            { label: "Accepted by", value: x.acceptedBy ?? "No one yet", opens: me },
            { label: "Accepted at", value: x.acceptedAt ?? "Not yet", opens: me },
          ],
        },
      ],
      actions: [],
      evidence: [fromFile(r.file)],
    };
  };

  const option = (r: ReadRule, id: string): EntityView | null => {
    if (!("rule" in r)) return null;
    const o = r.rule.options.find((x) => x.id === id);
    if (!o) return null;
    const me = optionRef(r.folder, o.id);
    return {
      ref: me,
      title: o.id,
      crumb: [RULES_LIST, ruleRef(r)],
      badges: [...(r.rule.wayOut === o.id ? [{ label: "The way out" }] : []), ...(r.rule.askOnly.includes(o.id) ? [{ label: "Only asks" }] : [])],
      sections: [
        {
          rows: [
            { label: typeOf(r.rule) === "flag" ? `What ${o.id} means` : "Its sentence", value: o.sentence, opens: me },
            ...(typeOf(r.rule) === "rate" ? [{ label: "Its level", value: levelOf(r.rule, o.id), opens: me }] : []),
            { label: "In the rule", value: r.rule.question, opens: ruleRef(r) },
          ],
        },
      ],
      actions: [],
      evidence: [fromFile(r.file)],
    };
  };

  /** The view for a pointer, or null when Rules has nothing by that name. */
  return (p: Pointer): EntityView | null => {
    if (p.app !== APP) return null;
    if (p.type === "rules" && p.id === RULES_LIST.id) return list();
    if (p.type === "rule") {
      const r = read.find((x) => x.folder === p.id);
      return r ? rule(r) : null;
    }
    if (p.type === "rule-option") {
      const cut = p.id.indexOf("/");
      const r = cut > 0 ? read.find((x) => x.folder === p.id.slice(0, cut)) : undefined;
      return r ? option(r, p.id.slice(cut + 1)) : null;
    }
    return null;
  };
}
