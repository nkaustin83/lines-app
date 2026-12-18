// The Brief's Slack blocks. Every word here is written by hand. No generated words on a card.
// No eve import, so a test can hold it.
import type { Job, Ticket } from "@eve-lines/lane";

export type Block = Record<string, unknown>;

/** Slack: "You can include up to 50 blocks in each message". https://docs.slack.dev/reference/block-kit/blocks/ */
export const MAX_BLOCKS = 50;

/** Blocks a Brief may need besides its cards: its head, a shut file line, what Lines put on, the folded group and what is in it, what waits, and the end. */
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
  /** The owner's signed line for the rule, as the Brief acts on it, or null when none is signed. */
  readonly line?: { readonly call: number; readonly file: number | null } | null;
  /** Of the app's last 20 filings for the rule, how many were taken back, as the undo guard counts them. */
  readonly undos?: number;
  /** True when the undo guard has shut the rule's file line. */
  readonly shut?: boolean;
}

export interface BriefOptions {
  /** New issues left for the next Brief. */
  readonly waiting?: number;
  /** False draws the folded group flat, for a Slack that refuses the folding block. */
  readonly fold?: boolean;
  /** Rules whose file line the undo guard has shut. */
  readonly shut?: readonly string[];
  /** True when no rule is accepted, so the Brief reads no issue for any. */
  readonly noRules?: boolean;
  /** What a model call the Gateway refused says, from refused.ts. Its rules asked on their floor. Null or unset when none was. */
  readonly refused?: string | null;
}

/**
 * The head of a Brief with no rule to run, C12, planning's call: a copy made from lines-app carries no one's yes, so its
 * owner's first Brief would say "No new issues." with issues open.
 */
export const NO_RULES = "No rule is accepted yet. Accept one on the Rules page, and the Brief reads issues for it.";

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
  return item.title === null ? "" : `, ${escape(item.title)}`;
}

/** A score as a person reads it. */
const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** The option and its one sentence, as the rule has it. */
function meaning(item: BriefItem, pick: string): string {
  const sentence = item.job.options[pick];
  return sentence === undefined ? `*${pick}*` : `*${pick}*: ${escape(sentence)}`;
}

/** What Lines thinks, how sure it is, and why it asks: the owner's signed line puts a label on by itself only at its number. */
function why(item: BriefItem, top: Ticket, shut: readonly string[]): string {
  const rule = spoken(item.job.id);
  const line = item.line ?? null;
  if (top.floor) return line === null ? `No line is signed for ${rule}, so Lines asks you about every issue.` : "Lines has no answer from its model this time, so it asks you.";
  const thinks = top.probability === null ? `Lines thinks *${top.pick}*, but did not say how sure.` : `Lines thinks *${top.pick}*, ${percent(top.probability)} sure.`;
  if (item.shut === true || shut.includes(item.job.id)) return `${thinks} ${rule} stopped putting labels on by itself after 3 of its last 20 were taken back, so it asks you.`;
  if (line === null || line.file === null) return `${thinks} Your signed line for ${rule} never puts a label on by itself, so it asks you.`;
  return `${thinks} Your signed line for ${rule} puts a label on by itself only at ${percent(line.file)} sure or more, so it asks you.`;
}

const BUTTONS = "A button puts that label on the issue on GitHub, as you. Undo takes it off.";

/** The name a card goes by: the rule, and the issue. */
function cardName(item: BriefItem): string {
  const rule = spoken(item.job.id);
  return `*${rule.charAt(0).toUpperCase()}${rule.slice(1)} of ${issueNumber(item.subject)}*${title(item)}`;
}

/**
 * A card that waits. On the card itself: what Lines thinks and how sure, why it asks, what each option shown means in its
 * one sentence, a button for each that says which label goes on which issue, and one to leave the issue as it is. Every
 * other option is behind one list, each with the start of its sentence.
 */
function openCard(item: BriefItem, shut: readonly string[]): Block[] {
  const lead = leads(item.tickets);
  const [top] = item.tickets as [Ticket, ...Ticket[]];
  const number = issueNumber(item.subject);
  const shown = item.tickets.slice(0, lead ? 1 : 3);
  // Slack keeps 100 options in a list.
  const rest = item.tickets.slice(shown.length, shown.length + 100);
  const text = [cardName(item), why(item, top, shut), ...shown.map((ticket) => `\u2022 ${meaning(item, ticket.pick)}`), `_${BUTTONS}_`].join("\n");
  return [
    section(text, {
      block_id: `lines:card:${top.decisionId}`,
      ...(rest.length > 0
        ? {
            accessory: {
              type: "static_select",
              action_id: "lines:pick",
              placeholder: plain(`Another ${spoken(item.job.id)}`),
              options: rest.map((ticket) => ({ text: plain(`${ticket.pick}: ${item.job.options[ticket.pick] ?? ""}`), value: ticket.id })),
            },
          }
        : {}),
    }),
    {
      type: "actions",
      block_id: `lines:${top.decisionId}`,
      elements: [
        ...shown.map((ticket) => ({
          type: "button",
          action_id: `lines:apply:${ticket.rank}`,
          text: plain(`Put ${ticket.pick} on ${number}`),
          value: ticket.id,
          ...(lead ? { style: "primary" } : {}),
        })),
        { type: "button", action_id: "lines:pick", text: plain(`Leave ${number} as it is`), value: `none:${top.decisionId}` },
      ],
    },
  ];
}

