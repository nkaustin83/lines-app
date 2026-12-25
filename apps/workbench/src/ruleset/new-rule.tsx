// New rule, before a word is written: what type it is, then where it runs. Nate's order of Dec 18, Phase H, item 13: "New rule starts with
// the type: three cards, Sort, Flag and Rate, each with one example. Then where it runs. Then the words, in a form for that type."
// Both can be changed in the form, so neither press is a trap.
import { Button, cx } from "@wxbase/ui";
import { useState } from "react";

import { WHERE_ELSEWHERE } from "./elsewhere.ts";
import { type BriefAt, NO_BRIEF, type Where, WHERE_WORDS } from "./ruleset.ts";
import { Sentences } from "./sentences.tsx";
import { type Form, TYPE_WORDS, TYPES } from "./types.ts";

const focus = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const CARD = "wx-btn grid h-full min-w-0 content-start gap-2 whitespace-normal rounded-lg border border-border-2 bg-surface p-4 text-left hover:border-text";

const wheres = (mine: boolean): readonly { where: Where; what: string }[] => [
  { where: "brief", what: `The Brief asks it about each new issue, and brings ${mine ? "you" : "the owner"} the answer.` },
  { where: "asked", what: "Nothing runs it by itself. Your coding agent asks it when it needs an answer." },
];

export function NewRule({ brief, mine, elsewhere = false, onStart, onBack }: { brief: BriefAt; /** The owner reads it, to whom alone the Brief brings anything. */ mine: boolean; /** The rules are kept in a repo this Lines does not run. */ elsewhere?: boolean; onStart: (form: Form, where: Where) => void; onBack: () => void }) {
  const [form, setForm] = useState<Form | null>(null);
  return (
    <div data-new-rule={form ?? "type"} className="grid gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 key={form ?? ""} ref={focus} tabIndex={-1} className="m-0 font-display text-xl font-label text-balance outline-none">
            {form ? `Where does this ${TYPE_WORDS[form]} run?` : "What type of rule is it?"}
          </h2>
          <p className="m-0 text-sm text-text-2"><Sentences words="You can change this later." /></p>
        </div>
        <Button onClick={form ? () => setForm(null) : onBack}>{form ? "Back to the types" : "Back to Rules"}</Button>
      </header>
      <div className={cx("grid max-w-[46rem] gap-3", form ? "grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]" : "grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))]")}>
        {form
          ? wheres(mine).filter((w) => w.where === "asked" || brief).map((w) => (
              <button key={w.where} type="button" data-where={w.where} className={CARD} onClick={() => onStart(form, w.where)}>
                <span className="text-base font-label text-balance">{WHERE_WORDS[w.where]}</span>
                <span className="text-sm text-text-2"><Sentences words={elsewhere ? WHERE_ELSEWHERE[w.where] : w.what} /></span>
              </button>
            ))
          : TYPES.map((t) => (
              <button key={t.form} type="button" data-type-card={t.form} className={CARD} onClick={() => setForm(t.form)}>
                <span className="text-lg font-label">{TYPE_WORDS[t.form]}</span>
                <span className="text-sm"><Sentences words={t.what} /></span>
                <span className="text-sm text-text-2">
                  <Sentences words={`Like: ${t.example} ${t.answers.replace(/^./, (c) => c.toUpperCase())}.`} />
                </span>
              </button>
            ))}
      </div>
      {form && !brief ? <p data-no-brief="" className="m-0 max-w-[46rem] text-sm text-text-2"><Sentences words={NO_BRIEF} /></p> : null}
    </div>
  );
}
