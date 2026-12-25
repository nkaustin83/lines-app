// A tap on one of the Brief's cards: add a label, take one back, or say none fits. It answers its own card, and the
// rest of the Brief stays as it was.
import { apply, isTicketId, NotATicketError, TicketRefusedError, type LabeledCase, type Store, type Ticket } from "@eve-lines/lane";

import { gaveNoAnswer } from "../../../../apps/workbench/server/no-answer.ts";
import { briefBlocks, leads } from "./brief";
import { labelIssue } from "./label";
import { itemsOf, shutNow } from "./morning";
import { settingsNow, withLastRead } from "./outside";
import { mayApply } from "./owner";
import { answersAgain, theStore } from "./store";

export interface Tap {
  readonly actionId: string;
  /** A button's value, or the option picked in a list. */
  readonly value: string | undefined;
  readonly messageTs: string | undefined;
  readonly userId: string;
  /** slack:<team>:<user> */
  readonly principalId: string;
  /** When it reached Lines, in milliseconds. */
  readonly came: number;
}

export interface TapSlack {
  readonly channelId: string | undefined;
  request(operation: string, body: Record<string, unknown>): Promise<{ ok?: boolean; error?: unknown }>;
}

export function isBriefTap(actionId: string): boolean {
  return actionId === "lines:pick" || actionId === "lines:undo" || actionId.startsWith("lines:apply:");
}

const NONE = /^none:(dec_[a-f0-9]{24})$/;

/** Said where the database gave no answer. The press may have been kept all the same, and pressing again is right either way: act says how. */
const UNKEPT = "Lines could not reach its database, so your press may not be kept. Press again in a minute.";
const UNDRAWN = "Your press was kept, but Lines could not reach its database to draw the card again. Press again in a minute to see it.";
/**
 * No Brief on record holds the card: it posted and was not kept, or it posted a moment ago and is being kept still. Lines cannot tell the two
 * apart here. Once it is kept, a press on the card draws it.
 */
const NO_RECORD = "Your press was kept. Lines has no record of this Brief, so its card stays as it is.";
const UNFINISHED = "That did not finish. Tap again to finish it.";

/** The longest a person waits to hear of a press, from when it reached Lines: a database may answer each question, and each one late. */
const HEARS_MS = 20_000;
/** There is always this much left, since the settings may have taken the rest: then whose press it is comes first, where that is known. */
const LEAST_MS = 1_000;
/** Where a press is as its time ends: whether it is done, and whether it waits on GitHub, so the database is not blamed for that. */
type Where = { done: boolean; gitHub: boolean };

/**
 * Answers a press once: with its card, drawn again, or with words to the one who pressed. At its time's end it says what a silence says, and
 * the work goes on by itself, which this waits for, or Vercel would stop it. What that comes to is not said over the first words. The card
 * alone is drawn again, as it stands by then.
 */
export async function answerTap(tap: Tap, slack: TapSlack): Promise<void> {
  const channel = slack.channelId;
  if (!isBriefTap(tap.actionId) || !channel) return;
  const at: Where = { done: false, gitHub: false };
  let answered = false;
  const request: TapSlack["request"] = (operation, body) => withLastRead(() => slack.request(operation, body));
  const tell = async (text: string) => {
    if (answered) return;
    answered = true;
    await request("chat.postEphemeral", { channel, user: tap.userId, text });
  };
  const late = setTimeout(() => {
    if (answered) return;
    console.error("A press took longer than a person waits. It goes on.");
    tell(at.done ? UNDRAWN : at.gitHub ? UNFINISHED : UNKEPT).catch((error: unknown) => console.error(`A press could not be answered: ${error instanceof Error ? error.name : "unknown"}`));
  }, Math.max(LEAST_MS, tap.came + HEARS_MS - Date.now()));
  try {
    await answer(tap, at, tell, (blocks) => {
      answered = true;
      return request("chat.update", { channel, ts: tap.messageTs, ...blocks });
    });
  } finally {
    clearTimeout(late);
  }
}

async function answer(tap: Tap, at: Where, tell: (text: string) => Promise<void>, draw: Draw): Promise<void> {
  // Nate's pick 18: "Only me. Anyone else's tap does nothing and says why."
  const { env, read } = await settingsNow("LINES_OWNER");
  const verdict = mayApply(tap.principalId, env.LINES_OWNER);
  if (!verdict.ok) {
    // With no owner known, and the settings not read, Lines does not know that none is set.
    await tell(read || env.LINES_OWNER ? verdict.why : UNKEPT);
    return;
  }

  let decisionId: string | undefined;
  try {
    await answersAgain();
    decisionId = await act(tap, at);
    at.done = true;
  } catch (error) {
    if (error instanceof TicketRefusedError || error instanceof NotATicketError) {
      await tell(error.message);
    } else if (gaveNoAnswer(error)) {
      // Nothing more is asked of it. Its own words are not logged: a driver's can name the host.
      console.error("A press was not kept: the database gave no answer.");
      await tell(UNKEPT);
      return;
    } else {
      // The error's name and message only: it holds no issue's words.
      console.error(`A tap failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown"}`);
      await tell(UNFINISHED);
    }
    decisionId = await decisionOf(tap.value);
  }
  if (decisionId === undefined || !tap.messageTs) return;
  let stands: Awaited<ReturnType<typeof asItStands>>;
  try {
    stands = await asItStands(decisionId);
  } catch (error) {
    if (!at.done || !gaveNoAnswer(error)) throw error;
    console.error("A press was kept, and its card was not drawn again: the database gave no answer.");
    await tell(UNDRAWN);
    return;
  }
  if (stands !== undefined) await redraw(stands, draw);
  else if (at.done) await tell(NO_RECORD);
}

