import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { doesNothing, parseTicket } from "@eve-lines/shapes";

import { lastFilings } from "./guard.ts";
import type { Store } from "./store.ts";
import type { Actor, BriefRecord, CallLogEntry, LabeledCase, Ticket } from "./types.ts";

const TICKET_ID = /^tkt_[a-f0-9]{24}$/;

export class NotATicketError extends Error {
  override readonly name = "NotATicketError";
}
export class TicketRefusedError extends Error {
  override readonly name = "TicketRefusedError";
}

export function isTicketId(value: unknown): value is string {
  return typeof value === "string" && TICKET_ID.test(value);
}

export function newTicketId(): string {
  return `tkt_${randomBytes(12).toString("hex")}`;
}

export function newDecisionId(): string {
  return `dec_${randomBytes(12).toString("hex")}`;
}

/**
 * The store in files: one JSON file for tickets, and one JSONL file each for the call log, the Briefs, and the labeled
 * cases. It is enough for one machine. A deployed agent has PostgresStore, which passes the same tests.
 */
/** What Windows answers for a moment while another process has the file open, or is replacing it. */
const BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Does a file step again, a few times with a short wait, while Windows says the file is busy, then throws as before. Dec 16:
 * a tap's "applied" was lost when its rename met another process reading tickets.json, and the label was on while the
 * ticket said open. A rename is whole, so no one ever reads half a file: only the moment of the swap can be refused.
 */
export function whenFree<T>(step: () => T, { tries = 6, waitMs = 25 }: { readonly tries?: number; readonly waitMs?: number } = {}): T {
  for (let i = 1; ; i++) {
    try {
      return step();
    } catch (error) {
      if (!BUSY.has((error as NodeJS.ErrnoException).code ?? "") || i >= tries) throw error;
      pause(waitMs * i);
    }
  }
}

export class TicketStore implements Store {
  readonly #ticketsPath: string;
  readonly #callsPath: string;
  readonly #briefsPath: string;
  readonly #casesPath: string;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.#ticketsPath = join(dir, "tickets.json");
    this.#callsPath = join(dir, "calls.jsonl");
    this.#briefsPath = join(dir, "briefs.jsonl");
    this.#casesPath = join(dir, "cases.jsonl");
  }

  #lines<T>(path: string): T[] {
    try {
      return readFileSync(path, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as T);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  #read(): Record<string, Ticket> {
    try {
      return JSON.parse(whenFree(() => readFileSync(this.#ticketsPath, "utf8"))) as Record<string, Ticket>;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
  }

  #write(all: Record<string, Ticket>): void {
    const temp = `${this.#ticketsPath}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(all, null, 2));
    whenFree(() => renameSync(temp, this.#ticketsPath));
  }

  /** Writes tickets. Each is checked against the frozen shape first, so the store never holds one that breaks it. */
  put(...tickets: Ticket[]): void {
    const checked = tickets.map((ticket) => parseTicket(ticket));
    const all = this.#read();
    for (const ticket of checked) all[ticket.id] = ticket;
    this.#write(all);
  }

  get(id: string): Ticket | undefined {
    if (!isTicketId(id)) return undefined;
    return this.#read()[id];
  }

  list(): Ticket[] {
    return Object.values(this.#read());
  }

  lastFilings(rule: string, how?: { readonly since?: string | undefined; readonly last?: number | undefined }): Ticket[] {
    return lastFilings(this.list(), rule, how);
  }

  logCall(entry: CallLogEntry): void {
    appendFileSync(this.#callsPath, `${JSON.stringify(entry)}\n`);
  }

  calls(): CallLogEntry[] {
    return this.#lines<CallLogEntry>(this.#callsPath);
  }

  callsSince(at: string): CallLogEntry[] {
    const since = new Date(at).toISOString();
    return this.calls().filter((call) => call.at >= since);
  }

  saveBrief(brief: BriefRecord): void {
    appendFileSync(this.#briefsPath, `${JSON.stringify(brief)}\n`);
  }

  briefs(): BriefRecord[] {
    return this.#lines<BriefRecord>(this.#briefsPath);
  }

  briefWith(decisionId: string): BriefRecord | undefined {
    return this.briefs().findLast((brief) => brief.cards.some((card) => card.decisionId === decisionId));
  }

  saveCase(entry: LabeledCase): void {
    appendFileSync(this.#casesPath, `${JSON.stringify(entry)}\n`);
  }

  labeledCases(): LabeledCase[] {
    return this.#lines<LabeledCase>(this.#casesPath);
  }
}

/**
 * A Flag's sure no: the rule answered, it is at or above its side's file line, and there is nothing to do. It opens no
 * card and asks no one. The run counts it.
 */
export function isSureNo(ticket: Ticket): boolean {
  return ticket.band === "sure" && !ticket.floor && ticket.rank === 0 && doesNothing(ticket);
}

/** True when the app may act on this ticket with no person's yes. Never a Flag's no: it has nothing to do. */
export function appMayApply(ticket: Ticket): boolean {
  return !doesNothing(ticket) && ticket.band === "sure" && !ticket.floor && ticket.undo && !ticket.outsideEffect && ticket.rank === 0;
}

/**
 * Apply a ticket. It takes a ticket id and nothing else: the subject, the
 * pick, and the band all come from the stored ticket.
 *
 * The app may apply only a sure ticket with Undo. A person may apply any open ticket.
 */
export async function apply(
  store: Pick<Store, "get" | "list" | "put">,
  ticketId: unknown,
  actor: Actor,
  effect: (ticket: Ticket) => Promise<void> | void,
): Promise<Ticket> {
  if (!isTicketId(ticketId)) throw new NotATicketError("apply takes a ticket id and nothing else.");
  const ticket = await store.get(ticketId);
  if (ticket === undefined) throw new TicketRefusedError("No such ticket.");
  if (ticket.state !== "open") throw new TicketRefusedError(`This ticket is ${ticket.state}.`);
  if (ticket.madeUp) throw new TicketRefusedError("This ticket is made up. A made-up ticket never applies.");
  if (actor.kind === "app" && !appMayApply(ticket)) {
    throw new TicketRefusedError("This ticket needs a person's yes.");
  }

  await effect(ticket);

  const now = new Date().toISOString();
  const applied: Ticket = { ...ticket, state: "applied", appliedBy: actor.id, appliedAt: now };
  const siblings = (await store.list())
    .filter((t) => t.decisionId === ticket.decisionId && t.id !== ticket.id && t.state === "open")
    .map((t): Ticket => ({ ...t, state: "superseded" }));
  await store.put(applied, ...siblings);
  return applied;
}
