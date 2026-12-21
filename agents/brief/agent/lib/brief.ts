// The Brief's Slack blocks. Every word here is written by hand. No generated words on a card.
// No eve import, so a test can hold it.
import { isSureNo, labelFor, type Job, type Ticket } from "@eve-lines/lane";

export type Block = Record<string, unknown>;

/** Slack: "You can include up to 50 blocks in each message". https://docs.slack.dev/reference/block-kit/blocks/ */
export const MAX_BLOCKS = 50;

/** Blocks a Brief may need besides its cards: its head, a shut file line, what Lines put on, the folded group and what is in it, what waits, and the end. */
const FRAME = 7;
/** The most blocks one card takes: its words, and its buttons. */
const CARD = 2;

/** What a card says of a signed line: where it suggests, and where it files. */
interface Held {
  readonly call: number;
  readonly file: number | null;
}

export interface BriefItem {
  /** The rule this card is for. One turned off since has no words, and no order of its own. */
  readonly job: Pick<Job, "id" | "options" | "floor"> & Partial<Pick<Job, "form" | "list" | "instructions" | "askOnly">>;
  readonly subject: string;
  /** The issue's title, or null when it could not be read. */
  readonly title: string | null;
  /** Every ticket of the one decision, top pick first. None when the rule has nothing to ask. */
  readonly tickets: readonly Ticket[];
  /** Set when the issue already carries a label the rule could put on, so there is nothing to ask. */
  readonly labeled?: boolean;
  /** False for a rule that puts no label on an issue, such as one that marks. It is told, and never asks. */
  readonly acts?: boolean;
  /** The owner's signed line for the rule, a Flag's by side, or null when none is signed. */
  readonly line?: Held | { readonly yes: Held | null; readonly no: Held | null } | null;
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
  /** True when no rule runs in the Brief, so it reads no issue for any. */
  readonly noRules?: boolean;
  /** What a model call the Gateway refused says, from refused.ts. Its rules asked on their floor. Null or unset when none was. */
  readonly refused?: string | null;
}

/**
 * The head of a Brief with no rule to run, C12, planning's call: a copy made from lines-app carries no one's yes, so its
 * owner's first Brief would say "No new issues." with issues open. The list holds only what is accepted and on, so none
 * accepted, every one off, and every one kept for when asked all look alike here: this is true of each, Phase H.
 */
export const NO_RULES = "No rule runs in the Brief now. On the Rules page, accept one that runs in the Brief, turn one on, or move one into the Brief, and the Brief reads issues for it.";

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

/** Where a card stands. "no" is a Flag's sure no: there is nothing to do, and no one is asked. */
export type CardState = "open" | "filed" | "added" | "undone" | "left" | "no" | "nothing";

export function stateOf(tickets: readonly Ticket[]): CardState {
  if (tickets.length === 0) return "nothing";
  if (tickets.some((ticket) => ticket.state === "undone")) return "undone";
  const applied = tickets.find((ticket) => ticket.state === "applied");
  if (applied !== undefined) return applied.appliedBy?.startsWith("lines:") ? "filed" : "added";
  // Its tickets stay open in the store, so it is asked about before a card is called open.
  if (tickets.some(isSureNo)) return "no";
  return tickets.some((ticket) => ticket.state === "open") ? "open" : "left";
}

