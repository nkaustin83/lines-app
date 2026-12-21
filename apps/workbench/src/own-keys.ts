// What this browser keeps for a person, by their account's id and never by their name. The base and Rules keep a person's drafts, pins,
// notes and settings here under keys that end in the person's own id, and for a Lines account that was its whole signer, "lines:" + the
// id + the name. So a change in how a name is written hid every draft they had not sent: the orchestrator's question of Dec 20 found it,
// before it was live. Now the page knows a Lines account by one form that its id alone makes, unnamed() in server/names.ts, and what was
// kept under another name of the same account is carried over, once for each name. The older copy is left where it is.
import { linesIdOf } from "../server/names.ts";

type Store = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

/** A key of the base's or of ours that ends in a Lines account: what it keeps, the account's id, and the name as it was. A name may hold anything, so the first account in a key is whose it is. */
const KEPT = /^((?:wx|lines)\..*?)\.lines:([A-Za-z0-9]{1,64}) (.+)$/su;
const DRAFTS = "wx.lines.ruleset-drafts";
const doneKey = (id: string) => `lines.carried.${id}`;

const listOf = (raw: string | null): unknown[] => {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
/** Every key this account has under a name other than `me`'s. */
const older = (store: Store, me: string) => {
  const id = linesIdOf(me);
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => k !== null).sort();
  return keys.flatMap((key) => {
    const [, what, whose, name] = KEPT.exec(key) ?? [];
    return what && name && whose === id && me !== `lines:${whose} ${name}` ? [{ key, what, name }] : [];
  });
};
const keyOf = (d: unknown) => (d as { key?: unknown } | null)?.key;

/**
 * Before the page reads any of it: what an older name of this account kept goes under `me`, where nothing stands there. Once for each
 * name, so what a person forgets later does not come back. Drafts are never left behind: each goes in after the ones that are there, once
 * for each draft, so one deleted stays deleted, and one that a tab from before the update saved since is found too. A browser with no
 * room keeps what it has, and this tries again the next time.
 */
export function carryOver(store: Store, me: string): void {
  const id = linesIdOf(me);
  if (id === null) return;
  const was = listOf(store.getItem(doneKey(id)));
  const done = new Set(was);
  const there = older(store, me);
  try {
    for (const { key, what, name } of there) {
      const [old, now] = [store.getItem(key), store.getItem(`${what}.${me}`)];
      if (old === null) continue;
      if (what === DRAFTS) {
        const mine = listOf(now);
        const each = listOf(old).map((d) => ({ d, mark: `${name}\n${String(keyOf(d))}` }));
        const more = each.filter(({ d, mark }) => !done.has(mark) && !mine.some((m) => keyOf(m) === keyOf(d)));
        if (more.length) store.setItem(`${what}.${me}`, JSON.stringify([...mine, ...more.map(({ d }) => d)]));
        for (const { mark } of each) done.add(mark);
      } else if (!done.has(name) && now === null) store.setItem(`${what}.${me}`, old);
    }
    for (const { name } of there) done.add(name);
    if (done.size > was.length) store.setItem(doneKey(id), JSON.stringify([...done]));
  } catch {
    // No room, or a browser that keeps nothing: the older copy is whole.
  }
}

/** Forget's own part: the same kinds as they were kept under an older name of this account. */
export function forgetOlder(store: Store, me: string, whats: readonly string[]): void {
  for (const { key, what } of older(store, me)) if (whats.includes(what)) store.removeItem(key);
}
