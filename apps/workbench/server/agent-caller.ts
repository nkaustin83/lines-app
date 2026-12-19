// Who an agent's call is from, for the runs lane's MCP channel: agents/brief/agent/channels/mcp.ts wraps it in eve's oauthResource.
// Agreed with the runs lane, Dec 18. A signed token stays good until it expires, so a good signature is not enough: on every call
// this reads, fresh, that the person's row is there, that their role may connect, and that their Allow for this agent still stands.
// So a Disconnect, a person taken off, or one set back to waiting ends the agent at its next call, by the orchestrator's order.
//
// It imports nothing of Better Auth's: its token check is handed in, from "better-auth/oauth2", by the channel that serves it in
// agents/brief, as sign-in.ts's plugins are. The workbench server is built into the Brief, where only the Brief's own packages are.
import { agentSignIn, mayConnect } from "./agent-access.ts";
import type { PeoplePool } from "./people.ts";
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
  /** Whether this person's Allow for this agent still stands. */
  allowed?: (userId: string, clientId: string) => Promise<boolean>;
};

/** The Allow a person gave an agent: Better Auth's own consent row, under Lines' name for its table. */
export const CONSENT_TABLE = "lines_oauth_consent";
const consentStands = (pool: () => PeoplePool) => async (userId: string, clientId: string) =>
  (await pool().query(`select 1 from "${CONSENT_TABLE}" where "userId" = $1 and "clientId" = $2 limit 1`, [userId, clientId])).rows.length > 0;

/** One key cache for the life of the process, as the verifier asks of a function source. */
const KEYS = {};

/**
 * The person and role behind an agent's call, or null: no token; a bad, expired, or wrong-audience token; one from another copy;
 * the Allow gone; the person gone, waiting, or not one who may connect; or a database that does not answer. It never throws.
 */
export async function agentCaller(request: Request, outside: Pick<Outside, "env">, deps: CallerDeps): Promise<AgentCaller | null> {
  try {
    const at = agentSignIn(outside.env);
    if (!at) return null;
    const payload = await deps.verify.verifyAccessTokenRequest(
      deps.verify.requestToResourceInput(request) as never,
      { verifyOptions: { issuer: at.issuer, audience: at.resource }, requiredScopes: at.scopes, jwksFetch: deps.jwks, jwksCacheKey: KEYS } as never,
    );
    const userId = typeof payload.sub === "string" ? payload.sub : null;
    const clientId = typeof payload["azp"] === "string" ? payload["azp"] : typeof payload["client_id"] === "string" ? payload["client_id"] : null;
    if (!userId || !clientId) return null;
    if (!(await (deps.allowed ?? consentStands(deps.pool))(userId, clientId))) return null;
    const [user] = (await deps.pool().query(`select "id", "login", "githubId", "name", "email", "emailVerified", "role" from "lines_user" where "id" = $1`, [userId])).rows;
    if (!user) return null;
    const role = roleOf(outside as Outside, user);
    const handle = signerOf(user);
    if (!handle || role === "waiting" || !mayConnect(role)) return null;
    return { userId, handle, role, clientId };
  } catch {
    return null;
  }
}
