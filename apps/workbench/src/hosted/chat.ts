// The dock's chat on the hosted page, for anyone signed in and let in. Nate's words, Dec 11: "The user needs to have the ability to
// chat about what's going on in Lines and iterate with the agent to craft the rules they want." It asks one route of this
// Lines' own, which holds the sign-in, the cap, and the model: the page reaches none. eve's own channel stays closed to browsers.
//
// eve answers in words, or with a draft. A draft lands in Rules as a draft, and the next ask may change it. Only the owner's
// press of Convert accepts one, and an ask to accept is answered by code. Each answer says what it cost, and the day's total.
import type { Think } from "@wxbase/seam";

import { EVE_DRAFTED_BY } from "../agent/eve-draft.ts";
import { acceptSays } from "../ruleset/dock.ts";
import { formOf } from "../ruleset/drafts.ts";
import { inWords } from "../refused.ts";
import { whole } from "../whole.ts";
import { money } from "../ruleset/race.ts";
import type { RulesDoor } from "../ruleset/rules-door.ts";
import { isBlank, type RulesetItem } from "../ruleset/ruleset.ts";

export const CHAT = "/eve/v1/lines/chat";
/** When eve answers nothing at all. */
export const CHAT_UNREAD = "eve did not answer that. Try it in other words. Nothing changed.";
/** When its answer never comes. A draft is changed only by an answer. A model may have been asked for one all the same. */
const NO_ANSWER = whole("The chat did not answer. Your drafts are as they were. The ask may have cost all the same. Check that you are online, and ask again.");

export type Turn = { by: "person" | "agent"; text: string };
/** The talk the chat shows now, oldest first, or null where no chat is open: then an ask carries nothing said before it. */
export type Shown = () => readonly Turn[] | null;

/**
 * What the base's chat pane shows, read from the page. The pane is the talk the person sees, so New chat, a kept chat opened,
 * and a reload each send just what is there. Dec 11: Lines kept its own copy of the talk, which New chat did not clear.
 */
export const shownInPane = (doc: Pick<Document, "querySelector">): Shown => () => {
  const pane = doc.querySelector("[data-chat] [data-chat-lines]");
  if (!pane) return null;
  return [...pane.querySelectorAll("[data-chat-line]")].map((li) => ({ by: li.getAttribute("data-chat-line") === "you" ? "person" : "agent", text: li.children[1]?.textContent ?? "" }));
};
type Got = { says: string; draft: unknown; changes?: boolean; advice?: unknown; note?: unknown; costUsd: number; todayUsd: number | null };
/** The route's own limits. */
const MOST_TURNS = 20;
const MOST_TEXT = 4_000;
const MOST_ALL = 24_000;

/** The talk so far, the newest kept: as much of it as the route takes. */
export function turnsToSend(before: readonly Turn[], words: string): Turn[] {
  const kept: Turn[] = [{ by: "person", text: words }];
  let all = words.length;
  for (const t of before.toReversed()) {
    const text = t.text.slice(0, MOST_TEXT);
    if (kept.length >= MOST_TURNS || all + text.length > MOST_ALL) break;
    kept.unshift({ by: t.by, text });
    all += text.length;
  }
  return kept;
}

// Nate's words, Dec 11: "I have a budget set by month, as I've stated many times. Do not worry about daily limits or user limits."
// So there is no day's cap to show, only what was spent.
/** A sum whose last word stays with the one before it: the chat is running text, and a line that ended there left "cents." alone. */
const sum = (usd: number): string => money(usd).replace(/ (?=\S+$)/, "\u00a0");
const cost = ({ costUsd, todayUsd }: Got): string => `This ask cost ${sum(costUsd)}. ${todayUsd === null ? "Today's total could not be read." : `Today:\u00a0${sum(todayUsd)}.`}`;