/** The blocks a card takes of its own. One that needs nothing sits in the folded group. */
function room(state: CardState): number {
  if (state === "nothing" || state === "no") return 0;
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

/** What type of rule a card is for. One turned off since has only its tickets to say. */
const formOf = (item: BriefItem) => item.job.form ?? item.tickets[0]?.form;

/** The signed line a pick is held to, or null: for a Flag, its own side's. */
function heldTo(item: BriefItem, pick: string): Held | null {
  const line = item.line ?? null;
  return line !== null && "yes" in line ? (pick === "no" ? line.no : line.yes) : line;
}

/** A card's tickets in the rule's own order: yes then no, or the levels, lowest first. Never by a record's, which puts names like numbers in number order. */
function inOrder(item: BriefItem): readonly Ticket[] {
  const ids = formOf(item) === "flag" ? ["yes", "no"] : (item.job.list ?? []).map((option) => option.id);
  const place = (ticket: Ticket) => (ids.includes(ticket.pick) ? ids.indexOf(ticket.pick) : ids.length);
  return item.tickets.toSorted((a, b) => place(a) - place(b));
}

/** Slack keeps 3,000 characters of a section's words. */
const MOST_WORDS = 3000;

function section(text: string, more: Block = {}): Block {
  return { type: "section", text: { type: "mrkdwn", text: text.slice(0, MOST_WORDS) }, ...more };
}

function context(text: string): Block {
  return { type: "context", elements: [{ type: "mrkdwn", text }] };
}

/** Slack keeps 75 characters of a button's or an option's words. */
const MOST_PLAIN = 75;

function plain(text: string): Block {
  return { type: "plain_text", text: text.slice(0, MOST_PLAIN) };
}

/** A button's words around a name a person made, which is cut before the issue's number or the score is. */
function around(before: string, name: string, after: string): string {
  const room = MOST_PLAIN - before.length - after.length;
  return `${before}${name.length > room ? `${name.slice(0, Math.max(0, room - 1))}\u2026` : name}${after}`;
}

function title(item: BriefItem): string {
  return item.title === null ? "" : `, ${escape(item.title)}`;
}

/** A score as a person reads it. */
const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** An option's one sentence, as the rule has it, cut to at most `most` characters once escaped. Nothing when the rule is gone. */
function sentenceOf(item: BriefItem, pick: string, most = Infinity): string {
  const sentence = Object.hasOwn(item.job.options, pick) ? item.job.options[pick]! : null;
  if (sentence === null) return "";
  const whole = escape(sentence);
  if (whole.length <= most) return `: ${whole}`;
  let cut = sentence.slice(0, Math.max(0, most));
  while (cut !== "" && escape(cut).length >= most) cut = cut.slice(0, -1);
  return `: ${escape(cut)}\u2026`;
}

/** The option and its one sentence, as the rule has it. */
const meaning = (item: BriefItem, pick: string): string => `*${pick}*${sentenceOf(item, pick)}`;

/** What Lines thinks, how sure it is, and why it asks: the owner's signed line puts a label on by itself only at its number. */
function why(item: BriefItem, top: Ticket, shut: readonly string[]): string {
  const rule = spoken(item.job.id);
  const line = heldTo(item, top.pick);
  const flag = formOf(item) === "flag";
  const no = flag && top.pick === "no";
  if (top.floor) return (item.line ?? null) === null ? `No line is signed for ${rule}, so Lines asks you about every issue.` : "Lines has no answer from its model this time, so it asks you.";
  const thinks = top.probability === null ? `Lines thinks *${top.pick}*, but did not say how sure.` : `Lines thinks *${top.pick}*, ${percent(top.probability)} sure.`;
  // A Flag is signed one side at a time, and a side with no line always asks.
  if (flag && line === null) return `${thinks} You have signed no line for a *${top.pick}* on ${rule}, so it asks you. You can sign one on the Rules page.`;
  // band() looks at these first, before an option set to always ask, and holds them at any score. A Flag's no does nothing, so it needs neither.
  if (!no && (!top.undo || top.outsideEffect)) {
    const noUndo = `${flag ? `A yes on ${rule}` : rule} has no Undo`;
    const because = top.undo ? `What ${flag ? `a yes on ${rule}` : rule} does reaches outside Lines` : top.outsideEffect ? `${noUndo}, and what it does reaches outside Lines` : noUndo;
    return `${thinks} ${because}, so it always asks you.`;
  }
  if (line !== null && line.file !== null && top.probability !== null && top.probability >= line.file && item.job.askOnly?.includes(top.pick)) return `${thinks} You set *${top.pick}* to always ask, so it asks you.`;
  if (no) return line?.file == null ? `${thinks} Your signed line for a no on ${rule} always asks you.` : `${thinks} Your signed line for a no on ${rule} settles it without you only at ${percent(line.file)} sure or more, so it asks you.`;
  const signed = `Your signed line for ${flag ? `a yes on ${rule}` : rule}`;
  if (item.shut === true || shut.includes(item.job.id)) return `${thinks} ${rule} stopped putting labels on by itself after 3 of its last 20 were taken back, so it asks you.`;
  if (line === null || line.file === null) return `${thinks} ${signed} never puts a label on by itself, so it asks you.`;
  return `${thinks} ${signed} puts a label on by itself only at ${percent(line.file)} sure or more, so it asks you.`;
}

/** The label a Flag's yes puts on: the rule's own name, as the lane says it. */
const yesLabelOf = (item: BriefItem): string => labelFor({ rule: item.job.id, form: "flag", pick: "yes" }) ?? "";

/** A card's last line: what a press does, and whether Lines can take it back. The stored ticket says, as the tap reads it. */
function foot(item: BriefItem, top: Ticket): string {
  if (formOf(item) !== "flag") return `_A button puts that label on the issue on GitHub, as you. ${top.undo ? "Undo takes it off." : "Lines cannot take it off again."}_`;
  return `_Yes puts the label ${yesLabelOf(item)} on the issue on GitHub, as you. No puts nothing on. ${top.undo ? "Undo takes either back." : "Lines cannot take either back."}_`;
}

/** The name a card goes by: the rule, and the issue. */
function cardName(item: BriefItem): string {
  const rule = spoken(item.job.id);
  return `*${rule.charAt(0).toUpperCase()}${rule.slice(1)}${formOf(item) === "flag" ? "," : " of"} ${issueNumber(item.subject)}*${title(item)}`;
}

/** The button that leaves an issue as it is: the person is not saying. It is never a no, nor any level. */
const leave = (decisionId: string, number: string): Block => ({ type: "button", action_id: "lines:pick", text: plain(`Leave ${number} as it is`), value: `none:${decisionId}` });

/**
 * A Flag's or a Rate's card that waits: what it asks, what Lines thinks and why it asks you, and a button for every answer,
 * always in the rule's own order, yes then no, or the lowest level first. The one Lines suggests is marked with its score.
 */
function scaleCard(item: BriefItem, shut: readonly string[]): Block[] {
  const [top] = item.tickets as [Ticket, ...Ticket[]];
  const flag = formOf(item) === "flag";
  const number = issueNumber(item.subject);
  const tickets = inOrder(item);
  const suggested = (ticket: Ticket) => leads(item.tickets) && ticket.id === top.id;
  const score = (ticket: Ticket) => (suggested(ticket) && ticket.probability !== null ? `, ${percent(ticket.probability)}` : "");
  const named = (ticket: Ticket) => (flag ? (ticket.pick === "yes" ? "Yes" : "No") : ticket.pick);
  // What it asks comes before what Lines thinks, which is an answer to it.
  const asks = item.job.instructions === undefined ? [] : [escape(item.job.instructions)];
  const text = (most: number) => [cardName(item), ...asks, why(item, top, shut), ...(flag ? [] : ["Lowest first:"]), ...tickets.map((t) => `\u2022 *${named(t)}*${score(t)}${sentenceOf(item, t.pick, most)}`), foot(item, top)].join("\n");
  // Slack keeps 3,000 characters. Seven long sentences share what room there is, so the last level and the foot are never cut.
  const whole = text(Infinity);
  const room = Math.floor((MOST_WORDS - text(0).length) / Math.max(1, tickets.length));
  const button = (ticket: Ticket): Block => ({
    type: "button",
    action_id: `lines:apply:${ticket.rank}`,
    text: plain(flag ? (ticket.pick === "yes" ? around(`Yes${score(ticket)}: put `, yesLabelOf(item), ` on ${number}`) : `No${score(ticket)}: put nothing on ${number}`) : around("Put ", ticket.pick, ` on ${number}${score(ticket)}`)),
    value: ticket.id,
    ...(suggested(ticket) ? { style: "primary" } : {}),
  });
  return [
    section(whole.length <= MOST_WORDS ? whole : text(Math.max(0, room)), { block_id: `lines:card:${top.decisionId}` }),
    { type: "actions", block_id: `lines:${top.decisionId}`, elements: [...tickets.map(button), leave(top.decisionId, number)] },
  ];
}

/**
 * A Sort's card that waits. On the card itself: what Lines thinks and how sure, why it asks, what each option shown means in its
 * one sentence, a button for each that says which label goes on which issue, and one to leave the issue as it is. Every
 * other option is behind one list, each with the start of its sentence.
 */
function openCard(item: BriefItem, shut: readonly string[]): Block[] {
  if (formOf(item) === "flag" || formOf(item) === "rate") return scaleCard(item, shut);
  const lead = leads(item.tickets);
  const [top] = item.tickets as [Ticket, ...Ticket[]];
  const number = issueNumber(item.subject);
  const shown = item.tickets.slice(0, lead ? 1 : 3);
  // Slack keeps 100 options in a list.
  const rest = item.tickets.slice(shown.length, shown.length + 100);
  const text = [cardName(item), why(item, top, shut), ...shown.map((ticket) => `\u2022 ${meaning(item, ticket.pick)}`), foot(item, top)].join("\n");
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
        leave(top.decisionId, number),
      ],
    },
  ];
}

