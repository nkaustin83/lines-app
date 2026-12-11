// Sign in with GitHub, for the people of one Lines, with Better Auth. Nate's words, Dec 10: "No Auth, means a free for all."
// And: "I've been using betterAuth, it's been very simple to implement." Better Auth does the sign-in at GitHub, with state
// and PKCE, and keeps each session and each person's GitHub token in the admin's own Postgres. Lines says who gets in: the
// GitHub logins in LINES_ADMINS, and whoever the owner has said yes to. Nate's words, Dec 11: "I also noticed we don't have a
// create account portal or method - that needs to exist." So anyone may create an account, and it waits: it is let in to
// nothing until the owner says yes, server/people.ts. Someone who only signs in, and has none, is told so, and not a row is kept.
//
// Every route that writes, races, or shows a rule's evidence is made with one of three guards: member(), admin(), owner().
// With anything missing from its settings it is closed: no one signs in, and no one is taken for signed in.
//
// It imports nothing that is not node's own. Better Auth is handed to it, by the channel that serves it in agents/brief.
import config from "../../../config/owner.json" with { type: "json" };

export type Env = Readonly<Record<string, string | undefined>>;

/** Under /eve/v1, where eve passes on an app's own routes wherever it is mounted. */
export const AT = "/eve/v1/lines";
export const ROUTES = { in: `${AT}/sign-in`, back: `${AT}/auth/callback/github`, refused: `${AT}/refused`, out: `${AT}/sign-out`, who: `${AT}/who` } as const;
const BETTER_AUTH = `${AT}/auth`;
/** Where an admin's page is. */
const HOME = "/admin.html";
/** Where one who has just signed in is put: in Rules, where the bar says who they are. */
const IN = "/admin.html?layout=canvas";
/** And the one for someone turned away, by Nate's pick, Dec 11: Lines' own look, and the GitHub account they came as. */
const TURNED_AWAY = "/admin.html?refused";
/** Who was turned away, kept in their own browser for two minutes, so the page can say it and no made-up link can. */
const CAME_AS = "lines.came-as";
/** That a person pressed Create an account, kept in their own browser while they are at GitHub. */
const CREATING = "lines.creating";
/** That a sign-in is being tried over, so it is tried over once. */
const OVER = "lines.over";

/** Where Vercel says who is asking. A person cannot set either there. */
const IP_FROM = ["x-vercel-forwarded-for", "x-forwarded-for"];
const HOURS_12 = 12 * 60 * 60;
/** How long a person may take at GitHub, in seconds. */
const MINUTES_10 = 10 * 60;
/** Why a sign-in let no one in, where something is done about it: they have no account, or they took too long. */
const NO_ACCOUNT = "no_account";
const TOO_LONG = "state_mismatch";

/** A GitHub login, whatever its letters' size. */
const isHandle = (login: unknown): login is string => typeof login === "string" && HANDLE.test(login.toLowerCase());
const HANDLE = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/;

/**
 * Who gets in: each GitHub login, big and small letters alike, and the number GitHub gave that account when LINES_ADMINS
 * names it, as ana:1234. A person can give up a login and another can take it, and the number never moves, so lines setup
 * writes it. With no one named, the owner alone, and with no owner, no one.
 */
export function adminsOf(env: Env, owner: string | null = config.github): ReadonlyMap<string, string | null> {
  const named = (env["LINES_ADMINS"] ?? "").split(",").map((h) => h.trim().replace(/^@/, "").toLowerCase()).filter(Boolean);
  // Set and unreadable is not the same as unset: a typo lets in no one, and never falls back to the owner.
  const all = named.length ? named : owner ? [owner.toLowerCase()] : [];
  return new Map(
    all.flatMap((one): [string, string | null][] => {
      const [handle = "", id, ...more] = one.split(":");
      if (!HANDLE.test(handle) || more.length || (id !== undefined && !/^[1-9]\d{0,15}$/.test(id))) return [];
      return [[handle, id ?? null]];
    })
    // One named twice, with a number and without, is held to the number.
    .sort(([, a], [, b]) => (a === null ? 0 : 1) - (b === null ? 0 : 1)),
  );
}

/** What GitHub says is a whole account: a login one can have, and its number. */
const isAccount = (login: unknown, id: unknown): login is string => isHandle(login) && /^[1-9]\d{0,15}$/.test(String(id));

function isAdmin(env: Env, login: unknown, githubId: unknown): boolean {
  if (typeof login !== "string" || !login) return false;
  const want = adminsOf(env).get(login.toLowerCase());
  return want === null || (want !== undefined && want === String(githubId));
}

