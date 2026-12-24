// One closed issue, framed as the issue to label, never as Lines' own words: who it is and where, its title as a link to it on GitHub,
// and its body in a card of its own, read as markdown. Nate's look, Dec 16, and the orchestrator's mend of that day.
import { Button } from "@wxbase/ui";
import { type ReactNode, useState } from "react";

import { type Block, CODE_FOLD, type Inline, issueBlocks, issueHref } from "./issue-text.ts";
import { named } from "./sentences.tsx";

function Words({ inline }: { inline: Inline[] }) {
  return (
    <>
      {inline.map((p, i) =>
        p.kind === "code" ? (
          <code key={i} className="rounded-sm bg-bg-2 px-1 font-mono text-[0.85em]">
            {p.text}
          </code>
        ) : p.kind === "strong" ? (
          <strong key={i}>{p.text}</strong>
        ) : p.kind === "link" ? (
          <a key={i} href={p.href} target="_blank" rel="noreferrer noopener" className="underline">
            {p.text}
          </a>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function Code({ text }: { text: string }) {
  const lines = text.split("\n");
  const [all, setAll] = useState(lines.length <= CODE_FOLD);
  return (
    <div className="grid gap-1">
      <pre data-issue-code="" className="m-0 overflow-x-auto rounded-sm border border-border bg-bg-2 p-2 font-mono text-xs leading-snug">
        <code>{all ? text : lines.slice(0, CODE_FOLD).join("\n")}</code>
      </pre>
      {all ? null : (
        <div>
          <Button tone="quiet" onClick={() => setAll(true)}>{`Show all ${lines.length} lines`}</Button>
        </div>
      )}
    </div>
  );
}

function BlockView({ b }: { b: Block }): ReactNode {
  if (b.kind === "heading") return <p className="m-0 mt-1 text-sm font-label">{<Words inline={b.inline} />}</p>;
  if (b.kind === "code") return <Code text={b.text} />;
  if (b.kind === "quote")
    return (
      <blockquote className="m-0 border-l-2 border-border-2 pl-2 text-text-2">
        <Words inline={b.inline} />
      </blockquote>
    );
  if (b.kind === "list") {
    const items = b.items.map((it, i) => (
      <li key={i}>
        <Words inline={it} />
      </li>
    ));
    return b.ordered ? <ol className="m-0 grid gap-0.5 pl-5">{items}</ol> : <ul className="m-0 grid gap-0.5 pl-5">{items}</ul>;
  }
  return (
    <p className="m-0">
      <Words inline={b.inline} />
    </p>
  );
}

/** The issue, as the issue to label. */
export function IssueView({ id, title, body }: { id: string; title: string; body: string }) {
  const at = issueHref(id);
  const blocks = issueBlocks(body);
  return (
    <article data-label-issue={id} aria-label={`Closed issue ${at ? `#${at.number} of ${at.repo}` : id}`} className="grid gap-2 rounded-sm border border-border-2 bg-bg p-3">
      <p data-issue-from="" className="m-0 text-xs text-balance text-text-2">
        {named(at ? `Closed issue #${at.number} of ${at.repo}, as its author wrote it` : `${id}, as its author wrote it`)}
      </p>
      <h5 className="m-0 text-sm font-label wrap-anywhere">
        {at ? (
          <a href={at.href} target="_blank" rel="noreferrer noopener" className="underline">
            {title}
          </a>
        ) : (
          title
        )}
      </h5>
      <div data-issue-body="" className="grid max-h-[22rem] gap-2 overflow-y-auto rounded-sm border border-border p-2 text-sm wrap-anywhere">
        {blocks.length ? blocks.map((b, i) => <BlockView key={i} b={b} />) : <p className="m-0 text-text-2">No words beyond the title.</p>}
      </div>
    </article>
  );
}
