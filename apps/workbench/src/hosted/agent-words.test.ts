import assert from "node:assert/strict";
import { test } from "node:test";

import { claudeCommand, mcpAddress } from "./agent-words.ts";

test("the Claude Code command is one line with no secret: add for every folder, then sign in in the browser", () => {
  const origin = "https://lines.example";
  assert.equal(mcpAddress(origin), "https://lines.example/eve/v1/mcp");
  assert.equal(claudeCommand(origin), "claude mcp add --transport http --scope user lines https://lines.example/eve/v1/mcp; claude mcp login lines");
  // Windows PowerShell 5.1 has no &&, and nothing in it is a token, a key or a header.
  assert.doesNotMatch(claudeCommand(origin), /&&|--header|Bearer|--client-secret|lines_/);
});
