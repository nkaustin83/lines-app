// What may make the sign-in server fetch a stranger's address, G2 redone, by the orchestrator's rule of Dec 18: "a stranger can make
// the server fetch nothing." An agent names itself by an address, its Client ID Metadata Document, which the server would fetch. So:
//   1. At authorize, a person must be signed in, and be one who may connect, before anything is fetched. Anyone else is sent to sign
//      in first and brought back to the very same authorize request, and only to it.
//   2. At the token and refresh calls, which an agent makes with no session, only a client some person here has already allowed is
//      looked up. An unknown one causes no fetch.
//   3. A client's own key set, fetched from a jwks_uri, is never fetched: Claude Code signs in as a public client and needs none.
// It imports nothing but node's own, so it is tested apart from the plugin it is handed to.
import { AUTH_PATH, mayConnect } from "./agent-access.ts";

/** The authorize request's own path, the one place a sign-in may bring a person back to. */
export const AUTHORIZE_PATH = `${AUTH_PATH}/oauth2/authorize`;
/** Where a person signs in on the hosted workbench, and comes back from. */
export const SIGN_IN_PAGE = "/admin.html";

export type GateFacts = {
  /** The endpoint's path, without Better Auth's base path: /oauth2/authorize, /oauth2/token, and so on. */
  path: string;
  /** The signed-in person's role, read from the request's own session, or null. */
  role: () => Promise<string | null | undefined>;
  /** Whether some person here has already allowed this client. */
  allowedBefore: (clientId: string) => Promise<boolean>;
};

/** Before a metadata document is fetched: whether it may be, by the three rules. Anything it cannot tell is no. */
export async function mayFetchMetadata(clientIdUrl: string, facts: GateFacts): Promise<boolean> {
  try {
    const at = facts.path.replace(/\/+$/, "");
    if (at.endsWith("/oauth2/authorize")) return mayConnect(await facts.role());
    if (at.endsWith("/oauth2/token") || at.endsWith("/oauth2/revoke")) return await facts.allowedBefore(clientIdUrl);
    return false;
  } catch {
    return false;
  }
}

/** A client's own key set at an address it names: never fetched, rule 3. */
export const mayFetchClientJwks = (): boolean => false;

/**
 * Whether an address a sign-in is to come back to is this copy's own authorize request: the same path, on this origin, with its query.
 * Anything else is refused, so a sign-in can never send a person elsewhere.
 */
export function isOwnAuthorize(back: string | null | undefined, origin: string): boolean {
  if (typeof back !== "string" || !back.startsWith(`${AUTHORIZE_PATH}?`)) return false;
  try {
    const url = new URL(back, origin);
    return url.origin === new URL(origin).origin && url.pathname === AUTHORIZE_PATH && url.hash === "";
  } catch {
    return false;
  }
}

/**
 * In front of authorize: a person who may connect goes on; anyone else is sent to sign in, with the way back to this same request. Null
 * means go on. A person who waits is sent to sign in too, where the page tells them they wait.
 */
export function signInFirst(request: Request, role: string | null | undefined): Response | null {
  const url = new URL(request.url);
  if (url.pathname !== AUTHORIZE_PATH || mayConnect(role)) return null;
  const back = `${url.pathname}${url.search}`;
  if (!isOwnAuthorize(back, url.origin)) return null;
  return new Response(null, { status: 302, headers: { location: `${SIGN_IN_PAGE}?then=${encodeURIComponent(back)}`, "cache-control": "no-store" } });
}
