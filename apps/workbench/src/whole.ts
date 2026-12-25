// Words no line ends inside, by spaces that never break.

/** These words, all on one line. */
export const unbroken = (words: string): string => words.replace(/\s+/g, "\u00a0");

/** A day, a time, or both, as Lines writes them: Dec 9, or Dec 23, 2026, 1:00 PM, or Dec 22 at 8:00 AM. */
const WHEN = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}(?:, \d{4})?(?:(?:,| at) \d{1,2}:\d{2}(?:\s[AP]M)?)?\b|\b\d{1,2}:\d{2}\s[AP]M\b/g;
/** The same words, with each day and time in them whole. */
export const wholeWhen = (words: string): string => words.replace(WHEN, unbroken);

/**
 * Words the base draws as it is given them. It gives no part to keep a sentence whole by yet: door 33 in docs/handoff/door-missing.md. So a
 * sentence short enough for a phone's line is kept whole by its own spaces. A longer one breaks where it must.
 */
export const whole = (words: string): string =>
  words.split(/(?<=[.?!]) (?=\p{Lu})/u).map((s) => (s.length <= 48 ? unbroken(s) : s)).join(" ");
