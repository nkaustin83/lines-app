// How Rules was left: the draft its form was on, the filter's panel, which sections were shut, and how far down it was
// scrolled. Kept for this tab, so leaving and coming back, or a reload, finds Rules as it was. The base draws a place's
// surface fresh each time a person comes to it, and keeps only its own folds and scroll, so Lines keeps these.

export type Left = { writing: string | null; filtering: boolean; shut: readonly string[]; scroll: Readonly<Record<string, number>> };
export type LeftAt = { read(): Left; keep(some: Partial<Left>): void };

export const asOpened = (): Left => ({ writing: null, filtering: false, shut: [], scroll: {} });

export function parseLeft(raw: unknown): Left {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scroll = r["scroll"] && typeof r["scroll"] === "object" ? Object.entries(r["scroll"]).filter((e): e is [string, number] => Number.isFinite(e[1])) : [];
  return {
    writing: typeof r["writing"] === "string" ? r["writing"] : null,
    filtering: r["filtering"] === true,
    shut: Array.isArray(r["shut"]) ? r["shut"].filter((v): v is string => typeof v === "string") : [],
    scroll: Object.fromEntries(scroll),
  };
}

export function leftIn(store: Pick<Storage, "getItem" | "setItem">, key: string): LeftAt {
  let left: Left;
  try {
    left = parseLeft(JSON.parse(store.getItem(key) ?? "null"));
  } catch {
    left = asOpened();
  }
  return {
    read: () => left,
    keep(some) {
      left = { ...left, ...some };
      store.setItem(key, JSON.stringify(left));
    },
  };
}