/** A card that is answered: what is on GitHub now, and a button to take it off where there is something to take back. */
function doneCard(item: BriefItem): Block {
  const number = issueNumber(item.subject);
  const rule = spoken(item.job.id);
  const done = item.tickets.find((ticket) => ticket.state === "applied" || ticket.state === "undone");
  if (done === undefined) return section(`You left the ${rule} of ${number}${item.title === null ? "" : `, ${escape(item.title)},`} as it is. No label went on.`);
  const byLines = done.appliedBy?.startsWith("lines:") === true;
  const [top] = item.tickets;
  let words: string;
  if (done.state === "undone") {
    const undos = item.undos ?? 0;
    words = byLines
      ? `You took *${done.pick}* off ${number} on GitHub. Lines counts it: ${undos} of ${rule}'s last 20 taken back. At 3, ${rule} stops putting labels on by itself until you reopen it.`
      : `You took *${done.pick}* off ${number} on GitHub.`;
  } else if (byLines) {
    const sure = done.probability === null ? "" : ` ${percent(done.probability)} sure`;
    const line = item.line?.file != null ? `, and your signed line for ${rule} puts it on at ${percent(item.line.file)} or more` : "";
    words = `Put *${done.pick}* on ${number}${title(item)}.${sure}${line}.\n_${meaning(item, done.pick)}_`;
  } else {
    const thought = top === undefined || top.floor || top.id === done.id ? "" : ` Lines had thought ${top.pick}.`;
    words = `You put *${done.pick}* on ${number} on GitHub.${thought}\n_${meaning(item, done.pick)}_`;
  }
  const undo = done.state === "applied" && done.undo;
  return section(words, undo ? { accessory: { type: "button", action_id: "lines:undo", text: plain(`Take ${done.pick} off ${number}`), value: done.id } } : {});
}

/** The cards that need nothing, in one folded group. */
function nothingGroup(items: readonly BriefItem[], fold: boolean): Block[] {
  if (items.length === 0) return [];
  const lines = new Map<string, string[]>();
  for (const item of items) {
    const name = spoken(item.job.id);
    const [top] = item.tickets;
    const says = item.labeled ? "already labeled" : top === undefined ? (item.line ? "adds nothing" : "no line is signed, so it adds nothing") : leads(item.tickets) ? `looks like *${top.pick}*` : "not sure";
    const why = `*${name}*: ${says}.`;
    lines.set(why, [...(lines.get(why) ?? []), issueNumber(item.subject)]);
  }
  const words = [...lines].map(([why, numbers]) => `${why} ${numbers.join(", ")}`).join("\n");
  const name = `Needs nothing from you: ${items.length}`;
  if (!fold) return [section(`${name}\n${words}`)];
  // https://docs.slack.dev/reference/block-kit/blocks/container-block/
  return [{ type: "container", title: { type: "plain_text", text: name }, is_collapsible: true, default_collapsed: true, child_blocks: [section(words)] }];
}

/** What a posted Brief held, as counts alone: never an issue's number, title, or words, nor anyone's name. */
export interface BriefCounts {
  readonly issues: number;
  readonly cards: number;
  readonly filed: number;
  readonly asking: number;
  readonly waiting: number;
}

export function briefCounts(items: readonly BriefItem[], waiting: number): BriefCounts {
  const of = (state: CardState) => items.filter((item) => standing(item) === state).length;
  return { issues: new Set(items.map((item) => item.subject)).size, cards: items.length, filed: of("filed"), asking: of("open"), waiting };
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
  const filed = by("filed");
  const issues = new Set(items.map((item) => item.subject)).size;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const put = filed.length > 0 ? ` Lines put ${plural(filed.length, "label", "labels")} on by itself, on lines you signed.` : "";
  const needs = count > 0 ? ` ${plural(count, "question needs", "questions need")} you.` : " Nothing needs you.";
  const head = items.length > 0 ? `${plural(issues, "issue", "issues")}.${put}${needs}` : options.noRules ? NO_RULES : "No new issues.";

  const blocks: Block[] = [section(`*Brief for ${escape(repo)}.* ${head}`)];
  if (options.refused) blocks.push(context(escape(options.refused)));
  const shut = options.shut ?? [];
  if (shut.length > 0) {
    const names = shut.map((rule) => `*${spoken(rule)}*`).join(", ");
    blocks.push(context(`${names} stopped filing by itself: 3 of its last 20 were undone. It asks now, until you reopen it.`));
  }
  if (filed.length > 0) blocks.push(section("*Lines put these on by itself*"), ...filed.map(doneCard));
  for (const item of items) {
    const state = standing(item);
    if (state === "open") blocks.push(...openCard(item, shut));
    else if (state !== "nothing" && state !== "filed") blocks.push(doneCard(item));
  }
  blocks.push(...nothingGroup(by("nothing"), options.fold ?? true));
  if (waiting > 0) blocks.push(context(`${waiting} more ${waiting === 1 ? "issue waits" : "issues wait"} for the next Brief.`));
  blocks.push(context("That is all of it."));
  return { text: `Brief for ${repo}. ${head}`, blocks };
}
