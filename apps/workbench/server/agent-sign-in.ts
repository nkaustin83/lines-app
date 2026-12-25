// Lines as the sign-in server for agents, G2 redone by Nate's order of Dec 18, item 1, with Better Auth's own MCP plugin. The
// orchestrator's call, Dec 18: CIMD, with open registration off. A person's agent opens Lines' sign-in in the browser; they sign in
// the way they always do, and press Allow.
//
// It imports nothing of Better Auth's: the plugins are handed in, from "better-auth/plugins", "@better-auth/mcp" and
// "@better-auth/cimd", by the channel that serves Lines in agents/brief, as the email code plugin is. Nothing of the sign-in
// server is reachable but the routes listed here: register, the client routes, userinfo, introspect and the rest are never mounted.
import { agentSignIn, AUTH_PATH, mayConnect, OAUTH, readSignIn } from "./agent-access.ts";
import { AUTHORIZE_PATH, signInFirst, whyNotThisKind } from "./agent-gate.ts";
import { ASKED_SCOPES, asking, CLIENT_AUTH, GRANTS } from "./agent-plugins.ts";
import type { CallerDeps } from "./agent-caller.ts";
import type { Route } from "./hosted.ts";
import type { PeoplePool } from "./people.ts";

export { type AgentKit, agentPlugins, AGENT_TABLES, ALLOW_PAGE, ASKED_SCOPES, CLIENT_AUTH, GRANTS, JWKS_TABLE } from "./agent-plugins.ts";
import { answered } from "./heard.ts";
import { rowOf } from "./kept.ts";
import { keepTerminal, TERMINAL } from "./terminal-app.ts";
import { gaveNoAnswer, NO_ANSWER, settingsUnread } from "./no-answer.ts";
import { account, authOf, type Outside, page, say } from "./sign-in.ts";
import { thrown } from "./trouble.ts";

/**
 * What the plugin's metadata names that Lines never mounts, and the ways in that go with them; the token route's signing list for a
 * client's own key, which Lines never takes (the token route refuses a client_assertion); and back-channel logout, which no client here
 * can use. DPoP stays: the token route binds a token to the agent's key, and agentCaller takes it only with that key's proof. The
 * revoke route's two lists stay as the plugin writes them: Claude Code 2.1.352 reads revocation_endpoint_auth_methods_supported, and
 * the plugin's list has no "none", so naming "none" there could change what Claude Code does when it revokes. Kept until that is known.
 */
export const UNSERVED = [
  "introspection_endpoint",
  "introspection_endpoint_auth_methods_supported",
  "introspection_endpoint_auth_signing_alg_values_supported",
  "userinfo_endpoint",
  "end_session_endpoint",
  "registration_endpoint",
  "token_endpoint_auth_signing_alg_values_supported",
  // No client here can have a back-channel logout address: the CIMD plugin refuses a metadata document that names one, open
  // registration is off, and the routes that make or change a client are never mounted.
  "backchannel_logout_supported",
  "backchannel_logout_session_supported",
] as const;
/**
 * What the metadata says works here, in place of the plugin's own lists, which name client_credentials and three ways in with a secret
 * or a key: the two grants, and no secret at the token route. They are what Claude Code's own client metadata document declares:
 * grant_types authorization_code and refresh_token, token_endpoint_auth_method none. The real plugin refuses the rest:
 * agent-sign-in.test.ts.
 */
export const SERVED = { grant_types_supported: GRANTS, token_endpoint_auth_methods_supported: CLIENT_AUTH } as const;

/** Better Auth, as sign-in.ts keeps it, with the plugins' own server calls. */
type AgentAuth = { handler(request: Request): Promise<Response>; api: { getJwks?: (a?: object) => Promise<unknown> } };

/**
 * Authorize is a page the browser loads, never a call a script reads. The plugin answers {"redirect": true, "url"} as JSON in place
 * of a 302 when the request's sec-fetch-mode is "cors" or its accept names application/json, and a browser then shows that text:
 * seen in production on Dec 18, by what set those headers not known. So the plugin is handed the request as a page load, and an answer
 * that is still that JSON becomes the 302 it stands for, with its cookies. Where it goes is the plugin's choice alone, as before. Every
 * move from authorize is no-store: it may carry a code, or the signed query for the Allow page.
 */
