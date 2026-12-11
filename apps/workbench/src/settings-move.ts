// Before the base's 0.6.0, the mount could not start a person on their system's light and dark, door 8, so Lines kept its own
// settings, under its own key. Now the mount keeps them. A person's picks move to the mount's key once, so none is lost.

/** The part of the browser's own store this reads and writes. */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Moves one person's picks, as kept, unless the mount has kept some since: those are newer and stay. */
export function moveSettings(store: Store, person: string): void {
  const old = `lines.settings.${person}`;
  const kept = store.getItem(old);
  if (kept === null) return;
  const now = `wx.lines.settings.${person}`;
  if (store.getItem(now) === null) store.setItem(now, kept);
  store.removeItem(old);
}