type Given = {
  fetch: typeof fetch;
  door: Pick<RulesDoor, "now" | "start" | "save" | "left">;
  /** Whether who asks is the owner. */
  mine: boolean;
  shown: Shown;
  /** Hears each draft eve wrote or changed, for the Work pane's runs: shell Part 3. */
  ran?: (draft: { rule: RulesetItem["rule"]; changed: boolean }) => void;
};
export function chatThink({ fetch: get, door, mine, shown, ran }: Given): Think {
  /** What eve said, by the whole line Lines showed for it, so eve hears back its own words and not Lines' around them. */
  const said = new Map<string, string>();
  /** What Lines said when an ask failed or was refused. Neither it nor the ask it answered is talk to send. */
  const failed = new Set<string>();
  const fail = (why: string): never => {
    failed.add(why);
    throw new Error(why);
  };
  let last: string | null = null;
  /** The talk before this ask, as the pane shows it, with the ask itself left off the end where the pane has it already. */
  const before = (words: string): Turn[] => {
    const all = [...(shown() ?? [])]
      .filter((t, i, ts) => !(t.by === "agent" && failed.has(t.text)) && !(t.by === "person" && ts[i + 1]?.by === "agent" && failed.has(ts[i + 1]!.text)))
      .map((t) => (t.by === "agent" && said.has(t.text) ? { ...t, text: said.get(t.text) ?? t.text } : t));
    const end = all.at(-1);
    return end && end.by === "person" && end.text.trim() === words.trim() ? all.slice(0, -1) : all;
  };
  // A draft on this device. One in the rules' own repo is not this page's to change.
  const drafts = (): RulesetItem[] => door.now().items.filter((i) => i.state === "draft" && !i.key.startsWith("rule:") && !i.key.startsWith("sent:"));
  /** The draft an ask may change: the one open in the form, or the one the chat made last. */
  const current = () => drafts().find((d) => d.key === door.left.read().writing) ?? drafts().find((d) => d.key === last);

  return async (ask, signal) => {
    const { items, waits } = door.now();
    const code = acceptSays(ask.words, waits ? null : items.filter((i) => i.state === "draft" && !isBlank(i)), mine);
    if (code) return { says: code };
    const open = current();
    let res: Response;
    let got: Got & { why?: unknown };
    try {
      res = await get(CHAT, { method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ turns: turnsToSend(before(ask.words), ask.words), draft: open && !isBlank(open) ? open.rule : null }) });
      got = (await res.json()) as typeof got;
    } catch (e) {
      if (signal.aborted) throw e;
      return fail(NO_ANSWER);
    }
    // A refused model call is said in words, never by the error's name: dec17-refused-words. The Brief says it so; this holds it here too.
    if (!res.ok) return fail(typeof got.why === "string" ? inWords(got.why) : NO_ANSWER);
    if (typeof got.says !== "string") return null;

    const did: string[] = [];
    if (got.draft && typeof got.draft === "object") {
      // Words eve wrote are eve's, whoever began the draft.
      const rule = formOf({ ...got.draft, draftedBy: EVE_DRAFTED_BY }, EVE_DRAFTED_BY);
      const advice = Array.isArray(got.advice) ? got.advice.filter((a): a is string => typeof a === "string").slice(0, 3) : [];
      // It may have been converted, deleted, or changed by hand while eve worked. What a person did since is never written over.
      const still = open && drafts().find((d) => d.key === open.key);
      const same = still && JSON.stringify(still.rule) === JSON.stringify(open.rule);
      const change = same && (got.changes === true || isBlank(open));
      if (change) door.save(open.key, rule, still.labels, advice);
      last = change ? open.key : door.start(rule, undefined, advice);
      did.push(`${change && !isBlank(open) ? `I changed ${rule.id || "the draft"}` : `I drafted ${rule.id || "a rule"}`}. It is in Rules, a draft, and nothing changes until ${mine ? "you press" : "the owner presses"} Convert.`);
      ran?.({ rule, changed: Boolean(change && !isBlank(open)) });
      if (open && got.changes === true && !same) did.push("The draft I was changing moved meanwhile, so this one is beside it.");
      did.push(...advice);
    }
    if (typeof got.note === "string" && got.note) did.push(got.note);
    const line = [got.says.trim(), ...did, cost(got)].filter(Boolean).join(" ");
    said.set(line, got.says.trim());
    return { says: line };
  };
}
