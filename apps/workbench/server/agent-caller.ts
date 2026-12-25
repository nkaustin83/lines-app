// Who an agent's call is from, for the runs lane's MCP channel: agents/brief/agent/channels/mcp.ts wraps it in eve's oauthResource.
// Agreed with the runs lane, Dec 18. A signed token stays good until it expires, so a good signature is not enough: on every call
// this reads, fresh, that the person's row is there, that their role may connect, and that their Allow for this agent still stands.
// So a Disconnect, a person taken off, or one set back to waiting ends the agent at its next call, by the orchestrator's order.
//
// It imports nothing of Better Auth's: its token check is handed in, from "better-auth/oauth2", by the channel that serves it in
// agents/brief, as sign-in.ts's plugins are. The workbench server is built into the Brief, where only the Brief's own packages are.
import { agentSignIn, type Kind, kindOf, mayConnect, readSignIn } from "./agent-access.ts";
import { TERMINAL_ID } from "./kinds.ts";
import type { PeoplePool } from "./people.ts";
import { personOf } from "./person.ts";
import { type Outside, roleOf, type Role, signerOf } from "./sign-in.ts";

export type AgentCaller = { userId: string; handle: string; role: Role; clientId: string };
type Jwks = { keys: Record<string, unknown>[] };

/**
 * How the token's signature is checked and where the person's Allow is read. Each has Lines' own by default; a test may hand in
 * its own keys. `allowed` is read on every call.
 */
export type CallerDeps = {
  pool: () => PeoplePool;
  /** Better Auth's own token check, from "better-auth/oauth2": verifyAccessTokenRequest and requestToResourceInput. */
  verify: { verifyAccessTokenRequest: (input: never, options: never) => Promise<Record<string, unknown>>; requestToResourceInput: (request: Request) => unknown };
  /** This copy's public keys, as the sign-in server signs with them. */
  jwks: () => Promise<Jwks | undefined>;
  /** Whether this person's Allow for this application still stands, for this kind of access. */
  allowed?: (userId: string, clientId: string, kind: Kind) => Promise<boolean>;
};

/** The Allow a person gave an application: Better Auth's own consent row, under Lines' name for its table. */
export const CONSENT_TABLE = "lines_oauth_consent";
/**
 * Whether it stands, and is for this kind of access. A row that names neither kind is an agent's: an Allow is for asking unless it says
 * it is for reading.
 */
const consentStands = (pool: () => PeoplePool) => async (userId: string, clientId: string, kind: Kind) => {
  const [row] = (await pool().query(`select * from "${CONSENT_TABLE}" where "userId" = $1 and "clientId" = $2 limit 1`, [userId, clientId])).rows;
  return row !== undefined && (kindOf(row["scopes"]) ?? "ask") === kind;
};

/** One key cache for the life of the process, as the verifier asks of a function source. */
const KEYS = {};

/**
 * Whether the token check looked, and said no: Better Auth's own no is an APIError with a 4xx status. One no of its comes as something else:
 * a token that names no key, where Lines has two, as when two copies each made one. Every token of Lines' own names its key. All else that
 * the check throws is that it could not look: it stopped waiting for the keys, it asks no one for 30 seconds after a read of them failed, or
 * the database's own error.
 */
const saidNo = (e: unknown): boolean => {
  const { name, statusCode, code } = (e ?? {}) as { name?: unknown; statusCode?: unknown; code?: unknown };
  return (name === "APIError" && typeof statusCode === "number" && statusCode >= 400 && statusCode < 500) || code === "ERR_JWKS_MULTIPLE_MATCHING_KEYS";
};

/**
 * Who calls, at one of the two addresses. "ended": no token; a bad, expired or wrong-audience one; one from another copy, or for the
 * other address; the Allow gone, or for the other kind; or the person gone. All one word, so a stranger learns nothing from it. "waits":
 * a good token of one set back to waiting. "unread": Lines could not look, whatever went wrong. An application throws its sign-in away at
 * "ended", so that is said only where Lines, or Better Auth for it, has looked. It never throws.
 */
export async function callerAt(kind: Kind, request: Request, outside: Pick<Outside, "env">, deps: CallerDeps): Promise<AgentCaller | "ended" | "waits" | "unread"> {
  const at = kind === "ask" ? agentSignIn(outside.env) : readSignIn(outside.env);
  if (!at) return "ended";
  // The keys are in the database too. What goes wrong there is made an error of its own, so none of it can pass for the check's no.
  const jwks = async () => {
    try {
      return await deps.jwks();
    } catch (cause) {
      throw new Error("The keys could not be read.", { cause });
    }
  };
  let payload: Record<string, unknown>;
  try {
    payload = await deps.verify.verifyAccessTokenRequest(
      deps.verify.requestToResourceInput(request) as never,
      { verifyOptions: { issuer: at.issuer, audience: at.resource }, requiredScopes: at.scopes, jwksFetch: jwks, jwksCacheKey: KEYS } as never,
    );
  } catch (e) {
    return saidNo(e) ? "ended" : "unread";
  }
  const userId = typeof payload["sub"] === "string" ? payload["sub"] : null;
  const clientId = typeof payload["azp"] === "string" ? payload["azp"] : typeof payload["client_id"] === "string" ? payload["client_id"] : null;
  if (!userId || !clientId) return "ended";
  // Lines' own app in the terminal only reads, whatever its row was made to say.
  if (kind === "ask" && clientId === TERMINAL_ID) return "ended";
  try {
    if (!(await (deps.allowed ?? consentStands(deps.pool))(userId, clientId, kind))) return "ended";
    const user = await personOf(deps.pool(), userId);
    if (!user) return "ended";
    const role = roleOf(outside as Outside, user);
    const handle = signerOf(user);
    if (role === "waiting") return "waits";
    return handle && mayConnect(role) ? { userId, handle, role, clientId } : "ended";
  } catch {
    return "unread";
  }
}

/** The person and role behind an agent's call at the ask address, or null for every reason there is not to let it in. It never throws. */
export async function agentCaller(request: Request, outside: Pick<Outside, "env">, deps: CallerDeps): Promise<AgentCaller | null> {
  const who = await callerAt("ask", request, outside, deps);
  return typeof who === "string" ? null : who;
}
