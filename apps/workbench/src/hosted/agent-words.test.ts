import assert from "node:assert/strict";
import { test } from "node:test";

import { claudeCommand, mcpAddress, OTHER_AGENT } from "./agent-words.ts";

test("the Claude Code command is one line with no secret: add for every folder, then sign in in the browser", () => {
  const origin = "https://lines.example";
  assert.equal(mcpAddress(origin), "https://lines.example/eve/v1/mcp");
  assert.equal(claudeCommand(origin), "claude mcp add --transport http --scope user lines https://lines.example/eve/v1/mcp; claude mcp login lines");
  // Windows PowerShell 5.1 has no &&, and nothing in it is a token, a key or a header.
  assert.doesNotMatch(claudeCommand(origin), /&&|--header|Bearer|--client-secret|lines_/);
});

test("any other agent is told what it needs, and that none but Claude Code has been tried", () => {
  // Open registration is off: an agent signs in only by a client ID metadata document. The README's step 7 says the same.
  assert.match(OTHER_AGENT, /add this address as an MCP server/);
  assert.match(OTHER_AGENT, /Lines lets no agent register itself, so it must be able to sign in with a client ID metadata document, as Claude Code does\./);
  assert.match(OTHER_AGENT, /No other agent has been tried yet\.$/);
  assert.doesNotMatch(OTHER_AGENT, /the same way|\u2014/);
});
