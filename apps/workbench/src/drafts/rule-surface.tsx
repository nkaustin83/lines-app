// rule.json's fields, every one the person's to change: the form in Rules, for a Sort, a Flag, or a Rate. Its styles are
// rule-surface-css.ts, and its parser is rule-draft.ts, where node can test it.
import { LEVELS, type Rule } from "@eve-lines/shapes";

import { Sentences, Whole } from "../ruleset/sentences.tsx";
import { OPTION_WORDS, typeOf } from "../ruleset/types.ts";
import { weakSpots } from "./weak-spots.ts";

const QUESTION = { sort: "The question the model is asked", flag: "The statement the model says yes or no to", rate: "The question the model is asked" };

/**
 * `does` is what the rule does, label, route or mark: a Flag that labels says which label a yes adds. `asked` is a rule that runs only when
 * asked: it answers whoever asked and adds nothing to an issue, so the form says so, and keeps what only the Brief reads apart.
 */
export function RuleFields({ value, change, does = null, asked = false }: { value: Rule; change: (next: Rule) => void; does?: string | null; asked?: boolean }) {
  const form = typeOf(value);
  const { one, many } = OPTION_WORDS[form];
  const set = (next: Partial<Rule>) => change({ ...value, ...next });
  const setOption = (k: number, next: Partial<Rule["options"][number]>) => {
    const was = value.options[k]?.id ?? "";
    const now = next.id ?? was;
    // A name that changes changes where it is named too, or a tick would point at a name no option has.
    const renamed = (id: string) => (was && id === was ? now : id);
    set({ options: value.options.map((o, i) => (i === k ? { ...o, ...next } : o)), wayOut: value.wayOut === null ? null : renamed(value.wayOut) || null, askOnly: value.askOnly.map(renamed).filter(Boolean) });
  };
  const remove = (k: number) => {
    const id = value.options[k]?.id;
    set({ options: value.options.filter((_, i) => i !== k), wayOut: value.wayOut === id ? null : value.wayOut, askOnly: value.askOnly.filter((a) => a !== id) });
  };
  const move = (k: number, by: -1 | 1) => {
    const options = [...value.options];
    const [it] = options.splice(k, 1);
    if (it) options.splice(k + by, 0, it);
    set({ options });
  };
  const ids = value.options.map((o) => o.id).filter(Boolean);
  const [fewest, most] = form === "rate" ? [LEVELS.fewest, LEVELS.most] : [2, Infinity];
  const nameOf = (k: number) => value.options[k]?.id || `${one} ${k + 1}`;
  return (
    <form className="rule-draft" data-rule-draft="" data-rule-form={form} onSubmit={(e) => e.preventDefault()}>
      <label>
        The rule's name, lowercase words joined by dashes
        <input type="text" data-rule-id="" value={value.id} onChange={(e) => set({ id: e.target.value })} />
      </label>
      <label>
        {QUESTION[form]}
        <textarea data-rule-question="" value={value.question} onChange={(e) => set({ question: e.target.value })} />
      </label>
      {form === "flag" ? (
        <>
          {value.options.map((o, k) => (
            <label key={o.id} data-rule-option={k}>
              {o.id === "yes" ? "What yes means" : "What no means"}
              <input type="text" value={o.sentence} onChange={(e) => setOption(k, { sentence: e.target.value })} />
            </label>
          ))}
          {asked ? null : does === "label" ? (
            <p className="note" data-flag-label="">
              <Whole>
                {/* The mark after the name stays with it. */}
                A yes adds the label{" "}
                <span className="inline-block max-w-full">
                  <strong>{value.id || "you name this rule"}</strong>
                  {value.id ? "," : "."}
                </span>
                {value.id ? " the rule's own name." : ""}
              </Whole>{" "}
              <Whole>A no adds nothing.</Whole>
            </p>
          ) : null}
        </>
      ) : (
        <fieldset>
          <legend>{form === "rate" ? "Levels, lowest first, each with the one sentence a card shows" : "Options, in order, each with the one sentence a card shows"}</legend>
          {value.options.map((o, k) => (
            <div className={form === "rate" ? "option level" : "option"} key={k} data-rule-option={k}>
              <label>
                {form === "rate" ? `Level ${k + 1}${k === 0 ? ", the lowest" : k === value.options.length - 1 ? ", the highest" : ""}` : "Name"}
                <input type="text" value={o.id} onChange={(e) => setOption(k, { id: e.target.value })} />
              </label>
              <label>
                Sentence
                <input type="text" value={o.sentence} onChange={(e) => setOption(k, { sentence: e.target.value })} />
              </label>
              <div className="acts">
                {form === "rate" ? (
                  <>
                    <button type="button" aria-label={`Up: ${nameOf(k)}`} disabled={k === 0} onClick={() => move(k, -1)}>
                      Up
                    </button>
                    <button type="button" aria-label={`Down: ${nameOf(k)}`} disabled={k === value.options.length - 1} onClick={() => move(k, 1)}>
                      Down
                    </button>
                  </>
                ) : null}
                <button type="button" {...(form === "rate" ? { "aria-label": `Remove: ${nameOf(k)}` } : {})} disabled={value.options.length <= fewest} onClick={() => remove(k)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
          <div>
            <button type="button" disabled={value.options.length >= most} onClick={() => set({ options: [...value.options, { id: "", sentence: "" }] })}>
              {form === "rate" ? "Add a level" : "Add an option"}
            </button>
            {form === "rate" ? <> <span className="note inline-block max-w-full text-balance">A Rate has {LEVELS.fewest} to {LEVELS.most} levels.</span></> : null}
          </div>
        </fieldset>
      )}
      {asked ? (
        <p className="note" data-asked-says="">
          <Sentences words="It answers your coding agent, and adds nothing to an issue. With no signed line, your coding agent cannot ask it yet." />
        </p>
      ) : null}
      {form !== "sort" && asked ? null : <div className="row">
        {form === "sort" ? (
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
        ) : null}
        {asked ? null : <BriefOnly value={value} set={set} />}
      </div>}
      {asked ? (
        <fieldset data-brief-only="">
          <legend>For the Brief, if you move it there</legend>
          <div className="row">
            <BriefOnly value={value} set={set} />
          </div>
        </fieldset>
      ) : null}
      {ids.length > 0 && (
        <fieldset>
          <legend>{`${many.replace(/^./, (c) => c.toUpperCase())} ${asked ? "it is never sure of" : "that only ask"}, at any score`}</legend>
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
          <Sentences plain words={w} />
        </p>
      ))}
    </form>
  );
}

/** What only the Brief reads: what it does with no signed line, and whether its action can be taken back, or reaches outside. */
function BriefOnly({ value, set }: { value: Rule; set: (next: Partial<Rule>) => void }) {
  return (
    <>
      <label>
        With no signed line
        <select value={value.floor} onChange={(e) => set({ floor: e.target.value === "skip" ? "skip" : "ask" })}>
          <option value="ask">{typeOf(value) === "sort" ? "ask about every option" : "ask a person"}</option>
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
    </>
  );
}
