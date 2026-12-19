// One pick from a list, in words, and, for a list Nate keeps, a way to add to it. Lines' own, since the base has no field
// for a pick: its parts are a button, a card, a tag, a count, a fold, a float's frame, a menu, a tip, and a notice.
import { Button, cx } from "@wxbase/ui";
import { useId, useState } from "react";

import { slugOf, slugWords } from "./ruleset.ts";

export type Choice = { value: string; words: string };
export const choicesOf = (slugs: readonly string[]): Choice[] => slugs.map((s) => ({ value: s, words: slugWords(s) }));

const FIELD = "rounded-sm border border-border-2 bg-bg px-2 py-1 text-sm text-text";

export function Pick({ label, value, choices, none, onPick, inline = false }: { label: string; value: string; choices: readonly Choice[]; none?: string | undefined; onPick: (value: string) => void; inline?: boolean }) {
  return (
    <label className={cx("min-w-0 text-xs text-text-2", inline ? "flex items-center gap-2" : "grid gap-1")}>
      {label}
      <select className={cx(FIELD, "max-w-full min-w-0", !inline && "w-full")} value={value} onChange={(e) => onPick(e.target.value)}>
        {none === undefined ? null : <option value="">{none}</option>}
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.words}
          </option>
        ))}
      </select>
    </label>
  );
}

const ADD = "+add";
/** A pick from a list Nate keeps. Its last choice adds one, which the list keeps, and picks it. */
export function PickOrAdd({ label, what, value, list, onPick, onAdd }: { label: string; what: string; value: string; list: readonly string[]; onPick: (value: string) => void; onAdd: (slug: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState("");
  const id = useId();
  const slug = slugOf(typed);
  const add = () => {
    if (!slug) return;
    onAdd(slug);
    onPick(slug);
    setAdding(false);
    setTyped("");
  };
  if (adding) {
    return (
      <div className="grid gap-1 text-xs text-text-2">
        <label htmlFor={id}>A new {what}</label>
        <div className="flex flex-wrap gap-2">
          <input
            id={id}
            type="text"
            className={cx(FIELD, "min-w-0 flex-1")}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              add();
            }}
          />
          <Button onClick={add} disabled={!slug}>
            Add
          </Button>
          <Button tone="quiet" onClick={() => setAdding(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }
  const choices = [...choicesOf(value && !list.includes(value) ? [value, ...list] : list), { value: ADD, words: `Add a ${what}...` }];
  return <Pick label={label} value={value} none={`Pick a ${what}`} choices={choices} onPick={(v) => (v === ADD ? setAdding(true) : onPick(v))} />;
}
