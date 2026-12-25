// Comments, shell Part 6, the page's side: each rule's channel, read and said through the server, and new lines heard by polling, the
// lane's call in Nate's order: "New lines land live, by polling or a stream, the lane's call." The page asks what changed every few
// seconds while it is looked at, and not while it is hidden.
import type { Channel, Heard, Landed, Line, Person, Post, Posted } from "@wxbase/contracts";

import { whole } from "../whole.ts";
import { AT } from "./hosted-place.ts";

/** How often the page asks what changed, while it is looked at. */
export const EVERY_MS = 4000;
const NOT_READ = "This Lines did not answer, so the comments could not be read.";
const NO_ANSWER = "This Lines did not answer. Look again before you press again.";
/** How long the same words, said again after a press that Lines could not tell the end of, are that same comment. */
export const SAME_MS = 10 * 60_000;

export type TalkDoor = {
  channel(rule: string, me: string): Promise<Channel>;
  post(post: Post, me: string): Promise<Posted>;
  seen(rule: string, at: string): Promise<void>;
  heard(me: string): Promise<Heard>;
  landed(tell: (l: Landed) => void): () => void;
  people(): Promise<Person[]>;
};

type Served = Line & { mine?: boolean };
/** The server says which lines are theirs; the page names them by its own id for them, so the base knows them as theirs. */
export const asSeen = (l: Served, me: string): Line => {
  const { mine, ...line } = l;
  return mine && line.by.kind === "person" ? { ...line, by: { ...line.by, id: me } } : line;
};

/** What the base posts, as the server takes it. Threads, and a talk saved as a record, are not kept here. */
export function bodyOf(post: Post): Record<string, unknown> | string {
  const l = post.line;
  if (l.do === "say") {
    if (!("record" in l.to) || l.to.record.app !== "lines" || l.to.record.type !== "rule") return "Lines keeps comments on a rule only. Nothing was said.";
    return { do: "say", id: l.id, rule: l.to.record.id, words: l.words, names: l.names, ...(l.replyTo ? { replyTo: l.replyTo } : {}), ...(l.asks ? { asks: true } : {}) };
  }
  if (l.do === "change") return { do: "change", id: l.id, words: l.words, names: l.names };
  if (l.do === "remove") return { do: "remove", id: l.id };
  return "Lines keeps comments on a rule's own channel, and no threads yet. Nothing was said.";
}

export function talkDoor(get: typeof fetch, { everyMs = EVERY_MS, looked = () => document.visibilityState === "visible", now = Date.now }: { everyMs?: number; looked?: () => boolean; now?: () => number } = {}): TalkDoor {
  const read = async (query: string) => {
    const res = await get(`${AT.comments}?${query}`, { headers: { accept: "application/json" } });
    const b = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(typeof b["why"] === "string" ? b["why"] : NOT_READ);
    return b;
  };
  const send = async (body: Record<string, unknown>) => {
    try {
      const res = await get(AT.comments, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
      return { ok: res.ok, status: res.status, b: ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
    } catch {
      return null;
    }
  };
  // The base gives a comment a new id at each press. So one that may have been said keeps its own here, and the same words said again are
  // sent under it: the server says a comment once for each id.
  let unsure: { said: string; id: unknown; at: number } | null = null;
  return {
    async channel(rule, me) {
      const b = (await read(`rule=${encodeURIComponent(rule)}`)) as unknown as Channel & { lines: Served[] };
      return { ...b, lines: b.lines.map((l) => asSeen(l, me)) };
    },
    async post(post, me) {
      const body = bodyOf(post);
      if (typeof body === "string") return { posted: false, why: whole(body) };
      const { id, ...rest } = body;
      const said = JSON.stringify(rest);
      const again = body["do"] === "say" && unsure?.said === said && now() - unsure.at < SAME_MS ? unsure.id : id;
      const got = await send({ ...body, id: again });
      if (body["do"] === "say") unsure = !got || got.status >= 500 || (got.ok && got.b["posted"] !== true) ? { said, id: again, at: now() } : null;
      if (got?.ok && got.b["posted"] === true) return { posted: true, line: asSeen(got.b["line"] as Served, me) };
      return { posted: false, why: whole(typeof got?.b["why"] === "string" ? got.b["why"] : NO_ANSWER) };
    },
    async seen(rule, at) {
      await send({ do: "seen", rule, at });
    },
    async heard(me) {
      const b = (await read("heard")) as unknown as Heard & { named: Served[] };
      return { ...b, named: b.named.map((l) => asSeen(l, me)) };
    },
    landed(tell) {
      let since: string | null = null;
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const ask = async () => {
        timer = null;
        if (stopped) return;
        if (looked()) {
          try {
            const b = await read(`landed=${encodeURIComponent(since ?? new Date().toISOString())}`);
            // The first answer only sets where to ask from: what was there before this page is read as the page opens.
            if (since !== null) for (const l of (b["landed"] as Landed[]) ?? []) tell(l);
            if (typeof b["now"] === "string") since = b["now"];
          } catch {
            // Not answered: asked again next time, from the same moment, so nothing is missed.
          }
        }
        if (!stopped) timer = setTimeout(() => void ask(), everyMs);
      };
      void ask();
      return () => {
        stopped = true;
        if (timer) clearTimeout(timer);
      };
    },
    async people() {
      try {
        const b = await read("people");
        return Array.isArray(b["people"]) ? (b["people"] as Person[]) : [];
      } catch {
        return [];
      }
    },
  };
}
