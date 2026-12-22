// What `lines watch --check-font` prints: every braille letter the race draws in, every square, and the half-block Squares
// paints in two colours, so a person sees how this terminal's font draws them. No race is started, nothing is read, and nothing
// is written. It loads carbon.ts alone, never the terminal framework.
import { filled } from "./carbon.ts";

/** The 256 braille letters, in the order of their dots. */
export const DOTS = Array.from({ length: 256 }, (_, i) => String.fromCharCode(0x2800 + i));
/** The square for each, which fills the same eighths of a cell: the engine's own filled(). */
export const SQUARES = [...filled(DOTS.join(""))];

export function fontCheck(): string[] {
  const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - [...s].length));
  const lines = [
    "How this terminal's font draws the race's dots and squares. No race is started, and nothing of yours is read.",
    "",
    "  " + pad("Dots", 24) + pad("Squares", 24) + "Top halves",
  ];
  for (let row = 0; row < 6; row++) lines.push("  " + "\u28FF".repeat(20) + "    " + "\u2588".repeat(20) + "    " + "\u2580".repeat(20));
  lines.push("  A top half in one colour fills only the top of its cell, so stripes there are right. In the race it carries two");
  lines.push("  colours, one above and one below, and fills the cell.");
  lines.push("", "  " + pad("All 256 dots", 24) + "All 256 squares");
  for (let i = 0; i < 256; i += 16) lines.push("  " + DOTS.slice(i, i + 16).join("") + "        " + SQUARES.slice(i, i + 16).join(""));
  lines.push(
    "",
    "Even dots with no dark line between rows, and squares that fill their cells, mean the font and its size are right.",
    "Squares paint most cells as a half-block in two colours, and the rest as octants. Boxes or diamonds mean this font",
    "has no octants: in the race, press B for dots. Lines Grid Mono, in packages/watch/fonts, draws both.",
    "The README says how to install it, and which sizes to use.",
  );
  return lines;
}
