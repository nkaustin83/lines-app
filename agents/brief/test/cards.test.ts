// The page scripts/show-cards.mjs draws: Slack's marks are drawn, never shown as typed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// @ts-expect-error a plain script, with no types of its own
import { drawWords } from "../scripts/slack-words.mjs";

test("bold and italics are drawn as Slack draws them, one inside the other too", () => {
  assert.equal(drawWords("Put *bug* on #7.\n_*bug*: Something is broken._"), "Put <b>bug</b> on #7.<br><i><b>bug</b>: Something is broken.</i>");
  assert.equal(drawWords("*_both_* and _one_, *two*"), "<b><i>both</i></b> and <i>one</i>, <b>two</b>");
});

test("a mark inside a word, on its own, or never closed stays as it is written", () => {
  for (const words of ["snake_case_name", "2*3*4", "__init__", "a _ b _ c", "_ a _", "_never closed", "_not over\na line_", "&lt;a_b&gt;"]) {
    assert.equal(drawWords(words), words.replace("\n", "<br>"));
  }
  assert.equal(drawWords("_keeps snake_case inside_"), "<i>keeps snake_case inside</i>");
});

test("the whole page of cards shows no mark as typed, and its italics hold bold", () => {
  const dir = mkdtempSync(join(tmpdir(), "lines-cards-page-"));
  try {
    const page = join(dir, "cards.html");
    execFileSync(process.execPath, ["--no-deprecation", fileURLToPath(new URL("../scripts/show-cards.mjs", import.meta.url)), page], { stdio: "pipe" });
    const html = readFileSync(page, "utf8");
    const words = html.slice(html.indexOf("<main>")).replace(/<[^>]*>/g, "\n");
    assert.deepEqual(words.split("\n").filter((line) => /[*_]/.test(line)), []);
    assert.match(html, /<i><b>bug<\/b>: /);
    assert.match(html, /<i>A button puts that label on the issue on GitHub, as you\. Undo takes it off\.<\/i>/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
