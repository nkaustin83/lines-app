// The sign-in server for agents' own plugins, G2 redone, made with Lines' rules: its tables under Lines' names, open registration
// off, and the fetch rules of agent-gate.ts. Kept apart from the routes, so sign-in.ts may import it without importing itself back.
import { AsyncLocalStorage } from "node:async_hooks";

import { agentSignIn, OAUTH } from "./agent-access.ts";
import { mayFetchClientJwks, mayFetchMetadata } from "./agent-gate.ts";
import type { Env } from "./sign-in.ts";
import type { PeoplePool } from "./people.ts";

/** The plugins' own makers, handed in. P is what they make, so the options type-check where betterAuth takes them. */
export type AgentKit<P> = {
  readonly jwt: (options: never) => P;
  readonly mcp: (options: never) => P;
  readonly cimd: (options: never) => P;
  /** "@better-auth/cimd/node"'s own transport: it pins a checked public address and never follows a redirect. */
  readonly fetchClientMetadataResource: unknown;
};

/** The sign-in server's tables, under Lines' names, as every Lines table is. */
export const AGENT_TABLES = {
  oauthClient: OAUTH.client,
  oauthAccessToken: OAUTH.access,
  oauthRefreshToken: OAUTH.refresh,
  oauthConsent: OAUTH.consent,
  oauthClientAssertion: "lines_oauth_client_assertion",
  oauthResource: "lines_oauth_resource",
  oauthClientResource: "lines_oauth_client_resource",
} as const;
export const JWKS_TABLE = "lines_jwks";

/**
 * Where a person allows an agent: the signed-in page, which shows the Allow page when it comes with the plugin's own signed query
 * (its client_id and sig). A plain path: the plugin adds its query with a "?" of its own.
 */
export const ALLOW_PAGE = "/admin.html";
/** What an agent may ask for: Lines' one scope, and a refresh, so a connection lasts past the hour of one token. */
export const ASKED_SCOPES = ["lines.ask", "offline_access"] as const;
/** How an agent gets a token here, and no other way: a code from the sign-in flow, and its refresh. */
export const GRANTS = ["authorization_code", "refresh_token"] as const;
/** How an agent proves it is itself at the token and revoke routes: by nothing but its address. Lines keeps no secret and fetches no key set. */
export const CLIENT_AUTH = ["none"] as const;

/** Who the authorize request was let through for, by the step in front of it: read by the fetch rule for that request alone. */
let made: AsyncLocalStorage<{ role: string | null }> | null = null;
/**
 * Made the first time an authorize request needs it, never as this file loads: the review pages run this server's code in a browser,
 * where node:async_hooks is an empty stand-in, and a store made at load stopped the whole page there.
 */
export const asking = (): AsyncLocalStorage<{ role: string | null }> => (made ??= new AsyncLocalStorage());

/** Whether some person here has already allowed this client. */
const allowedBefore = (pool: () => PeoplePool) => async (clientId: string) =>
  (await pool().query(`select 1 from "${OAUTH.consent}" where "clientId" = $1 limit 1`, [clientId])).rows.length > 0;

/** The plugins, with Lines' rules, or none where this copy's address is not set. */
export function agentPlugins<P>(env: Env, kit: AgentKit<P> | undefined, pool: () => PeoplePool): P[] {
  const at = agentSignIn(env);
  if (!kit || !at) return [];
  return [
    // The keys the tokens are signed with. Its own token route is shut: an agent's token comes from the sign-in flow alone.
    kit.jwt({ disableSettingJwtHeader: true, schema: { jwks: { modelName: JWKS_TABLE } } } as never),
    kit.mcp({
      resource: at.resource,
      loginPage: "/admin.html",
      consentPage: ALLOW_PAGE,
      scopes: [...ASKED_SCOPES],
      // The token route refuses any other grant, client_credentials among them, whatever a client's metadata says.
      grantTypes: [...GRANTS],
      // Open registration stays off: the orchestrator's call, Dec 18.
      allowDynamicClientRegistration: false,
      allowUnauthenticatedClientRegistration: false,
      schema: Object.fromEntries(Object.entries(AGENT_TABLES).map(([model, modelName]) => [model, { modelName }])),
    } as never),
    kit.cimd({
      fetchClientMetadataResource: kit.fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
      // A stranger can make the server fetch nothing: agent-gate.ts.
      isMetadataDocumentUrlAllowed: (clientIdUrl: string, ctx: { path?: string } | undefined) =>
        mayFetchMetadata(clientIdUrl, { path: String(ctx?.path ?? ""), role: async () => asking().getStore()?.role ?? null, allowedBefore: allowedBefore(pool) }),
      isCrossOriginJwksUriAllowed: mayFetchClientJwks,
    } as never),
  ];
}

/** The key plugin's table, under Lines' name, Phase J. */
export const KEY_TABLE = "lines_api_key";
/** A key as it is made: lines_, which a secret scanner can know it by, and 64 letters. */
export const KEY_PREFIX = "lines_";
export const KEY_SHAPE = /^lines_[A-Za-z]{64}$/;
/** How much of a key is kept to tell it from another: lines_ and four letters. The plugin's own six would be lines_ for every key. */
export const KEY_FIRST = 10;
/** The longest name a person may give one. */
export const KEY_NAME_MOST = 64;
/**
 * The key plugin's own web routes, all shut: Lines makes, lists and ends keys by its own routes, agent-routes.ts, and mounts none of
 * these. Shut here too, so one that is handed to Better Auth by mistake still answers 404.
 */
export const KEY_ROUTES_OFF = ["/api-key/create", "/api-key/get", "/api-key/update", "/api-key/delete", "/api-key/list", "/api-key/verify", "/api-key/delete-all-expired-api-keys"];

/**
 * The key plugin with Lines' rules, as probe 1 of Dec 19 found it must be set: a key never stands in for a sign-in; its own limit is
 * off, since it counts by a window each ask moves, and stops a steady asker (asks.ts has Lines' own); and nothing here ends a key by
 * time or by use, by Nate's order, item 11.
 */
export function keyPlugins<P>(apiKey: ((options: never) => P) | undefined): P[] {
  if (!apiKey) return [];
  return [
    apiKey({
      enableSessionForAPIKeys: false,
      defaultPrefix: KEY_PREFIX,
      startingCharactersConfig: { shouldStore: true, charactersLength: KEY_FIRST },
      requireName: true,
      maximumNameLength: KEY_NAME_MOST,
      rateLimit: { enabled: false },
      schema: { apikey: { modelName: KEY_TABLE } },
    } as never),
  ];
}