function asPageLoad(request: Request): Headers {
  const headers = new Headers(request.headers);
  headers.set("accept", "text/html");
  headers.set("sec-fetch-mode", "navigate");
  return headers;
}
// It reads the answer once, and makes its own Response for anything it changes: no clone, and nothing only one kind of Response has.
async function moved(answer: Response): Promise<Response> {
  const cookies = (): string[] => {
    const h = answer.headers as Headers & { getSetCookie?: () => string[] };
    if (typeof h.getSetCookie === "function") return h.getSetCookie();
    const one = h.get("set-cookie");
    return one ? [one] : [];
  };
  const go = (location: string, status = 302) => {
    const headers = new Headers({ location, "cache-control": "no-store" });
    for (const cookie of cookies()) headers.append("set-cookie", cookie);
    return new Response(null, { status, headers });
  };
  const location = answer.headers.get("location");
  if (answer.status >= 300 && answer.status < 400 && location) return go(location, answer.status);
  if (answer.status !== 200 || !(answer.headers.get("content-type") ?? "").includes("application/json")) return answer;
  const text = await answer.text();
  type Said = { redirect?: unknown; url?: unknown } | null;
  let said: Said;
  try {
    said = JSON.parse(text) as Said;
  } catch {
    said = null;
  }
  if (said && said.redirect === true && typeof said.url === "string") return go(said.url);
  return new Response(text, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
}

/**
 * A request to the sign-in server at its own path, with the asker's headers and body as they came, or with the headers given. The
 * asker's request is only ever read, never handed to Request as the one to copy: the Brief's server passes its own kind of request
 * (srvx's), which is not the runtime's own Request, and copying one threw "Cannot read private member #state" in the owner walk.
 */
function at(request: Request, path: string, headers?: Headers): Request {
  const url = new URL(request.url);
  const to = `${url.origin}${path}${url.search}`;
  if (!headers) return new Request(to, request);
  const body = request.method === "GET" || request.method === "HEAD" ? {} : { body: request.body, duplex: "half" };
  return new Request(to, { method: request.method, headers, ...body } as RequestInit);
}

const UNREAD = "This Lines could not reach its database, so nothing was allowed. Try again from your application.";
/** Once the sign-in server has the press, an Allow may be kept though its answer was lost. So this says nothing of what was allowed. */
export const LOST = "This Lines could not reach its database. Try again from your application.";
/**
 * The sign-in server's routes an agent and a person need, and no others: authorize, with Lines' own step in front of it; the token;
 * the Allow; a revoke; the keys; and the server's metadata where RFC 8414 puts it for an issuer with a path.
 */
export function agentAuthRoutes(outside: Outside, pool?: () => PeoplePool): Route[] {
  /** In the words an application is answered in. */
  const noAnswer = (why = UNREAD) => say(503, { error: "server_error", error_description: why });
  const sent = async (request: Request, path = new URL(request.url).pathname, headers?: Headers, silent = () => noAnswer(LOST)): Promise<Response> => {
    // A copy that has never read its settings cannot say that there is no sign-in server here.
    if (settingsUnread()) return noAnswer();
    const auth = authOf(outside) as AgentAuth | null;
    if (!auth || !agentSignIn(outside.env)) return new Response(null, { status: 404 });
    try {
      return await answered(() => auth.handler(at(request, path, headers)));
    } catch (e) {
      if (gaveNoAnswer(thrown(e))) return silent();
      throw e;
    }
  };
  /** Where a request is in the terminal app's name, its row and its link are put right first. It throws with no database. */
  const known = async (q: URLSearchParams): Promise<void> => {
    const at = readSignIn(outside.env);
    if (pool && at && q.getAll("client_id").includes(TERMINAL.id)) await keepTerminal(pool(), at.resource);
  };
  /** One application, one kind of access: the words that refuse this request for this person, or null. It throws with no database. */
  const notThisKind = async (who: { id: string }, q: URLSearchParams): Promise<string | null> => {
    const query = async (sql: string, values: unknown[] = []) => (pool ? (await pool().query(sql, values)).rows : []);
    const mine = await rowOf(query, who);
    const [had] = mine ? await query(`select "scopes" from "${OAUTH.consent}" where "userId" = $1 and "clientId" = $2 limit 1`, [mine, q.get("client_id") ?? ""]) : [];
    return whyNotThisKind(q, had?.["scopes"]);
  };
  /** What an authorize request asks for: in its address, or, sent as a form, in its body. */
  const askedBy = async (request: Request): Promise<URLSearchParams> => {
    const q = new URLSearchParams(new URL(request.url).search);
    if (request.method === "POST") for (const [k, v] of new URLSearchParams(await request.clone().text())) q.append(k, v);
    return q;
  };
  /**
   * The request as the plugin is to have it: every new connect shows the Allow page, and one that names no scope is for asking.
   *
   * While an Allow stands, the plugin sends an application its code with no page shown, unless it says prompt=consent itself. An
   * application's name is its own word, so another program on the person's computer could use it and leave that out. So Lines says it for
   * every one, in place of whatever was said: "none" would show no page, and a person is signed in by now in any case. The orchestrator's
   * order of Dec 20. A refresh opens no browser and is asked nothing.
   *
   * An agent that names no scope wants to ask, as it did while that was the one thing there was. The plugin would take it to want every
   * scope there is, reading too, and one application holds one kind. One that names the address for reading and no scope is refused
   * before this.
   */
  const asLinesAsks = async (request: Request, q: URLSearchParams): Promise<Request> => {
    const url = new URL(request.url);
    const post = request.method === "POST";
    const form = new URLSearchParams(post ? await request.clone().text() : url.search);
    form.set("prompt", "consent");
    if (post) url.searchParams.delete("prompt");
    if (!q.getAll("scope").some((s) => s.trim())) {
      form.set("scope", ASKED_SCOPES.join(" "));
      if (post) url.searchParams.delete("scope");
    }
    if (!post) url.search = form.toString();
    const headers = new Headers(request.headers);
    headers.delete("content-length");
    return new Request(url.href, { method: request.method, headers, ...(post ? { body: form.toString() } : {}) });
  };
  const authorize = async (came: Request) => {
    let request = came;
    const who = await account(request, outside);
    if (who === NO_ANSWER) return page(503, "Not connected", UNREAD);
    const role = who && who.role !== "waiting" ? who.role : who ? "waiting" : null;
    const first = signInFirst(request, role);
    if (first) return first;
    if (!who || !mayConnect(role)) return new Response(null, { status: 403 });
    try {
      const q = await askedBy(request);
      await known(q);
      const not = await notThisKind(who, q);
      if (not) return page(409, "Not connected", not);
      request = await asLinesAsks(request, q);
    } catch {
      return page(503, "Not connected", UNREAD);
    }
    const asked = request;
    return moved(await asking().run({ role }, () => sent(asked, undefined, asPageLoad(asked), () => page(503, "Not connected", UNREAD))));
  };
  // A client that signs in with its own key would have the server fetch that key set from an address it names. Claude Code signs in
  // as a public client and needs none, so a request that carries a client assertion is refused before the plugin sees it.
  const token = async (request: Request) => {
    const body = await request.clone().text();
    if (/(^|&)client_assertion(_type)?=/.test(body)) return Response.json({ error: "invalid_client", error_description: "Lines takes no client assertion. Sign in as a public client." }, { status: 401 });
    try {
      await known(new URLSearchParams(body));
    } catch {
      return noAnswer();
    }
    return sent(request);
  };
  // Allow is held to one kind of access too: two Allow pages may be open at once, each from before the other was pressed.
  const consent = async (request: Request) => {
    const who = await account(request, outside);
    if (who === NO_ANSWER) return noAnswer();
    const said = (await request.clone().json().catch(() => null)) as { accept?: unknown; oauth_query?: unknown } | null;
    if (who && said?.accept === true && typeof said.oauth_query === "string") {
      try {
        const q = new URLSearchParams(said.oauth_query);
        await known(q);
        const not = await notThisKind(who, q);
        if (not) return Response.json({ error: "access_denied", error_description: not }, { status: 409 });
      } catch {
        return noAnswer();
      }
    }
    return sent(request);
  };
  // The server's metadata names only what Lines mounts: the plugin's own document also names introspection, userinfo and the rest,
  // which are never served here; and it names only the grants and ways in that work here (SERVED).
  // An answer that is not the document, an error, an empty body, or anything not a JSON object, is a plain 502, never passed through
  // untrimmed, and it never throws: only agents' sign-in stops. A copy with no sign-in server for agents answers 404, as before.
  const metadata = async (request: Request) => {
    if (settingsUnread()) return noAnswer();
    if (!authOf(outside) || !agentSignIn(outside.env)) return new Response(null, { status: 404 });
    let got: Response;
    try {
      got = await sent(request, `${AUTH_PATH}/.well-known/oauth-authorization-server`);
    } catch {
      return Response.json({ error: "server_error", error_description: "The sign-in server gave no metadata." }, { status: 502 });
    }
    if (!got.ok) return Response.json({ error: "server_error", error_description: "The sign-in server gave no metadata." }, { status: 502 });
    let doc: unknown;
    try {
      doc = JSON.parse(await got.text());
    } catch {
      doc = null;
    }
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) return Response.json({ error: "server_error", error_description: "The sign-in server gave no metadata." }, { status: 502 });
    const named = { ...(doc as Record<string, unknown>) };
    for (const name of UNSERVED) delete named[name];
    for (const [name, list] of Object.entries(SERVED)) named[name] = [...list];
    return Response.json(named, { headers: { "cache-control": got.headers.get("cache-control") ?? "no-store" } });
  };
  return [
    { method: "GET", path: AUTHORIZE_PATH, handler: authorize },
    { method: "POST", path: AUTHORIZE_PATH, handler: authorize },
    { method: "POST", path: `${AUTH_PATH}/oauth2/token`, handler: token },
    { method: "POST", path: `${AUTH_PATH}/oauth2/consent`, handler: consent },
    { method: "POST", path: `${AUTH_PATH}/oauth2/revoke`, handler: (r) => sent(r) },
    { method: "GET", path: `${AUTH_PATH}/jwks`, handler: (r) => sent(r) },
    { method: "GET", path: `/.well-known/oauth-authorization-server${AUTH_PATH}`, handler: metadata },
  ];
}

/** What agentCaller needs, made from Lines' own sign-in server, for the runs lane's channel. */
export function agentCallerDeps(outside: Outside & { pool?: () => PeoplePool }, verify: CallerDeps["verify"]): CallerDeps | null {
  const auth = authOf(outside) as AgentAuth | null;
  const pool = outside.pool;
  if (!auth || !pool || !auth.api.getJwks) return null;
  const getJwks = auth.api.getJwks.bind(auth.api);
  return { pool, verify, jwks: async () => (await getJwks()) as { keys: Record<string, unknown>[] } | undefined };
}
