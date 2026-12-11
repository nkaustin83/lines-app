// rule.json's fields, every one the person's to change: the form in Rules. Its styles are rule-surface-css.ts, and its parser is
// rule-draft.ts, where node can test it.
import type { Rule } from "@eve-lines/shapes";

import { weakSpots } from "./weak-spots.ts";

export function RuleFields({ value, change }: { value: Rule; change: (next: Rule) => void }) {
  const set = (next: Partial<Rule>) => change({ ...value, ...next });
  const setOption = (k: number, next: Partial<Rule["options"][number]>) => set({ options: value.options.map((o, i) => (i === k ? { ...o, ...next } : o)) });
  const ids = value.options.map((o) => o.id).filter(Boolean);
  return (
    <form className="rule-draft" data-rule-draft="" onSubmit={(e) => e.preventDefault()}>
      <label>
        The rule's id, lowercase words joined by dashes
        <input type="text" data-rule-id="" value={value.id} onChange={(e) => set({ id: e.target.value })} />
      </label>
      <label>
        The question the model is asked
        <textarea data-rule-question="" value={value.question} onChange={(e) => set({ question: e.target.value })} />
      </label>
      <fieldset>
        <legend>Options, in order, each with the one sentence a card shows</legend>
        {value.options.map((o, k) => (
          <div className="option" key={k} data-rule-option={k}>
            <label>
              Id
              <input type="text" value={o.id} onChange={(e) => setOption(k, { id: e.target.value })} />
            </label>
            <label>
              Sentence
              <input type="text" value={o.sentence} onChange={(e) => setOption(k, { sentence: e.target.value })} />
            </label>
            <button type="button" disabled={value.options.length <= 2} onClick={() => set({ options: value.options.filter((_, i) => i !== k) })}>
              Remove
            </button>
          </div>
        ))}
        <div>
          <button type="button" onClick={() => set({ options: [...value.options, { id: "", sentence: "" }] })}>
            Add an option
          </button>
        </div>
      </fieldset>
      <div className="row">
        <label>
          The way out
          <select value={value.wayOut ?? ""} onChange={(e) => set({ wayOut: e.target.value || null })}>
            <option value="">None</option>
            {ids.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <label>
          With no signed line
          <select value={value.floor} onChange={(e) => set({ floor: e.target.value === "skip" ? "skip" : "ask" })}>
            <option value="ask">ask about every option</option>
            <option value="skip">add nothing</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={value.undo} onChange={(e) => set({ undo: e.target.checked })} />
          Its action can be undone
        </label>
        <label>
          <input type="checkbox" checked={value.outsideEffect} onChange={(e) => set({ outsideEffect: e.target.checked })} />
          Its action reaches outside
        </label>
      </div>
      {ids.length > 0 && (
        <fieldset>
          <legend>Options that only ask, at any score</legend>
          <div className="row">
            {ids.map((id) => (
              <label key={id}>
                <input type="checkbox" checked={value.askOnly.includes(id)} onChange={(e) => set({ askOnly: e.target.checked ? [...value.askOnly, id] : value.askOnly.filter((a) => a !== id) })} />
                {id}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {weakSpots(value).map((w) => (
        <p className="note" data-rule-weak="" key={w}>
          {w}
        </p>
      ))}
    </form>
  );
}
