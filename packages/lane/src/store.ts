// The store: what the lane and the Brief keep. Two pass the same tests, packages/lane/test/store.test.ts: TicketStore,
// files on one machine, and PostgresStore, for a deployed agent. The design is docs/handoff/store.md. It holds ids,
// options, labels, numbers, times, and who. It never holds an issue's words.
import type { BriefRecord, CallLogEntry, LabeledCase, Ticket } from "./types.ts";

/** Now or later: the file store answers at once, and a database does not. Whoever calls a store awaits it. */
export type Eventually<T> = T | Promise<T>;

export interface Store {
  /** Writes tickets, all or none. Each is checked against the frozen shape first. A ticket with a known id takes its place. */
  put(...tickets: Ticket[]): Eventually<void>;
  get(id: string): Eventually<Ticket | undefined>;
  /** Every ticket, in the order each was first written. */
  list(): Eventually<Ticket[]>;
  /**
   * What the undo guard counts for one rule, and nothing more: the app's newest filings of it, `last` at most, oldest first.
   * With `since`, only those filed after that time. `shutFileLines` says the same of these as of every ticket.
   */
  lastFilings(rule: string, how?: { readonly since?: string | undefined; readonly last?: number | undefined }): Eventually<Ticket[]>;
  /** One call to a decision model. Never a word from a case. */
  logCall(entry: CallLogEntry): Eventually<void>;
  calls(): Eventually<CallLogEntry[]>;
  /** The calls made at a time or after it, in the order they were logged. The time is any ISO time. */
  callsSince(at: string): Eventually<CallLogEntry[]>;
  /** One Brief, with its cards, so a tap finds the Brief it sits in. */
  saveBrief(brief: BriefRecord): Eventually<void>;
  /** Every Brief, oldest first. */
  briefs(): Eventually<BriefRecord[]>;
  /** The newest Brief that holds a card for the decision. */
  briefWith(decisionId: string): Eventually<BriefRecord | undefined>;
  /** One case a person's tap labeled. */
  saveCase(entry: LabeledCase): Eventually<void>;
  labeledCases(): Eventually<LabeledCase[]>;
}
