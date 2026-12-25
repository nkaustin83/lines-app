// Posts one Brief, however it was started: by the owner's mention, or by the morning schedule.
import type { BriefRecord, CallLogEntry } from "@eve-lines/lane";

import { gaveNoAnswer } from "../../../../apps/workbench/server/no-answer.ts";
import { briefBlocks, briefCounts, type Block, type BriefCounts } from "./brief";
import { jobs } from "./jobs";
import { itemsOf, morningBrief, shutNow } from "./morning";
import { refusalOf } from "./refused";
import { answersAgain, theStore } from "./store";

export type Send = (message: { readonly text: string; readonly blocks: Block[] }) => Promise<{ readonly ok?: boolean; readonly error?: unknown }>;

/** An error whose words a person may read: they hold nothing of an issue's. */
export class BriefError extends Error {
  override readonly name = "BriefError";
}

/**
 * Slack has the Brief, and Lines could not keep it, or does not know whether it did: a save that got no answer may have been done. Never
 * said as a Brief that did not post.
 */
export class BriefNotKeptError extends Error {
  override readonly name = "BriefNotKeptError";
  constructor(mayBeKept: boolean, options?: ErrorOptions) {
    super(`The Brief posted, but ${mayBeKept ? "it may not be kept" : "Lines could not keep it"}. The next one may ask the same again.`, options);
  }
}

/** How long Lines waits after each save that failed before the next one, and when it begins no more: about a minute in all. */
const AGAIN_MS = [2_000, 5_000, 10_000];
const LAST_BEGINS_MS = 50_000;

/**
 * Keeps a Brief that Slack has. A save that got no answer may have been done, and one sent again would be there twice, so each one after
 * the first looks for the Brief before it saves it.
 */
async function keepPosted(brief: BriefRecord): Promise<void> {
  const began = Date.now();
  let failed: unknown;
  /** The last save got no answer. A look that fails says nothing either way. */
  let mayBeKept = false;
  for (const wait of [0, ...AGAIN_MS]) {
    if (Date.now() - began + wait > LAST_BEGINS_MS) break;
    if (wait > 0) await new Promise((soon) => setTimeout(soon, wait));
    try {
      const store = await theStore();
      const there = wait > 0 && (await store.briefs()).some((one) => one.at === brief.at && one.repo === brief.repo);
      if (there) return;
      try {
        await store.saveBrief(brief);
        return;
      } catch (error) {
        mayBeKept = gaveNoAnswer(error);
        throw error;
      }
    } catch (error) {
      failed = error;
    }
  }
  throw new BriefNotKeptError(mayBeKept, { cause: failed });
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
      await keepPosted(brief);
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
    await answersAgain();
    await postBrief(send);
  } catch (error) {
    if (error instanceof BriefNotKeptError) {
      console.error(`${error.message} ${error.cause instanceof Error ? error.cause.name : "unknown"}`);
      await tell(error.message);
      return;
    }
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
