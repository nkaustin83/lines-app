// Running words, each sentence whole on its line where it fits one. The base draws its own words so and does not give the part out yet: door
// 33 in docs/handoff/door-missing.md. When it does, this goes.
import { Fragment, type ReactNode } from "react";

import { wholeWhen } from "../whole.ts";
import { linked } from "./linked.tsx";

/** A sentence ends at its stop, with a space and a capital or a number after it. */
export const sentencesOf = (words: string): string[] => words.trim().split(/(?<=[.?!]["')\]]?)\s+(?=["'([]?[\p{Lu}\p{N}])/u);

/**
 * One sentence that holds more than words, as a number in bold, or a link that stands by itself. The space before the next one goes outside
 * it, so a line ends there first. One too long for a line breaks inside, and leaves no word alone.
 */
export const Whole = ({ children }: { children: ReactNode }) => <span className="inline-block max-w-full align-top text-balance">{children}</span>;

/** A name with a hyphen in it stays whole where it fits: a browser would end a line at the hyphen. So does a day or a time, at its spaces. */
export const named = (words: string) =>
  wholeWhen(words).split(/(\S*\w-\w\S*)/).map((w, i) =>
    i % 2 ? (
      <span key={i} className="inline-block max-w-full">
        {w}
      </span>
    ) : (
      w
    ),
  );

type Said = {
  words: string;
  /** Drawn before the first sentence and kept with it, as the name it is about. */
  lead?: ReactNode;
  /** Words that are not Lines' own, as a model's or a draft's. An address in them is no link: only Lines' own server puts one there. */
  plain?: boolean;
};
/** Words as their sentences, each whole. An address of GitHub's in Lines' own words is a link. */
export const Sentences = ({ words, lead, plain = false }: Said) =>
  sentencesOf(words).map((s, i) => (
    // What is said never changes its order, so where a sentence stands is its key.
    <Fragment key={i}>
      {i ? " " : null}
      <Whole>
        {i ? null : lead}
        {plain ? named(s) : linked(s).map((part, n) => (typeof part === "string" ? <Fragment key={n}>{named(part)}</Fragment> : part))}
      </Whole>
    </Fragment>
  ));
