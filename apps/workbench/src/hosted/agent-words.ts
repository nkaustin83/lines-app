// The words Your account gives for a coding agent, G2 redone: kept apart from the panel, so a test reads them as the page shows them.
/** Where an agent asks: this Lines' own MCP address. */
export const mcpAddress = (origin: string): string => `${origin}/eve/v1/mcp`;
/**
 * The one command for Claude Code, as the runs lane wrote it so the page and the README agree: a semicolon, since Windows PowerShell
 * 5.1 has no &&, and --scope user, so it works in every folder. It holds no secret: the sign-in happens in the browser.
 */
export const claudeCommand = (origin: string): string => `claude mcp add --transport http --scope user lines ${mcpAddress(origin)}; claude mcp login lines`;