/** One cookie of ours, as the browser sent it, whichever way its name is written. */
const kept = (headers: { get(name: string): string | null } | null | undefined, name: string): string | null =>
  new RegExp(`(?:^|;\\s*)(?:__Secure-)?${name.replace(".", "\\.")}=([^;]*)`).exec(headers?.get("cookie") ?? "")?.[1] ?? null;
/** And one to set. No seconds takes it away. */
const keeps = (name: string, value: string, seconds: number, address: string): string => {
  const secure = address.startsWith("https:");
  return `${secure ? "__Secure-" : ""}${name}=${value}; Max-Age=${seconds}; Path=/; HttpOnly${secure ? "; Secure" : ""}; SameSite=Lax`;
};

/** This Lines' own address, as a browser names it. BETTER_AUTH_URL, or the project's own on Vercel. Null when it is neither. */
export function addressOf(env: Env): string | null {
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
 * Vercel's Skew Protection lets a browser ask for an old deployment at this Lines' own address, with the admins that one was
 * made with, so someone taken off the list could ask for the day they were on it. With it on, no one signs in.
 */
const skewed = (env: Env): boolean => env["VERCEL_SKEW_PROTECTION_ENABLED"] === "1";

/**
 * Better Auth's own options, for betterAuth(), or null when any setting it needs is missing: then no one signs in. `database` is
 * a pg Pool, or anything Better Auth takes for one.
 */
export function signInOptions<D>(env: Env, database: D) {
  const address = addressOf(env);
  const clientId = env["LINES_GITHUB_CLIENT_ID"];
  const clientSecret = env["LINES_GITHUB_CLIENT_SECRET"];
  const secret = env["BETTER_AUTH_SECRET"];
  if (skewed(env)) return null;
  // A short secret could be guessed from one cookie, so anything under 32 characters is no secret.
  if (!address || !clientId || !clientSecret || !secret || secret.length < 32) return null;
  return {
    appName: "Lines",
    baseURL: address,
    basePath: BETTER_AUTH,
    secret,
    database,
    // The login is how an admin is known, so there is no way for one to change their own.
    disabledPaths: ["/update-user"],
    trustedOrigins: [address],
    socialProviders: {
      github: {
        clientId,
        clientSecret,
        // A login given up or changed is read afresh each time.
        overrideUserInfoOnSignIn: true,
        // Better Auth wants an email address of everyone, and Lines has no use for one. So it is given GitHub's own address for
        // that account's number, which reaches no one, and no person's real one is kept.
        mapProfileToUser: (profile: { login: string; id: number | string; name?: string | null }) => ({ name: (profile.name || profile.login || "").slice(0, 80), login: profile.login, githubId: String(profile.id), email: `${profile.id}@users.noreply.github.com` }),
      },
    },
    user: {
      modelName: "lines_user",
      additionalFields: { login: { type: "string" as const, required: true }, githubId: { type: "string" as const, required: true }, role: { type: "string" as const, required: false, input: false } },
      // Better Auth asks this before it keeps a row of anyone, new or known, with what GitHub says of them now. What it
      // refuses is not kept, and gets no session. A new one is kept only when it is an admin's, or they pressed Create an account.
      validateUserInfo({ source }: { source: { action?: string | undefined; oauth?: { profile?: Record<string, unknown> | undefined } | undefined } }, ctx?: { headers?: Headers | undefined } | null) {
        const { login, id } = source.oauth?.profile ?? {};
        if (isAdmin(env, login, id)) return undefined;
        if (isAccount(login, id) && (source.action === "sign-in" || (source.action === "create-user" && kept(ctx?.headers, CREATING) === "1"))) return undefined;
        return { error: NO_ACCOUNT, errorDescription: isHandle(login) ? login : "" };
      },
    },
    session: { modelName: "lines_session", expiresIn: HOURS_12, disableSessionRefresh: true },
    account: {
      modelName: "lines_account",
      // The GitHub tokens are kept sealed with the secret, so the database alone gives none away.
      encryptOAuthTokens: true,
      // One GitHub account is one person: nothing in common ever makes two of them one.
      accountLinking: { enabled: false },
    },
    verification: { modelName: "lines_verification" },
    // Ten tries a minute from one place, counted in the database, so every copy of the server counts the same.
    rateLimit: { enabled: true, storage: "database" as const, modelName: "lines_rate_limit", window: 60, max: 60, customRules: { "/sign-in/social": { window: 60, max: 10 }, "/callback/*": { window: 60, max: 10 } } },
    onAPIError: { errorURL: address + ROUTES.refused },
    advanced: { cookiePrefix: "lines", useSecureCookies: address.startsWith("https:"), ipAddress: { ipAddressHeaders: IP_FROM },
      // Better Auth's cookie for a sign-in lasts five minutes, and its row ten. Dec 11, 9:57 a.m.: Nate took longer than five at
      // GitHub, and the sign-in failed. Both last ten now, and one that still took too long is tried over: callback().
      cookies: { state: { attributes: { maxAge: MINUTES_10 } } },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" as const } },
    telemetry: { enabled: false },
  };
}

/** The little of Better Auth this uses: what betterAuth() gives, made with signInOptions. */
export type Auth = {
  handler(request: Request): Promise<Response>;
  api: {
    getSession(a: { headers: Headers }): Promise<{ session: { id: string }; user: Record<string, unknown> } | null>;
    listUserAccounts(a: { headers: Headers }): Promise<{ id: string; providerId: string }[]>;
    getAccessToken(a: { headers: Headers; body: { accountId: string } }): Promise<{ accessToken?: string | undefined }>;
  };
};
/** `auth` gives Better Auth, or null when signInOptions was. It may throw, as when there is no database. */
export type Outside = { readonly env: Env; auth(): Auth | null; /** The one owner's GitHub login. config/owner.json's, unless it is given. */ readonly owner?: string | null };
/** Better Auth, when it can be had. With no database there is no sign-in, and the rest of Lines goes on. */
function authOf({ auth }: Outside): Auth | null {
  try {
    return auth();
  } catch {
    return null;
  }
}

/**
 * The request came to this Lines' own address. Vercel keeps every past deployment, each with the admins it was made with, at
 * an address of its own: at any but the one named here, no one signs in, so an old one lets no one back in.
 */
const atHome = (request: Request, address: string): boolean => (request.headers.get("host") ?? new URL(request.url).host).toLowerCase() === new URL(address).host;

/** What a person may do here. The owner: everything. An admin also races. A member reads, chats, and drafts. One who waits: nothing. */
export type Role = "owner" | "admin" | "member";
export type Account = { readonly handle: string; readonly id: string; readonly role: Role | "waiting" };
export type Session = Account & { readonly role: Role };

/** LINES_ADMINS comes first, so what let a person in before accounts lets them in now. Then the owner's yes, on their row. */
export function roleOf({ env, owner = config.github }: Outside, { login, githubId, role }: Record<string, unknown>): Account["role"] {
  if (isAdmin(env, login, githubId)) return owner && String(login).toLowerCase() === owner.toLowerCase() ? "owner" : "admin";
  return role === "admin" || role === "member" ? role : "waiting";
}
/** Their own LINES_ADMINS says so, and not a row, so it is not for a press to change. */
export const isNamed = ({ env }: Outside, { login, githubId }: Record<string, unknown>): boolean => isAdmin(env, login, githubId);

/** Who is signed in, let in or still waiting, or null. Read each time, so a person taken off is out at once. */
export async function account(request: Request, outside: Outside): Promise<Account | null> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (!auth || !address || !atHome(request, address)) return null;
  try {
    const got = await auth.api.getSession({ headers: request.headers });
    const { login, githubId } = got?.user ?? {};
    return isAccount(login, githubId) ? { handle: login, id: String(githubId), role: roleOf(outside, got?.user ?? {}) } : null;
  } catch {
    // No answer from the database is no one signed in.
    return null;
  }
}
/** Who is signed in and let in, or null. */
export async function session(request: Request, outside: Outside): Promise<Session | null> {
  const a = await account(request, outside);
  return a && a.role !== "waiting" ? { ...a, role: a.role } : null;
}

/** The signed-in person's own GitHub token, or null when it has ended and cannot be had again. Only the server ever holds it. */
async function tokenOf(request: Request, auth: Auth): Promise<string | null> {
  const { headers } = request;
  // Better Auth asks GitHub for a new one when the old one's 8 hours are up. Two requests at once ask twice, and GitHub takes
  // only the first, so the second looks again for what the first was given.
  for (let tries = 0; tries < 2; tries++) {
    try {
      const account = (await auth.api.listUserAccounts({ headers })).find((a) => a.providerId === "github");
      const token = account ? (await auth.api.getAccessToken({ headers, body: { accountId: account.id } })).accessToken : null;
      if (token || !account) return token ?? null;
    } catch {
      // Once more, and then there is none.
    }
  }
  return null;
}

/** A browser says when another site's page is asking. One that says nothing is not held to it: an old one, or no browser. */
const fromAnother = (request: Request): boolean => ["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? "");

/** The request came from this Lines' own page, as the browser says. One that says nothing is refused: it is not a page's. */
export function fromHere(request: Request, env: Env): boolean {
  const address = addressOf(env);
  return address !== null && request.headers.get("origin") === address;
}

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const say = (status: number, body: unknown): Response => Response.json(body, { status, headers: NO_STORE });

const READS = ["GET", "HEAD"];
export type Admin = Session & {
  /** The admin's own GitHub token, or null when it has ended: then the route says to sign in again, and never uses another. */
  token(): Promise<string | null>;
};

type Guarded = (route: (request: Request, who: Admin) => Response | Promise<Response>, outside: Outside) => (request: Request) => Promise<Response>;
/**
 * A guard. A route made with one runs only for a person signed in here whose role may, and one that could change anything only
 * when the browser says the press came from this page. It answers everyone else itself, so a route cannot forget to look.
 */
const guard = (may: readonly Role[], why: string): Guarded => (route, outside) =>
  async (request) => {
    if (fromAnother(request) || (!READS.includes(request.method) && !fromHere(request, outside.env))) return say(403, { why: "That did not come from this page." });
    const auth = authOf(outside);
    const s = await account(request, outside);
    if (!s || !auth) return say(401, { why: "Sign in first." });
    const { role } = s;
    if (role === "waiting") return say(403, { why: "Your account waits for the owner's yes." });
    if (!may.includes(role)) return say(403, { why });
    const got = await route(request, { ...s, role, token: () => tokenOf(request, auth) });
    const headers = new Headers(got.headers);
    for (const [k, v] of Object.entries(NO_STORE)) headers.set(k, v);
    return new Response(got.body, { status: got.status, headers });
  };
/** For anyone the owner has said yes to. */
export const member = guard(["owner", "admin", "member"], "");
/** For an admin, and the owner. */
export const admin = guard(["owner", "admin"], "Only this Lines' admins can do that.");
/** For the owner alone. */
export const owner = guard(["owner"], "Only this Lines' owner can do that.");

const escaped = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A plain page that runs nothing and loads nothing. */
function page(status: number, title: string, words: string): Response {
  const headers = new Headers({ ...NO_STORE, "content-type": "text/html; charset=utf-8", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${escaped(title)}</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:15vh auto;padding:0 1rem;color-scheme:light dark"><h1 style="font-size:1.25rem">${escaped(title)}</h1><p>${escaped(words)}</p><p><a href="/">Back to Lines</a></p></body></html>`,
    { status, headers },
  );
}
const go = (to: string): Response => new Response(null, { status: 302, headers: { ...NO_STORE, location: to } });

const NOT_SET_UP = "Sign-in is not set up for this Lines yet. Its owner sets it up from their own machine, with lines setup.";
const AGAIN = "That sign-in did not finish. Go back to Lines and sign in again.";
const TOO_MANY = "That is too many tries. Wait a minute, and sign in again.";
const SKEWED = "Sign-in is off while Vercel's Skew Protection is on for this project, since an old deployment could let back in someone taken off the list. Its owner turns that off in the project's settings, and deploys again.";
const notSetUp = (env: Env) => (skewed(env) ? page(404, "Sign-in is off", SKEWED) : page(404, "Not set up yet", NOT_SET_UP));
const again = () => page(502, "Sign in again", AGAIN);

/** A request to Better Auth, at its own address, with what the browser sent that it needs. */
function toBetterAuth(request: Request, address: string, path: string, body?: unknown): Request {
  const headers = new Headers({ origin: address });
  for (const name of ["cookie", "user-agent", ...IP_FROM]) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  if (body === undefined) return new Request(address + path, { headers });
  headers.set("content-type", "application/json");
  return new Request(address + path, { method: "POST", headers, body: JSON.stringify(body) });
}
/** What Better Auth set on the browser, and nothing else of its answer. */
function withCookies(response: Response, from: Response): Response {
  for (const c of from.headers.getSetCookie()) response.headers.append("set-cookie", c);
  return response;
}

/** Sends the browser to GitHub. */
export async function signIn(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (!auth || !address) return notSetUp(outside.env);
  // Another site's page may link to it, and may not use up a person's tries with a picture that is not one.
  if (fromAnother(request) && request.headers.get("sec-fetch-dest") !== "document") return say(403, { why: "That did not come from this page." });
  // From any other address, like an old deployment's, to this one, which starts the sign-in over.
  if (!atHome(request, address)) return go(address + ROUTES.in);
  try {
    const got = await auth.handler(toBetterAuth(request, address, `${BETTER_AUTH}/sign-in/social`, { provider: "github", callbackURL: HOME, errorCallbackURL: ROUTES.refused }));
    if (got.status === 429) return page(429, "Too many tries", TOO_MANY);
    const { url } = (await got.json()) as { url?: unknown };
    // Only ever to GitHub's own page.
    if (!got.ok || typeof url !== "string" || !url.startsWith("https://github.com/login/oauth/authorize?")) return again();
    const asked = new URL(request.url).searchParams;
    // Someone who came as the wrong account is asked which, where GitHub would send them straight back.
    const to = withCookies(go(asked.has("another") ? `${url}&prompt=select_account` : url), got);
    // Create an account is a press on this Lines' own page: no link on another site's makes one. A sign-in tried over, by way of
    // GitHub, is neither, and leaves what was pressed as it was.
    if (!fromAnother(request)) to.headers.append("set-cookie", asked.has("create") ? keeps(CREATING, "1", MINUTES_10, address) : keeps(CREATING, "", 0, address));
    return to;
  } catch {
    return again();
  }
}

/** Where GitHub sends the browser back. */
export async function callback(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (!auth || !address) return notSetUp(outside.env);
  if (!atHome(request, address)) return go(address + ROUTES.in);
  try {
    const got = await auth.handler(toBetterAuth(request, address, ROUTES.back + new URL(request.url).search));
    if (got.status === 429) return page(429, "Too many tries", TOO_MANY);
    const to = new URL(got.headers.get("location") ?? "", address);
    // Home, or the page that says why not. Nothing in the request can send a browser anywhere else.
    if (got.status !== 302 || to.origin !== address) return withCookies(again(), got);
    const why = to.searchParams.get("error") ?? "";
    if (to.pathname !== HOME && why === NO_ACCOUNT) {
      const as = to.searchParams.get("error_description");
      const turned = go(TURNED_AWAY);
      if (isHandle(as)) turned.headers.append("set-cookie", keeps(CAME_AS, as, 120, address));
      return withCookies(turned, got);
    }
    // They took too long, or began in two windows. Nothing was let through, so it begins again by itself, once: GitHub, which
    // they have already said yes to, sends them straight back.
    if (to.pathname !== HOME && why === TOO_LONG && kept(request.headers, OVER) === null) {
      const over = go(ROUTES.in);
      over.headers.append("set-cookie", keeps(OVER, "1", 60, address));
      return withCookies(over, got);
    }
    const done = go(to.pathname === HOME ? IN : ROUTES.refused);
    if (kept(request.headers, CREATING) !== null) done.headers.append("set-cookie", keeps(CREATING, "", 0, address));
    return withCookies(done, got);
  } catch {
    // Nothing of what went wrong is said: it could hold the code or the token.
    return again();
  }
}

/** The page for a sign-in that did not finish. */
export const refused = (): Response => page(400, "Sign in again", AGAIN);

/** Signs out this browser, and ends its session in the database. Only from this page, so no other site can sign a person out. */
export async function signOut(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (!address || !fromHere(request, outside.env)) return say(403, { why: "That did not come from this page." });
  if (!auth) return new Response(null, { status: 204, headers: NO_STORE });
  try {
    const got = await auth.handler(toBetterAuth(request, address, `${BETTER_AUTH}/sign-out`, {}));
    if (!got.ok) return say(502, { why: "You may still be signed in. Try again." });
    return withCookies(new Response(null, { status: 204, headers: NO_STORE }), got);
  } catch {
    return say(502, { why: "You may still be signed in. Try again." });
  }
}

/** For the page: whether sign-in is set up, who is signed in, and what they may do. It says nothing of who could be. */
export async function who(request: Request, outside: Outside): Promise<Response> {
  const a = await account(request, outside);
  const as = a ? null : kept(request.headers, CAME_AS);
  // Which commit is running, so an admin's page can tell when their own change is.
  const running = a && a.role !== "waiting" ? { running: outside.env["VERCEL_GIT_COMMIT_SHA"] ?? null } : {};
  return say(200, { setUp: authOf(outside) !== null && addressOf(outside.env) !== null, handle: a?.handle ?? null, ...(a ? { role: a.role } : {}), ...(isHandle(as) ? { cameAs: as } : {}), ...running });
}
