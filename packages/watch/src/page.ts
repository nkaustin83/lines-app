// Shared text and grid primitives. The race view is assembled in race-page.ts.
import type { RaceRun } from "@eve-lines/race/run";
import { trackOf, TRACKS } from "./copied/lap-tracks.ts";

export interface Style {
  readonly fg?: string;
  /** What is behind the letter, where it is not the screen's own ground. */
  readonly bg?: string;
  readonly bold?: boolean;
  /** Turned over: the ground on the ink. It reads with no color too. */
  readonly over?: boolean;
}
export interface Cell extends Style {
  readonly ch: string;
}

export const LEAST = { columns: 80, rows: 24 };
export const tooSmall = (columns: number, rows: number): string | null =>
  columns >= LEAST.columns && rows >= LEAST.rows
    ? null
    : `This needs ${LEAST.columns} columns by ${LEAST.rows} rows. It has ${columns} by ${rows}.`;

/** The same race opens on the same circuit every time, by its own time. Each replay in one sitting takes the next. */
export const trackFor = (run: Pick<RaceRun, "ranAt">, again = 0) =>
  trackOf((Math.floor(Date.parse(run.ranAt) / 1000) + again) % TRACKS.length);

/** A model's name without its maker's, unless two would then read the same. */
export function nameOf(model: string, all: readonly string[]): string {
  const short = (m: string) => m.split("/").at(-1)!;
  return all.filter((m) => short(m) === short(model)).length > 1 ? model : short(model);
}

/**
 * What tells each model from the others, short enough to ride on a car: the part of its name that differs. jev-1.16.0 beside jev-1.14.0 is
 * 16 and 14, and alder-1 beside birch-2 is alder and birch.
 */
export function codesOf(models: readonly string[]): string[] {
  const words = models.map((m) => nameOf(m, models).split(/(?<=[-./ _])/));
  let [from, to] = [0, 0];
  if (models.length > 1) {
    while (words.every((w) => w.length > from + 1 && w[from] === words[0]![from])) from++;
    while (words.every((w) => w.length > from + to + 1 && w.at(-1 - to) === words[0]!.at(-1 - to))) to++;
  }
  const codes = words.map((w) => [...(w[from] ?? "").replace(/[-./ _]$/, "")].slice(0, 5).join("") || "?");
  return new Set(codes).size === codes.length ? codes : models.map((_, i) => String(i + 1));
}

export class Page {
  readonly columns: number;
  readonly rows: number;
  readonly cells: (Cell | undefined)[];
  constructor(columns: number, rows: number) {
    this.columns = columns;
    this.rows = rows;
    this.cells = Array.from({ length: columns * rows });
  }
  put(x: number, y: number, text: string, style: Style = {}): number {
    let at = x;
    for (const ch of text) {
      if (at >= 0 && at < this.columns && y >= 0 && y < this.rows) this.cells[y * this.columns + at] = { ch, ...style };
      at++;
    }
    return at;
  }
  right(end: number, y: number, text: string, style: Style = {}): void {
    this.put(end - [...text].length + 1, y, text, style);
  }
  /** The screen as lines of text, as a person with no color reads it. */
  text(): string[] {
    return Array.from({ length: this.rows }, (_, y) =>
      Array.from({ length: this.columns }, (_, x) => this.cells[y * this.columns + x]?.ch ?? " ")
        .join("")
        .trimEnd(),
    );
  }
}

export const cut = (text: string, most: number) =>
  [...text].length <= most ? text : `${[...text].slice(0, Math.max(0, most - 1)).join("")}…`;

/** Words, broken into lines between words. A word longer than a line, as a path may be, is broken after a slash or a dash where it has one. */
export function wrap(text: string, wide: number): string[] {
  const out: string[] = [];
  let line = "";
  for (let word of text.split(" ")) {
    if (line !== "" && line.length + 1 + word.length <= wide) {
      line += ` ${word}`;
      continue;
    }
    if (line !== "") out.push(line);
    while (word.length > wide) {
      const at = Math.max(word.lastIndexOf("/", wide - 1), word.lastIndexOf("-", wide - 1)) + 1 || wide;
      out.push(word.slice(0, at));
      word = word.slice(at);
    }
    line = word;
  }
  return line === "" ? out : [...out, line];
}