/** A card that is answered: what is on GitHub now, and a button to take it off where there is something to take back. */
function doneCard(item: BriefItem): Block {
  const number = issueNumber(item.subject);
  const rule = spoken(item.job.id);
  const done = item.tickets.find((ticket) => ticket.state === "applied" || ticket.state === "undone");
  const flag = formOf(item) === "flag";
  if (done === undefined && flag) return section(`You left ${rule} unanswered for ${number}${title(item)}. No label went on.`);
  if (done === undefined) return section(`You left the ${rule} of ${number}${item.title === null ? "" : `, ${escape(item.title)},`} as it is. No label went on.`);
  const byLines = done.appliedBy?.startsWith("lines:") === true;
  const [top] = item.tickets;
  const thought = top === undefined || top.floor || top.id === done.id ? "" : ` Lines had thought ${top.pick}.`;
  // What it put on, or null: a person's no on a Flag puts on nothing, and taking it back takes off nothing.
  const label = labelFor(done);
  let words: string;
  if (label === null) {
    words = done.state === "undone" ? `You took back your no to ${rule} for ${number}.` : `You said *no* to ${rule} for ${number}${title(item)}. No label went on.${thought}\n_${meaning(item, done.pick)}_`;
  } else if (done.state === "undone") {
    const undos = item.undos ?? 0;
    words = byLines
      ? `You took *${label}* off ${number} on GitHub. Lines counts it: ${undos} of ${rule}'s last 20 taken back. At 3, ${rule} stops putting labels on by itself until you reopen it.`
      : `You took *${label}* off ${number} on GitHub.`;
  } else if (byLines) {
    const sure = done.probability === null ? "" : ` ${percent(done.probability)} sure`;
    const file = heldTo(item, done.pick)?.file ?? null;
    const line = file !== null ? `, and your signed line for ${flag ? `a yes on ${rule}` : rule} puts it on at ${percent(file)} or more` : "";
    words = `Put *${label}* on ${number}${title(item)}.${sure}${line}.\n_${meaning(item, done.pick)}_`;
  } else {
    words = `You put *${label}* on ${number} on GitHub.${thought}\n_${meaning(item, done.pick)}_`;
  }
  const undo = done.state === "applied" && done.undo;
  return section(words, undo ? { accessory: { type: "button", action_id: "lines:undo", text: plain(label === null ? `Take back your no on ${number}` : around("Take ", label, ` off ${number}`)), value: done.id } } : {});
}

