// wb-14: labeled cases for a rule that needs a model, on a rule's row. One closed issue at a time, under the rule's question, and
// one press per option. A model is raced on what a person says here, so a person reads the whole issue first, as the model will.
// The orchestrator's pick, Dec 11, of A, B, and C in .lines/review/labeled-cases-variants.html. The labels are kept in Lines' own
// database, never in the repo the issues come from.
import { Button, Notice } from "@wxbase/ui";
import { useEffect, useState } from "react";

import { Does } from "./does.tsx";
import { IssueView } from "./issue-view.tsx";
import type { May } from "./may.ts";
import type { LabelDoor, LabelLook } from "./race.ts";
import { reveal } from "./reveal.ts";
import { Sentences } from "./sentences.tsx";

/** A line needs about this many cases above it, as a race finds one. */
const ENOUGH = 35;

export function LabelPanel({ rule, door, may, onDone }: { rule: string; door: LabelDoor; may: May; onDone: () => void }) {
  const [look, setLook] = useState<LabelLook | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const [last, setLast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async () => {
    const got = await door.look(rule);
    if ("why" in got) return setTold(got.why);
    setTold(null);
    setLook(got);
    setAt(0);
  };
  useEffect(() => {
    void read();
  }, [rule]);

  const queue = look?.next.filter((c) => !skipped.includes(c.id)) ?? [];
  const issue = queue[at] ?? null;
  const give = async (subject: string, option: string | null) => {
    setBusy(true);
    const got = await door.label(rule, subject, option);
    setBusy(false);
    if ("why" in got) return setTold(got.why);
    setTold(null);
    setLast(option === null ? null : subject);
    if (at + 1 >= queue.length || option === null) await read();
    else setAt(at + 1);
  };

  return (
    <div ref={reveal} data-label-panel="" className="grid max-w-[46rem] gap-3 rounded-sm border border-border-2 bg-bg-2 p-3">
      <h4 className="m-0 text-sm font-label">Label cases for {rule}</h4>
      {told ? <Notice kind="warning"><Sentences words={told} /></Notice> : null}
      {look ? (
        <>
          <div data-label-question="" className="grid gap-1">
            <p className="m-0 text-xs text-text-2">The rule&apos;s question</p>
            <p className="m-0 text-sm font-label"><Sentences plain words={look.question} /></p>
          </div>
          <p data-label-count="" className="m-0 text-sm text-text-2">
            <Sentences words={`${look.labeled} labeled${look.labeled ? `: ${look.options.map((o) => `${o.id}\u00a0${look.byOption[o.id] ?? 0}`).join(", ")}` : ""}. ${look.form === "flag" ? `A Flag's lines need about ${ENOUGH} cases on each side.` : `A line needs about ${ENOUGH} cases above it.`} The closed issues of ${look.repo}, which Lines only reads.`} />
          </p>
          {issue ? (
            <IssueView id={issue.id} title={issue.title} body={issue.body} />
          ) : (
            <p className="m-0 text-sm text-text-2"><Sentences words={look.next.length ? "None left in this batch. Look again for more." : "Every closed issue there has a label of this rule."} /></p>
          )}
          {issue ? <p className="m-0 text-xs text-balance text-text-2">Your answer to the rule&apos;s question, for this issue</p> : null}
          <div data-label-answers="" className="flex flex-wrap gap-2">
            {issue
              ? look.options.map((o) => (
                  <Does key={o.id} may={may} press="label" disabled={busy} title={o.sentence} onClick={() => void give(issue.id, o.id)}>
                    {look.form === "flag" ? o.id.replace(/^./, (c) => c.toUpperCase()) : o.id}
                  </Does>
                ))
              : null}
            {issue ? (
              <Button tone="quiet" disabled={busy} onClick={() => setSkipped([...skipped, issue.id])}>
                Skip
              </Button>
            ) : (
              <Button tone="quiet" onClick={() => void read()}>
                Look again
              </Button>
            )}
            {last ? (
              <Does may={may} press="label" tone="quiet" disabled={busy} onClick={() => void give(last, null)}>
                Undo the last
              </Does>
            ) : null}
            <Button tone="quiet" onClick={onDone}>
              Close
            </Button>
          </div>
          {issue ? (
            <ul className="m-0 grid gap-1 pl-4 text-xs text-text-2">
              {look.options.map((o) => (
                <li key={o.id}>
                  <Sentences
                    plain
                    lead={
                      <>
                        <span className="font-label">{o.id}</span>:{" "}
                      </>
                    }
                    words={o.sentence}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : told ? (
        <Button tone="quiet" onClick={onDone}>
          Close
        </Button>
      ) : (
        <p className="m-0 text-sm text-text-2">Reading the closed issues.</p>
      )}
    </div>
  );
}
