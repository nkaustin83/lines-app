// The lane's types.
import type { AskedAs, Form } from "@eve-lines/shapes";

export type { AskedAs, Form };

/** Three bands. Sure files. Likely leads with a call. Unsure asks. */
export type Band = "sure" | "likely" | "unsure";

/**
 * What a job does when its line is closed or its model is off. Law 3: every job has one.
 * - "ask": every option goes on the card, in the job's own order, and a person picks.
 * - "skip": the job adds nothing, such as a "has proof" mark. It never files.
 */
export type Floor = "ask" | "skip";

/** A job is one fixed choice the agent makes, or asks a person to make. */
export interface Job {
  readonly id: string;
  /** Option key to the sentence a person wrote for it, once, by hand. */
  readonly options: Readonly<Record<string, string>>;
  /** The type of rule: a Flag or a Rate. Absent means a Sort. */
  readonly form?: Form | undefined;
  /**
   * The options as an ordered list: read it through optionList. A record puts names that look like numbers in number
   * order, so a Rate's levels and every card are made from this.
   */
  readonly list?: readonly { readonly id: string; readonly sentence: string }[] | undefined;
  /** What the decision model is asked. Fixed text, never generated. */
  readonly instructions: string;
  /** True when the action can be taken back. Only then can a job file. */
  readonly undo: boolean;
  /** True when the action reaches outside, like a comment or a close. Such a job always asks. */
  readonly outsideEffect: boolean;
  readonly floor: Floor;
  /** Options that never file, at any score. Too few cases, or too costly when wrong. Ruled by Nate. */
  readonly askOnly?: readonly string[];
}

/** Calibration cases at or above a line, and how many of them the top pick got right. */
export interface AboveLine {
  readonly cases: number;
  readonly right: number;
}

/** What a calibration run measured, kept with the line it supports. */
export interface Evidence {
  /** The model id the responses reported during the run. Must equal the line's model. */
  readonly model: string;
  /** `sha256:` of the question as asked. A changed question closes the line. */
  readonly questionFingerprint: string;
  /** Labeled cases the run used. */
  readonly cases: number;
  /** Share of all cases where the top pick was right, 0 to 1. */
  readonly rightRate: number;
  /** Cases at or above the call line. A call line needs MIN_CASES.call of them. */
  readonly aboveCall: AboveLine;
  /** Cases at or above the file line. Null when the line has no file line. A file line needs MIN_CASES.file. */
  readonly aboveFile: AboveLine | null;
  /**
   * How the rule was asked while the line was measured: the other rules asked in the same call, or none when it was
   * asked alone. Asking together changes what the model sees, so a line opens only when the rule is asked the same way.
   */
  readonly askedWith: readonly string[];
  /** How the model was asked while the line was measured. Absent means as a choice. decide asks the same way. */
  readonly askedAs?: AskedAs | undefined;
  /** Path to the calibration report. */
  readonly report: string;
  readonly measuredAt: string;
}

/**
 * The two lines for one job, one model, one version. A line exists only once
 * Nate signs it, with its evidence. No line in the file means the job's floor.
 */
export interface Line {
  readonly job: string;
  /** The side of a Flag this line is for. Absent for a Sort and a Rate. */
  readonly answer?: "yes" | "no" | undefined;
  /** The pinned model id. */
  readonly model: string;
  /** At or above: sure. Null where the job has no file line. */
  readonly file: number | null;
  /** At or above: likely. Below: unsure. */
  readonly call: number;
  /** On unless Nate signed an exemption for this job and model. */
  readonly zeroDataRetention: boolean;
  /** Who signed the exemption, when zero retention is off. */
  readonly exemptionSignedBy?: string;
  /** Nate's GitHub handle. */
  readonly signedBy: string;
  readonly signedAt: string;
  readonly evidence: Evidence;
}

/**
 * A Flag's open lines: one for each side the owner signed. A side with no line always asks. Both sides are of one model,
 * asked one way, since one call answers both. Its file line, the undo guard's to shut, is the yes side's: a sure no does nothing.
 */
export interface FlagLines {
  readonly job: string;
  readonly model: string;
  readonly zeroDataRetention: boolean;
  readonly exemptionSignedBy?: string;
  readonly askedAs: AskedAs;
  readonly yes: Line | null;
  readonly no: Line | null;
}

/** What the adapter reads from any vendor's answer. A null is a missing number. A missing confidence is normal on a Flag. */
export interface Reading {
  readonly pick: string | null;
  readonly probability: number | null;
  readonly confidence: number | null;
  /** Options in order of probability, best first. Empty when no distribution came back. */
  readonly ranked: readonly string[];
  /** Each option's probability, as the vendor gave it. Empty when no distribution came back. Never filled in. */
  readonly probabilities: Readonly<Record<string, number>>;
  /** Where a Rate's answer sits on its scale, from 0, the lowest level, as the vendor gave it. For a report. */
  readonly place?: number | null | undefined;
  /** The model id that answered, as the response reports it. */
  readonly modelId: string | null;
}

export interface BandResult {
  readonly band: Band;
  /** True when the job fell to its floor: the model off, no signed line, a missing number, or a model mismatch. */
  readonly floor: boolean;
  readonly reason:
    | "model-off"
    | "line-closed"
    /** A Flag answered on the side the owner has not signed. It asks, with its numbers: the rule is not at its floor. */
    | "side-closed"
    | "missing-number"
    | "model-mismatch"
    | "above-file-line"
    | "above-call-line"
    | "below-call-line"
    | "file-needs-undo"
    | "ask-only-option";
}

/** Who acts. A person taps. The app files only what is sure and has Undo. */
export type Actor =
  | { readonly kind: "person"; readonly id: string }
  | { readonly kind: "app"; readonly id: string };

/** One proposed action, in the shape frozen at the end of step 5. `apply` takes its id and nothing else. */
export type { Ticket, TicketState } from "@eve-lines/shapes";

/** One line of the call log. Tokens, cost, and time. None of the subject's words. Tools read it, so it says rule. */
export interface CallLogEntry {
  readonly at: string;
  /** The rule's id. */
  readonly rule: string;
  readonly requestedModel: string;
  readonly answeredModel: string | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  /** US dollars, as the gateway reports it. */
  readonly costUsd: number | null;
  readonly ms: number;
  readonly zeroDataRetention: boolean;
  readonly outcome: "answered" | "missing" | "error";
  readonly error?: string;
  /** Set on a call a visitor's try made. It is paid for apart, so it never counts toward the Brief's day. */
  readonly visitor?: true;
}

/** One card of a Brief: a rule, on an issue. */
export interface BriefCard {
  readonly rule: string;
  readonly subject: string;
  /** Null where the rule had nothing to ask. */
  readonly decisionId: string | null;
  /** Set when the issue already carried one of the rule's labels. */
  readonly labeled?: true;
}

/** One Brief: its cards, in the order they were posted. */
export interface BriefRecord {
  readonly at: string;
  readonly repo: string;
  readonly cards: readonly BriefCard[];
  /** New issues left for the next Brief. */
  readonly waiting: number;
}

/** A case a person's tap labeled: what was right, or what was wrong, for one rule on one issue. */
export interface LabeledCase {
  readonly at: string;
  readonly how: "undo" | "not-this" | "short-list";
  readonly rule: string;
  readonly subject: string;
  /** The option the person said is right. Null when they said only what is wrong. */
  readonly label: string | null;
  /** The option the person said is wrong. Null when none was offered as the pick. */
  readonly not: string | null;
  readonly decisionId: string;
  readonly modelId: string | null;
  readonly by: string;
}
