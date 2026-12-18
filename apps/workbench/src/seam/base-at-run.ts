// For node's tests alone: the base's own matcher, findIn over prepare, so Find's tests run the code the page runs. The base's copy
// names its files without ".ts", which Vite reads and node does not, so this teaches node that one thing, for that copy, before it
// loads it. It changes nothing in the copy: the copy stays read only.
import { register } from "node:module";

import type { Matcher } from "./trail.ts";

const hook = `export async function resolve(s, c, n) {
  try { return await n(s, c); } catch (e) {
    if (e?.code === "ERR_MODULE_NOT_FOUND" && s.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(s) && /[\\/]wxbase[\\/]/.test(c.parentURL ?? "")) return n(s + ".ts", c);
    throw e;
  }
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);

const base = await import("@wxbase/contracts");

/** The page's matcher, as mount.tsx hands it to Lines' seam. */
export const baseMatcher: Matcher = (things, typed) => base.findIn(base.prepare(things), typed);
/** The base's own Found, to hold an answer to its shape. */
export const FoundShape = base.Found;
export const HistoryShape = base.HistoryEntry;
