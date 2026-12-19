// Posts one Brief, however it was started: by the owner's mention, or by the morning schedule.
import type { CallLogEntry } from "@eve-lines/lane";

import { briefBlocks, briefCounts, type Block, type BriefCounts } from "./brief";
import { jobs } from "./jobs";
import { itemsOf, morningBrief, shutNow } from "./morning";
import { refusalOf } from "./refused";
import { theStore } from "./store";

export type Send = (message: { readonly text: string; readonly blocks: Block[] }) => Promise<{ readonly ok?: boolean; readonly error?: unknown }>;

/** An error whose words a person may read: they hold nothing of an issue's. */
export class BriefError extends Error {
  override readonly name = "BriefError";
}

/**
 * Posts the Brief, and says what it held, as counts alone. By a mention or by the morning, both through here: with no rule
 * in the Brief, its head says so, and what to do on the Rules page.
 */
export async function postBrief(send: Send, rules: readonly unknown[] = jobs): Promise<BriefCounts> {
  const calls: CallLogEntry[] = [];
  const brief = await morningBrief(new Date(), (entry) => calls.push(entry));
  const modelRefused = refusalOf(calls);
  const items = await itemsOf(brief);
  const shut = await shutNow();
  let refused: unknown;
  // A Slack that refuses the folding block still gets its Brief.
  for (const fold of [true, false]) {
    const response = await send(briefBlocks(brief.repo, items, { waiting: brief.waiting, shut, fold, noRules: rules.length === 0, refused: modelRefused }));
    if (response.ok) {
      // Saved only once it is posted. An issue counts as asked when a saved Brief holds it, so a Brief that never
      // reached Slack loses nothing: the next one asks again.
      await (await theStore()).saveBrief(brief);
      return briefCounts(items, brief.waiting);
    }
    refused = response.error;
    if (refused !== "invalid_blocks") break;
  }
  throw new BriefError(`Slack refused the Brief: ${String(refused)}.`);
}

/** True when a mention is the word brief and nothing else. Anything more is a chat. */
export function asksForBrief(text: string): boolean {
  return /^brief[.!?]*$/i.test(text.replace(/<@[A-Z0-9]+(?:\|[^>]*)?>/g, "").trim());
}

let running = false;

/** The owner's mention of the word brief. No model reads it. */
export async function briefOnAsk(send: Send, tell: (text: string) => Promise<unknown>): Promise<void> {
  if (running) {
    await tell("A Brief is already on its way.");
    return;
  }
  running = true;
  try {
    await postBrief(send);
  } catch (error) {
    console.error(`The Brief did not post: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown"}`);
    const why = error instanceof Error && ["BriefError", "GitHubError", "OutsideRefusedError", "StoreError"].includes(error.name) ? ` ${error.message}` : "";
    await tell(`The Brief did not post.${why} Mention me with the word brief to try again.`);
  } finally {
    running = false;
  }
}

/** The morning run's one log line on a good run: counts alone. */
export function morningSaid(held: BriefCounts): string {
  return `The morning Brief posted: ${held.issues} issues, ${held.cards} cards, ${held.filed} labels put on by itself, ${held.sureNo} sure no with nothing to do, ${held.asking} questions, ${held.waiting} left for the next.`;
}