/** The cards that need nothing, in one folded group. */
function nothingGroup(items: readonly BriefItem[], fold: boolean): Block[] {
  if (items.length === 0) return [];
  const lines = new Map<string, string[]>();
  for (const item of items) {
    const name = spoken(item.job.id);
    const [top] = item.tickets;
    const says = item.labeled ? "already labeled" : item.tickets.some(isSureNo) ? "a sure no, so nothing went on and no one is asked" : top === undefined ? (item.line ? "adds nothing" : "no line is signed, so it adds nothing") : leads(item.tickets) ? `looks like *${top.pick}*` : "not sure";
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
  /** A Flag's sure noes: nothing to do, and no one asked. */
  readonly sureNo: number;
  readonly asking: number;
  readonly waiting: number;
}

export function briefCounts(items: readonly BriefItem[], waiting: number): BriefCounts {
  const of = (state: CardState) => items.filter((item) => standing(item) === state).length;
  return { issues: new Set(items.map((item) => item.subject)).size, cards: items.length, filed: of("filed"), sureNo: items.filter((item) => stateOf(item.tickets) === "no").length, asking: of("open"), waiting };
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
    else if (state !== "nothing" && state !== "no" && state !== "filed") blocks.push(doneCard(item));
  }
  blocks.push(...nothingGroup(by("nothing", "no"), options.fold ?? true));
  if (waiting > 0) blocks.push(context(`${waiting} more ${waiting === 1 ? "issue waits" : "issues wait"} for the next Brief.`));
  blocks.push(context("That is all of it."));
  return { text: `Brief for ${repo}. ${head}`, blocks };
}
