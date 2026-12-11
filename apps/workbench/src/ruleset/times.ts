// When a press was, and Nate's lists with what was added in the form. Small, and apart from folder.ts, so a page that holds
// no way to write a folder holds none of it.
import type { ListName, Lists } from "./ruleset.ts";

/** A time with its offset and no thousandths, as the sheet's Save writes one. */
export function localTime(d: Date = new Date()): string {
  const off = -d.getTimezoneOffset();
  const two = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}${off < 0 ? "-" : "+"}${two(off / 60)}:${two(off % 60)}`;
}

/** Nate's lists, with what he added in the form and has not converted with yet. */
export const withAdded = (lists: Lists, added: Partial<Lists>): Lists => {
  const one = (n: ListName) => [...new Set([...lists[n], ...(added[n] ?? [])])];
  return { project: one("project"), workflow: one("workflow"), type: one("type") };
};