async function decisionOf(value: string | undefined): Promise<string | undefined> {
  const none = NONE.exec(value ?? "")?.[1];
  if (none !== undefined || !isTicketId(value)) return none;
  return (await (await theStore()).get(value))?.decisionId;
}

type Taught = Pick<LabeledCase, "how" | "label" | "not">;

/**
 * What a person's pick teaches, or null. A pick that is not the one the card led with says which was wrong and which is right. A pick from a
 * card that asked says which is right. A plain yes to the card's own pick teaches nothing new.
 */
function taughtBy(ticket: Ticket, tickets: readonly Ticket[]): Taught | null {
  if (!leads(tickets)) return { how: "short-list", label: ticket.pick, not: null };
  return ticket.rank === 0 ? null : { how: "not-this", label: ticket.pick, not: tickets[0]?.pick ?? null };
}

/** Whether a press is on record with no case of it: the database fell silent between the two, and the person was told to press again. */
async function caseIsMissing(store: Pick<Store, "labeledCases">, decisionId: string, { how, label, not }: Taught): Promise<boolean> {
  return !(await store.labeledCases()).some((one) => one.decisionId === decisionId && one.how === how && one.label === label && one.not === not);
}

/**
 * Does what was tapped, and returns the decision it was on.
 *
 * It may be cut off anywhere by a silent database, and the same press again finishes it. A label put on or taken off twice is the same, the
 * tickets of a card are written together, and a press whose tickets are written has its case kept if it has none. One with nothing left
 * to do is refused, as any press on an answered card. The same holds of one made while the first still works: its case is written only where
 * it is not there yet, in store.ts.
 */
async function act(tap: Tap, where: Where): Promise<string> {
  const store = await theStore();
  const by = tap.principalId;
  const at = new Date().toISOString();
  const onGitHub = async (ticket: Ticket, kind: "add-label" | "take-label") => {
    where.gitHub = true;
    await labelIssue(ticket, kind).finally(() => (where.gitHub = false));
  };
  const siblings = async (decisionId: string) => (await store.list()).filter((ticket) => ticket.decisionId === decisionId).toSorted((a, b) => a.rank - b.rank);
  const keep = (ticket: Ticket, { how, label, not }: Taught, when = at) =>
    store.saveCase({ at: when, how, rule: ticket.rule, subject: ticket.subject, label, not, decisionId: ticket.decisionId, modelId: ticket.modelId, by });

  const none = tap.actionId === "lines:pick" ? NONE.exec(tap.value ?? "")?.[1] : undefined;
  if (none !== undefined) {
    const tickets = await siblings(none);
    const open = tickets.filter((ticket) => ticket.state === "open");
    const [top] = tickets;
    // On a Sort it says none of these fits. On a Flag or a Rate the person is not saying, so it is no case: kept as "not yes",
    // it would read as a no.
    const taught: Taught | null = top === undefined || top.form !== undefined ? null : { how: "not-this", label: null, not: leads(tickets) ? top.pick : null };
    if (top === undefined || open.length !== tickets.length) {
      // Only this press closes every ticket of a card and applies none.
      const cutOff = taught !== null && tickets.every((ticket) => ticket.state === "superseded") && (await caseIsMissing(store, none, taught));
      if (!cutOff) throw new TicketRefusedError("This card is already answered.");
    } else await store.put(...open.map((ticket): Ticket => ({ ...ticket, state: "superseded" })));
    if (taught !== null) await keep(top!, taught);
    return none;
  }

  if (!isTicketId(tap.value)) throw new NotATicketError("That button holds no ticket.");
  const before = await store.get(tap.value);
  if (before === undefined) throw new TicketRefusedError("No such ticket.");

  if (tap.actionId === "lines:undo") {
    const taught: Taught = { how: "undo", label: null, not: before.pick };
    if (before.state === "undone" && before.undoneBy === by && (await caseIsMissing(store, before.decisionId, taught))) {
      await keep(before, taught, before.undoneAt);
      return before.decisionId;
    }
    if (before.state !== "applied") throw new TicketRefusedError(`This ticket is ${before.state}.`);
    if (!before.undo) throw new TicketRefusedError("This one cannot be taken back.");
    await onGitHub(before, "take-label");
    await store.put({ ...before, state: "undone", undoneBy: by, undoneAt: at });
    await keep(before, taught);
    return before.decisionId;
  }

  const tickets = await siblings(before.decisionId);
  const taught = taughtBy(before, tickets);
  if (before.state === "applied" && before.appliedBy === by && taught !== null && (await caseIsMissing(store, before.decisionId, taught))) {
    await keep(before, taught, before.appliedAt);
    return before.decisionId;
  }
  const ticket = await apply(store, before.id, { kind: "person", id: by }, (t) => onGitHub(t, "add-label"));
  if (taught !== null) await keep(ticket, taught);
  return ticket.decisionId;
}

/** The whole Brief a card is on, from its tickets as they stand. So a tap changes its own card and no other, and two taps at once both show. */
async function asItStands(decisionId: string) {
  const brief = await (await theStore()).briefWith(decisionId);
  return brief === undefined ? undefined : { brief, items: await itemsOf(brief), shut: await shutNow() };
}

type Draw = (card: Pick<ReturnType<typeof briefBlocks>, "text" | "blocks">) => ReturnType<TapSlack["request"]>;

/** Draws it again. */
async function redraw({ brief, items, shut }: NonNullable<Awaited<ReturnType<typeof asItStands>>>, draw: Draw): Promise<void> {
  for (const fold of [true, false]) {
    const { text, blocks } = briefBlocks(brief.repo, items, { waiting: brief.waiting, shut, fold });
    const response = await draw({ text, blocks });
    if (response.error !== "invalid_blocks") return;
  }
}
