// A page's first words are drawn once the fonts they are drawn in are here. The page's head asks for them with its code, vite.config.ts, but
// either may come first, and words drawn before their font came in the device's own and moved as it did. A font that is late holds them for
// at most 400 ms from when the code is ready, and one that failed not at all: then they come in the device's own font.
const MOST_MS = 400;
/** The code is ready when this file is run. */
const ready = performance.now();

/** Draws the page for the first time: at once where these fonts are here, as they are for anyone who has been here before. */
export function drawnIn(faces: readonly string[], draw: () => void): void {
  const asked = faces.map((face) => `1em "${face}"`);
  if (asked.every((font) => document.fonts.check(font))) return draw();
  let drawn = false;
  const once = () => {
    if (drawn) return;
    drawn = true;
    draw();
  };
  setTimeout(once, Math.max(0, MOST_MS - (performance.now() - ready)));
  void Promise.allSettled(asked.map((font) => document.fonts.load(font))).then(once);
}

/** What Lines' look draws words in, and its numbers and marks: src/looks/lines-geist.json. */
export const WORDS = "Geist";
export const FIGURES = "Geist Mono";
