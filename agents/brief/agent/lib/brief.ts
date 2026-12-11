// The Brief's Slack blocks. Every word here is written by hand. No generated words on a card.
// No eve import, so a test can hold it.
import type { Job, Ticket } from "@eve-lines/lane";

export type Block = Record<string, unknown>;

/** Slack: "You can include up to 50 blocks in each message". https://docs.slack.dev/reference/block-kit/blocks/ */
export const MAX_BLOCKS = 50;

/** Blocks a Brief may need besides its cards: its head, a shut file line, Filed for you, the folded group and what is in it, what waits, and the end. */
const FRAME = 7;
/** The most blocks one card takes: its words, and its buttons. */
const CARD = 2;

export interface BriefItem {
  /** The rule this card is for. */
  readonly job: Pick<Job, "id" | "options" | "floor">;
  readonly subject: string;
  /** The issue's title, or null when it could not be read. */
  readonly title: string | null;
  /** Every ticket of the one decision, top pick first. None when the rule has nothing to ask. */
  readonly tickets: readonly Ticket[];
  /** Set when the issue already carries one of the rule's labels, so there is nothing to ask. */
  readonly labeled?: boolean;
  /** False for a rule that puts no label on an issue, such as a flag. It is told, and never asks. */
  readonly acts?: boolean;
}

export interface BriefOptions {
  /** New issues left for the next Brief. */
  readonly waiting?: number;
  /** False draws the folded group flat, for a Slack that refuses the folding block. */
  readonly fold?: boolean;
  /** Rules whose file line the undo guard has shut. */
  readonly shut?: readonly string[];
}

/** Slack mrkdwn needs &, <, and > escaped in text we did not write. */
function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function issueNumber(subject: string): string {
  return subject.slice(subject.indexOf("#"));
}

/** The rule's id as a person says it. */
function spoken(rule: string): string {
  return rule.replace(/-/g, " ");
}

/** How many issues one Brief has room for, when each may ask `rules` cards. */
export function issuesThatFit(rules: number): number {
  return Math.max(1, Math.floor((MAX_BLOCKS - FRAME) / (CARD * Math.max(1, rules))));
}

/** Where a card stands. */
export type CardState = "open" | "filed" | "added" | "undone" | "left" | "nothing";

export function stateOf(tickets: readonly Ticket[]): CardState {
  if (tickets.length === 0) return "nothing";
  if (tickets.some((ticket) => ticket.state === "undone")) return "undone";
  const applied = tickets.find((ticket) => ticket.state === "applied");
  if (applied !== undefined) return applied.appliedBy?.startsWith("lines:") ? "filed" : "added";
  return tickets.some((ticket) => ticket.state === "open") ? "open" : "left";
}

/** The blocks a card takes of its own. One that needs nothing sits in the folded group. */
function room(state: CardState): number {
  if (state === "nothing") return 0;
  return state === "open" ? CARD : 1;
}

/** Where an item stands in the Brief: a rule that adds no label needs nothing, whatever it decided. */
function standing(item: BriefItem): CardState {
  return item.acts === false ? "nothing" : stateOf(item.tickets);
}

/** The top pick leads the card only when a signed line backs it. Otherwise the card asks. */
export function leads(tickets: readonly Ticket[]): boolean {
  return tickets[0] !== undefined && tickets[0].band !== "unsure";
}

/** What was done, in one line. */
export function doneWords(ticket: Ticket): string {
  const number = issueNumber(ticket.subject);
  return ticket.state === "undone" ? `Took *${ticket.pick}* off ${number}.` : `Added *${ticket.pick}* to ${number}.`;
}

function section(text: string, more: Block = {}): Block {
  return { type: "section", text: { type: "mrkdwn", text: text.slice(0, 3000) }, ...more };
}

function context(text: string): Block {
  return { type: "context", elements: [{ type: "mrkdwn", text }] };
}

function plain(text: string): Block {
  // Slack keeps 75 characters of a button's or an option's words.
  return { type: "plain_text", text: text.slice(0, 75) };
}

function title(item: BriefItem): string {
  return item.title === null ? "" : ` ${escape(item.title)}`;
}

