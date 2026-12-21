// Who may be taken for Lines' own app in the terminal: another application that calls itself the same, however it is written.
import assert from "node:assert/strict";
import { test } from "node:test";

import { takesOurName, TERMINAL_ID, TERMINAL_NAME } from "./kinds.ts";

const other = "https://far.example/app.json";
test("another application that uses the name is told apart, whatever its capitals, spaces, marks or the words around it", () => {
  for (const name of [TERMINAL_NAME, "lines in the terminal", "LINES IN THE TERMINAL", "  Lines  in the\tterminal ", "Lines-in-the-terminal", "LinesInTheTerminal", "Lines in the terminal.", "Lines\u200b in the terminal", "Línes in the terminal", "Ｌｉｎｅｓ in the terminal", "Lines in the terminal (official)", "The real Lines in the terminal"]) assert.equal(takesOurName({ clientId: other, name }), true, JSON.stringify(name));
});
test("ours is never told that it is not ours, and one with a name of its own is told nothing", () => {
  assert.equal(takesOurName({ clientId: TERMINAL_ID, name: TERMINAL_NAME }), false);
  for (const name of ["Claude Code", "Codex", "Lines", "Terminal", "Lines for the terminal", "Guidelines", "", "終端"]) assert.equal(takesOurName({ clientId: other, name }), false, name);
});
