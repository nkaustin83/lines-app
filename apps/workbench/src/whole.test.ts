import assert from "node:assert/strict";
import { test } from "node:test";

import { unbroken, whole, wholeWhen } from "./whole.ts";

/** A space that never breaks, as an underscore. */
const seen = (words: string) => words.replaceAll("\u00a0", "_");

test("no line ends inside a day or a time, and the words around it may still break", () => {
  for (const [words, want] of [
    ["Raced Dec 23, 2026, 1:00 PM, for 2 cents.", "Raced Dec_23,_2026,_1:00_PM, for 2 cents."],
    ["The next Brief comes Dec 22 at 8:00 AM. It asks 3.", "The next Brief comes Dec_22_at_8:00_AM. It asks 3."],
    ["The race recorded on Dec 9.", "The race recorded on Dec_9."],
    ["Made May 5, 2026.", "Made May_5,_2026."],
    // Some browsers write a narrow space before PM.
    ["It ends at 1:00\u202fPM.", "It ends at 1:00_PM."],
    ["120 of 120 calls, and Dec is a month.", "120 of 120 calls, and Dec is a month."],
  ] as const)
    assert.equal(seen(wholeWhen(words)), want);
  assert.equal(seen(unbroken("23 déc. 2026, 13:00")), "23_déc._2026,_13:00", "a day in the reader's own language");
});

test("a sentence short enough for a phone's line is whole, and a longer one may break", () => {
  assert.equal(seen(whole("The chat did not answer. This sentence is longer than any line of a phone could ever hold. Ask again.")), "The_chat_did_not_answer. This sentence is longer than any line of a phone could ever hold. Ask_again.");
});
