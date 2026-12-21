// Your rules in your coding agent, G2 redone by Nate's order of Dec 18: Lines is the sign-in server for agents, and eve's MCP channel
// at /eve/v1/mcp the one place they ask. Who may connect, and where a token is made and for, each kept in one place, so the
// workbench's sign-in server and the runs lane's channel can never disagree. It imports nothing but node's own.

/**
 * Who may connect an agent: the owner, admins and members, never one who waits, by Nate's order of Dec 18, item 4. No daily or
 * per-person cap, by his word of Dec 11. The one line both lanes read.
 */
export const AGENT_ROLES: readonly string[] = ["owner", "admin", "member"];
export const mayConnect = (role: string | null | undefined): boolean => typeof role === "string" && AGENT_ROLES.includes(role);

/** Where the agent asks: eve's MCP channel, the address Nate's order keeps. */
export const MCP_PATH = "/eve/v1/mcp";
/**
 * Where an application asks with a key, Phase J, by Nate's order of Dec 19, item 6: a channel of its own beside MCP_PATH, with the same
 * one tool, since some applications drop a key at any address that offers sign-in. It is not under MCP_PATH, so no sign-in document can
 * sit under it. The one place this address is kept.
 */
export const KEY_MCP_PATH = "/eve/v1/mcp-key";
/**
 * Where an application reads, and does nothing else: Nate's Pick 2 of Dec 20. "The terminal app may read my hosted Lines by an Allow in
 * the browser, with a grant that only reads. It cannot ask a rule, give a yes, or change anything." Its answers are under this path.
 */
export const READ_PATH = "/eve/v1/lines/read";
/** Where Better Auth answers, the sign-in server for agents as for people: sign-in.ts's base path. */
export const AUTH_PATH = "/eve/v1/lines/auth";
/**
 * The sign-in server's tables, under Lines' names: Better Auth's oauth-provider schema, its models renamed with lines_ as every
 * Lines table is.
 */
export const OAUTH = { consent: "lines_oauth_consent", client: "lines_oauth_client", refresh: "lines_oauth_refresh_token", access: "lines_oauth_access_token" } as const;

/** What an agent is let do here: ask Lines' signed rules. Nothing else. */
export const AGENT_SCOPES: readonly string[] = ["lines.ask"];
/** What one that only reads is let do. Its own, and never with the other: one application holds one kind of access. */
export const READ_SCOPES: readonly string[] = ["lines.read"];
export { type Kind, kindOf, listOf, SCOPE_OF } from "./kinds.ts";

/** This Lines' own address, as a browser names it. BETTER_AUTH_URL, or the project's own on Vercel. Null when it is neither. */
export function addressOf(env: Readonly<Record<string, string | undefined>>): string | null {
  const said = env["BETTER_AUTH_URL"] ?? (env["VERCEL_PROJECT_PRODUCTION_URL"] ? `https://${env["VERCEL_PROJECT_PRODUCTION_URL"]}` : undefined);
  try {
    const u = new URL(said ?? "");
    const here = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    return u.protocol === "https:" || (u.protocol === "http:" && here) ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * The sign-in server's own address, the one resource its tokens are for, and the scopes, from this copy's address alone: addressOf's,
 * as everything of sign-in reads it, so a copy made by the Deploy button, with no BETTER_AUTH_URL, serves agents too. A token is
 * made for this copy's /eve/v1/mcp and no other, so one copy's token is refused by every other copy. Null where the address is not set.
 */
export function agentSignIn(env: Readonly<Record<string, string | undefined>>): { issuer: string; resource: string; scopes: readonly string[] } | null {
  const origin = addressOf(env);
  if (!origin) return null;
  return { issuer: `${origin}${AUTH_PATH}`, resource: `${origin}${MCP_PATH}`, scopes: AGENT_SCOPES };
}

/** The same, for the address where one that only reads is let read. */
export function readSignIn(env: Readonly<Record<string, string | undefined>>): { issuer: string; resource: string; scopes: readonly string[] } | null {
  const at = agentSignIn(env);
  return at && { ...at, resource: `${new URL(at.resource).origin}${READ_PATH}`, scopes: READ_SCOPES };
}
