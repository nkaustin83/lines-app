// A tap on one of the Brief's cards: add a label, take one back, or say none fits. It answers its own card, and the
// rest of the Brief stays as it was.
import { apply, isTicketId, NotATicketError, TicketRefusedError, type LabeledCase, type Ticket } from "@eve-lines/lane";

import { briefBlocks, leads } from "./brief";
import { labelIssue } from "./label";
import { itemsOf, shutNow } from "./morning";
import { linesEnvFresh } from "./outside";
import { mayApply } from "./owner";
import { theStore } from "./store";

export interface Tap {
  readonly actionId: string;
  /** A button's value, or the option picked in a list. */
  readonly value: string | undefined;
  readonly messageTs: string | undefined;
  readonly userId: string;
  /** slack:<team>:<user> */
  readonly principalId: string;
}

export interface TapSlack {
  readonly channelId: string | undefined;
  request(operation: string, body: Record<string, unknown>): Promise<{ ok?: boolean; error?: unknown }>;
}

export function isBriefTap(actionId: string): boolean {
  return actionId === "lines:pick" || actionId === "lines:undo" || actionId.startsWith("lines:apply:");
}

const NONE = /^none:(dec_[a-f0-9]{24})$/;

export async function answerTap(tap: Tap, slack: TapSlack): Promise<void> {
  const channel = slack.channelId;
  if (!isBriefTap(tap.actionId) || !channel) return;
  const tell = (text: string) => slack.request("chat.postEphemeral", { channel, user: tap.userId, text });

  // Nate's pick 18: "Only me. Anyone else's tap does nothing and says why."
  const verdict = mayApply(tap.principalId, (await linesEnvFresh()).LINES_OWNER);
  if (!verdict.ok) {
    await tell(verdict.why);
    return;
  }

  let decisionId: string | undefined;
  try {
    decisionId = await act(tap);
  } catch (error) {
    if (error instanceof TicketRefusedError || error instanceof NotATicketError) {
      await tell(error.message);
    } else {
      // The error's name and message only: it holds no issue's words.
      console.error(`A tap failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown"}`);
      await tell("That did not finish. Tap again to finish it.");
    }
    decisionId = await decisionOf(tap.value);
  }
  if (decisionId !== undefined && tap.messageTs) await redraw(decisionId, tap.messageTs, channel, slack);
}

async function decisionOf(value: string | undefined): Promise<string | undefined> {
  const none = NONE.exec(value ?? "")?.[1];
  if (none !== undefined || !isTicketId(value)) return none;
  return (await (await theStore()).get(value))?.decisionId;
}

/** Does what was tapped, and returns the decision it was on. */
async function act(tap: Tap): Promise<string> {
  const store = await theStore();
  const by = tap.principalId;
  const at = new Date().toISOString();
  const siblings = async (decisionId: string) => (await store.list()).filter((ticket) => ticket.decisionId === decisionId).toSorted((a, b) => a.rank - b.rank);
  const keep = (ticket: Ticket, how: LabeledCase["how"], label: string | null, not: string | null) =>
    store.saveCase({ at, how, rule: ticket.rule, subject: ticket.subject, label, not, decisionId: ticket.decisionId, modelId: ticket.modelId, by });

  const none = tap.actionId === "lines:pick" ? NONE.exec(tap.value ?? "")?.[1] : undefined;
  if (none !== undefined) {
    const tickets = await siblings(none);
    const open = tickets.filter((ticket) => ticket.state === "open");
    const [top] = tickets;
    if (top === undefined || open.length !== tickets.length) throw new TicketRefusedError("This card is already answered.");
    await store.put(...open.map((ticket): Ticket => ({ ...ticket, state: "superseded" })));
    // On a Sort it says none of these fits. On a Flag or a Rate the person is not saying, so it is no case: kept as "not yes",
    // it would read as a no.
    if (top.form === undefined) await keep(top, "not-this", null, leads(tickets) ? top.pick : null);
    return none;
  }

  if (!isTicketId(tap.value)) throw new NotATicketError("That button holds no ticket.");
  const before = await store.get(tap.value);
  if (before === undefined) throw new TicketRefusedError("No such ticket.");

  if (tap.actionId === "lines:undo") {
    if (before.state !== "applied") throw new TicketRefusedError(`This ticket is ${before.state}.`);
    if (!before.undo) throw new TicketRefusedError("This one cannot be taken back.");
    await labelIssue(before, "take-label");
    await store.put({ ...before, state: "undone", undoneBy: by, undoneAt: at });
    await keep(before, "undo", null, before.pick);
    return before.decisionId;
  }

  const tickets = await siblings(before.decisionId);
  const led = leads(tickets);
  const ticket = await apply(store, before.id, { kind: "person", id: by }, (t) => labelIssue(t, "add-label"));
  // A pick that is not the one the card led with says which was wrong and which is right. A pick from a card that
  // asked says which is right. A plain yes to the card's own pick teaches nothing new.
  if (!led) await keep(ticket, "short-list", ticket.pick, null);
  else if (ticket.rank !== 0) await keep(ticket, "not-this", ticket.pick, tickets[0]?.pick ?? null);
  return ticket.decisionId;
}

/** Draws the whole Brief again, from its tickets as they stand. So a tap changes its own card and no other, and two taps at once both show. */
async function redraw(decisionId: string, ts: string, channel: string, slack: TapSlack): Promise<void> {
  const brief = await (await theStore()).briefWith(decisionId);
  if (brief === undefined) return;
  const items = await itemsOf(brief);
  const shut = await shutNow();
  for (const fold of [true, false]) {
    const { text, blocks } = briefBlocks(brief.repo, items, { waiting: brief.waiting, shut, fold });
    const response = await slack.request("chat.update", { channel, ts, text, blocks });
    if (response.error !== "invalid_blocks") return;
  }
}
