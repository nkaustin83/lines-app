// A draft sent to the owner, taken in by Keep writing or Convert as the owner's own. The server lets it go first, and only then is it
// the owner's draft on this device, so a take that was refused opens nothing and makes no second copy.
//
// The words are never lost. They are kept on this device from before the take is asked for until it is known what became of it: a page
// closed on the way, or one that could not tell and was reloaded, gives them back the next time the drafts are read and it is not there.
//
// What opens is what the page showed. A draft sent again keeps its id, and the server lets it go only as the page read it. So newer words
// are never taken, or deleted, before the owner has seen them.
import type { Rule } from "@eve-lines/shapes";

import type { Inbox } from "../hosted/hosted-place.ts";
import { NOT_THERE } from "./asks.ts";
import { formOf, labelsOf, type RulesetDrafts } from "./drafts.ts";
import type { Labels } from "./ruleset.ts";

export const NO_ANSWER = "This Lines did not answer. The draft is still here, so try again.";
export const CANNOT_TELL = "This Lines did not answer, so Lines could not tell whether the draft was taken in. Reload this page to see. Its words are kept on this device until then.";
export const CANNOT_TELL_DELETED = "This Lines did not answer, so Lines could not tell whether the draft was deleted. Reload this page to see.";
export const NO_ROOM = "This browser has no room to keep the draft, so it was not taken in. Nothing changed. Free some of its storage, and try again.";
export const SENT_AGAIN = "It was sent again since this page read it. So it was left as it is. Read it as it is now, and press again.";
export const SENT_AGAIN_UNREAD = "It was sent again since this page read it. So it was left as it is. Reload this page to read it.";

/** The owner's own draft it became, by its key, or why it did not. */
export type TakenIn = { key: string } | { why: string };
type Words = { rule: Rule; labels: Labels };
type Sent = Words & { id: string; sentAt: string };
/** A sent draft's words, as the owner's Rules shows them. */
export const wordsSent = (by: string, rule: unknown, labels: unknown): Words => ({ rule: formOf(rule, `${by}, sent to the owner`), labels: labelsOf(labels) });
const same = (a: Words, b: Words) => JSON.stringify([a.rule, a.labels]) === JSON.stringify([b.rule, b.labels]);
/** `left` is a take whose page could not tell what became of it. One not left is on its way, or its page was closed. */
type Kept = Words & { id: string; at: number; left: boolean };

/** How long a take may be on its way, in another tab, before its words are given back here. */
const ON_ITS_WAY_MS = 60_000;

type Given = { inbox: Inbox; drafts: RulesetDrafts; store: Pick<Storage, "getItem" | "setItem">; key: string; drafter: string; /** Starts a draft of the owner's own, and gives its key. */ start: (rule: Rule, labels: Labels) => string; clock?: () => number };

export function takesIn({ inbox, drafts, store, key, drafter, start, clock = () => Date.now() }: Given) {
  const kept = (): Kept[] => {
    try {
      const v: unknown = JSON.parse(store.getItem(key) ?? "[]");
      return (Array.isArray(v) ? v : []).flatMap((k) => (typeof k?.id === "string" ? [{ id: k.id, rule: formOf(k.rule, drafter), labels: labelsOf(k.labels), at: Number(k.at) || 0, left: k.left === true }] : []));
    } catch {
      return [];
    }
  };
  const drop = (id: string) => {
    const all = kept();
    if (all.some((k) => k.id === id)) store.setItem(key, JSON.stringify(all.filter((k) => k.id !== id)));
  };
  /** False where the browser has no room for it. */
  const keep = (k: Kept): boolean => {
    try {
      store.setItem(key, JSON.stringify([...kept().filter((x) => x.id !== k.id), k]));
      return true;
    } catch {
      return false;
    }
  };
  const isLeft = (k: Kept) => k.left || clock() - k.at > ON_ITS_WAY_MS;
  /** This browser holds it already, word for word: another tab took it. */
  const held = (w: Words) => {
    drafts.refresh();
    return drafts.list().some((d) => same(d, w));
  };
  // The takes this page has on their way, so a second press is the same take.
  const going = new Map<string, Promise<TakenIn>>();

  const run = async ({ sentAt, ...s }: Sent): Promise<TakenIn> => {
    const before = kept().find((k) => k.id === s.id);
    // An earlier press that no one heard may have gone through since, so "not there" may be this owner's own take.
    const unsure = before !== undefined && isLeft(before);
    const elsewhere = before !== undefined && !unsure;
    // With nowhere to keep the words, the server keeps them.
    if (!elsewhere && !keep({ ...s, at: clock(), left: false })) return { why: NO_ROOM };
    const got = await inbox.take({ id: s.id, sentAt });
    // It is there, so no press took it, and its words as they were sent before are its sender's to have changed.
    if (got === "newer" || got === "unread") {
      if (!elsewhere) drop(s.id);
      return { why: got === "newer" ? SENT_AGAIN : SENT_AGAIN_UNREAD };
    }
    if (got === "still" || got === "unknown") {
      keep({ ...s, at: clock(), left: true });
      return { why: got === "still" ? NO_ANSWER : CANNOT_TELL };
    }
    // Gone with no answer: by this press, or by another tab, and the page cannot tell which. So it keeps the words, unless this browser has them.
    if (got !== "taken" && ((got === "gone" && !unsure) || held(s))) {
      if (!elsewhere) drop(s.id);
      return { why: NOT_THERE };
    }
    const mine = start(s.rule, s.labels);
    drop(s.id);
    return { key: mine };
  };

  return {
    /** The draft as the page shows it, and when it was sent. */
    take(s: Sent): Promise<TakenIn> {
      const now = going.get(s.id) ?? run(s).finally(() => going.delete(s.id));
      going.set(s.id, now);
      return now;
    },
    /** Deletes it: its words are not kept, so nothing gives them back. Why not, in words, or null. */
    async remove(s: Pick<Sent, "id" | "sentAt">): Promise<string | null> {
      drop(s.id);
      const got = await inbox.take(s);
      return got === "newer" ? SENT_AGAIN : got === "unread" ? SENT_AGAIN_UNREAD : got === "still" ? NO_ANSWER : got === "unknown" ? CANNOT_TELL_DELETED : null;
    },
    /** The drafts were read just now. What became of each take that was left is known: still there, or gone, and then the words are the owner's. */
    settle() {
      const there = new Set(inbox.list().map((d) => d.id));
      for (const k of kept()) {
        // One on its way, here or in another tab, is that press's own to end.
        if (going.has(k.id) || !isLeft(k)) continue;
        // The draft first: a page closed between the two finds it held already, and makes no second.
        if (!there.has(k.id) && !held(k)) start(k.rule, k.labels);
        drop(k.id);
      }
    },
  };
}