/** A card that waits: what it leads with, up to three buttons, and every other option behind one list. */
function openCard(item: BriefItem): Block[] {
  const lead = leads(item.tickets);
  const [top] = item.tickets as [Ticket, ...Ticket[]];
  const shown = item.tickets.slice(0, lead ? 1 : 3);
  // Slack keeps 100 options in a list, and one is kept for none of them.
  const rest = item.tickets.slice(shown.length, shown.length + 99);
  const about = `The ${spoken(item.job.id)} of *${issueNumber(item.subject)}*${title(item)}`;
  const text = lead ? `Looks like *${top.pick}*. ${item.job.options[top.pick] ?? ""}\n${about}` : `*Which label fits?* ${about}`;
  return [
    section(text, {
      block_id: `lines:card:${top.decisionId}`,
      accessory: {
        type: "static_select",
        action_id: "lines:pick",
        placeholder: plain(lead ? "Not this" : rest.length > 0 ? "Something else" : "None fits"),
        options: [
          ...rest.map((ticket) => ({ text: plain(`Add ${ticket.pick}`), value: ticket.id })),
          { text: plain("None of these"), value: `none:${top.decisionId}` },
        ],
      },
    }),
    {
      type: "actions",
      block_id: `lines:${top.decisionId}`,
      elements: shown.map((ticket) => ({
        type: "button",
        action_id: `lines:apply:${ticket.rank}`,
        text: plain(`Add ${ticket.pick}`),
        value: ticket.id,
        ...(lead ? { style: "primary" } : {}),
      })),
    },
  ];
}

/** A card that is answered: one line, with Undo where there is something to take back. */
function doneCard(item: BriefItem): Block {
  const done = item.tickets.find((ticket) => ticket.state === "applied" || ticket.state === "undone");
  if (done === undefined) return section(`Left the ${spoken(item.job.id)} of ${issueNumber(item.subject)} as it is.${title(item)}`);
  const undo = done.state === "applied" && done.undo;
  return section(`${doneWords(done)}${title(item)}`, undo ? { accessory: { type: "button", action_id: "lines:undo", text: plain("Undo"), value: done.id } } : {});
}

/** The cards that need nothing, in one folded group. */
function nothingGroup(items: readonly BriefItem[], fold: boolean): Block[] {
  if (items.length === 0) return [];
  const lines = new Map<string, string[]>();
  for (const item of items) {
    const name = spoken(item.job.id);
    const [top] = item.tickets;
    const says = item.labeled ? "already labeled" : top === undefined ? "adds nothing" : leads(item.tickets) ? `looks like *${top.pick}*` : "not sure";
    const why = `*${name}*: ${says}.`;
    lines.set(why, [...(lines.get(why) ?? []), issueNumber(item.subject)]);
  }
  const words = [...lines].map(([why, numbers]) => `${why} ${numbers.join(", ")}`).join("\n");
  const name = `Needs nothing from you: ${items.length}`;
  if (!fold) return [section(`${name}\n${words}`)];
  // https://docs.slack.dev/reference/block-kit/blocks/container-block/
  return [{ type: "container", title: { type: "plain_text", text: name }, is_collapsible: true, default_collapsed: true, child_blocks: [section(words)] }];
}

export function briefBlocks(repo: string, all: readonly BriefItem[], options: BriefOptions = {}): { text: string; blocks: Block[] } {
  // Whole issues, oldest first, while there is room. Morning asks no more than fit, so this holds only as a stop.
  const items: BriefItem[] = [];
  let left = MAX_BLOCKS - FRAME;
  let waiting = options.waiting ?? 0;
  for (const subject of new Set(all.map((item) => item.subject))) {
    const of = all.filter((item) => item.subject === subject);
    const needs = of.reduce((sum, item) => sum + room(standing(item)), 0);
    if (needs > left) waiting += 1;
    else {
      left -= needs;
      items.push(...of);
    }
  }

  const by = (...states: CardState[]) => items.filter((item) => states.includes(standing(item)));
  const count = by("open").length;
  const head =
    count > 0 ? `${count} ${count === 1 ? "decision" : "decisions"}.` : items.length > 0 ? "Nothing left to decide." : "No new issues.";
  const filed = by("filed");

  const blocks: Block[] = [section(`*Brief for ${escape(repo)}.* ${head}`)];
  const shut = options.shut ?? [];
  if (shut.length > 0) {
    const names = shut.map((rule) => `*${spoken(rule)}*`).join(", ");
    blocks.push(context(`${names} stopped filing by itself: 3 of its last 20 were undone. It asks now, until you reopen it.`));
  }
  if (filed.length > 0) blocks.push(section("*Filed for you*"), ...filed.map(doneCard));
  for (const item of items) {
    const state = standing(item);
    if (state === "open") blocks.push(...openCard(item));
    else if (state !== "nothing" && state !== "filed") blocks.push(doneCard(item));
  }
  blocks.push(...nothingGroup(by("nothing"), options.fold ?? true));
  if (waiting > 0) blocks.push(context(`${waiting} more ${waiting === 1 ? "issue waits" : "issues wait"} for the next Brief.`));
  blocks.push(context("That is all of it."));
  return { text: `Brief for ${repo}. ${head}`, blocks };
}
