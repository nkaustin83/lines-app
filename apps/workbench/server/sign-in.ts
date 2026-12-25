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
// Nate's words, Dec 16: "github auth cannot be our only auth, what happened to better auth?" So, by his order of that day, Phase C,
// ways A and who A (planning's leans, his to overturn): beside GitHub, a code by email and Google, each on only when its settings
// are there, and anyone may come in by any of them, the owner too. A person may have GitHub, or not.
//
// It imports nothing that is not node's own. Better Auth is handed to it, by the channel that serves it in agents/brief, and so
// are Better Auth's email code plugin and Vercel's waitUntil, in the third argument to signInOptions.
import { createHmac } from "node:crypto";

import config from "../../../config/owner.json" with { type: "json" };

import { addressOf } from "./agent-access.ts";
import { type AgentKit, agentPlugins, KEY_ROUTES_OFF, keyPlugins } from "./agent-plugins.ts";
import { answered, hearing, hears, noted, notedPool, silentIn } from "./heard.ts";
import { hasAt, NAME_HAS_AT, NO_NAME, plainName } from "./names.ts";
import { gaveNoAnswer, inItsTime, late, LEAST_MS, NO_ANSWER, PRESS_MS, settingsUnread, TOKEN_LEAST_MS } from "./no-answer.ts";
import { ownerGitHub } from "./owner-file.ts";
import type { PeoplePool } from "./people.ts";
import { addedTo, keptBy, type Person, personFrom, type Row } from "./person.ts";
import { NUMBERS } from "./setting-of.ts";
import { asking } from "./trouble.ts";

export type Env = Readonly<Record<string, string | undefined>>;

/** Under /eve/v1, where eve passes on an app's own routes wherever it is mounted. */
export const AT = "/eve/v1/lines";
export const ROUTES = { in: `${AT}/sign-in`, back: `${AT}/auth/callback/github`, backGoogle: `${AT}/auth/callback/google`, code: `${AT}/sign-in/code`, enter: `${AT}/sign-in/enter`, refused: `${AT}/refused`, out: `${AT}/sign-out`, who: `${AT}/who` } as const;
export const BETTER_AUTH = `${AT}/auth`;
/** Where an admin's page is. */
export const HOME = "/admin.html";
/** The setup page, Phase D: a sign-in begun there comes back there, so the first may claim the owner at once. No other page. */
const SETUP_HOME = "/setup.html";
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
/** A way in whose address is already a Lines account's: linking by a matching address stays off, C5. */
const NOT_LINKED = "account_not_linked";
/** Google has not checked the address of the account they would add. */
const NOT_PROVED = "address_not_proved";

/** A GitHub login, whatever its letters' size. */
const isHandle = (login: unknown): login is string => typeof login === "string" && HANDLE.test(login.toLowerCase());
const HANDLE = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/;

/** An email address, as LINES_ADMINS may name one. Plain on purpose: it is only ever compared, whole, with one a person proved. */
const EMAIL = /^[^\s@:,]+@[^\s@:,]+\.[^\s@:,]+$/;
/** LINES_ADMINS, each entry trimmed, an @ before a handle forgiven, and big and small letters as one. */
const namedIn = (env: Env): string[] => (env["LINES_ADMINS"] ?? "").split(",").map((h) => h.trim().replace(/^@(?=[^@]*$)/, "").toLowerCase()).filter(Boolean);

/**
 * Who gets in by GitHub: each GitHub login, big and small letters alike, and the number GitHub gave that account when
 * LINES_ADMINS names it, as ana:1234. A person can give up a login and another can take it, and the number never moves, so lines
 * setup writes it, and one named with none is held to the number settings.ts kept, or is no one. With no one named, the owner alone, and with no owner, no one. An email address in the list is not a login:
 * adminEmailsOf has those.
 */
export function adminsOf(env: Env, owner: string | null = ownerGitHub()): ReadonlyMap<string, string | null> {
  const named = namedIn(env).filter((one) => !EMAIL.test(one));
  // Set and unreadable is not the same as unset: a typo lets in no one, and never falls back to the owner.
  const all = namedIn(env).length ? named : owner ? [owner.toLowerCase()] : [];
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

/**
 * Who gets in by an email address: each one LINES_ADMINS names, by Nate's order of Dec 16, C8. It counts only for an address
 * the person proved: by a code sent to it, or by Google, which says it checked it. Planning's call d, kept by the orchestrator.
 */
export const adminEmailsOf = (env: Env): ReadonlySet<string> => new Set(namedIn(env).filter((one) => EMAIL.test(one)));

/** What GitHub says is a whole account: a login one can have, and its number. */
const isAccount = (login: unknown, id: unknown): login is string => isHandle(login) && /^[1-9]\d{0,15}$/.test(String(id));
/** GitHub's own address for an account's number, which Lines gives Better Auth for a GitHub account: it reaches no one. */
const NOREPLY = /@users\.noreply\.github\.com$/;
/** An address this person proved is theirs, and never the made-up one a GitHub account is given. */
const provedEmail = ({ email, emailVerified }: Row): string | null => (typeof email === "string" && emailVerified === true && !NOREPLY.test(email) ? email.toLowerCase() : null);

/** Made by GitHub: a whole GitHub account, and the made-up address Lines gives one. A row read with no address is taken as one. */
export const cameByGitHub = ({ login, githubId, email }: Row): boolean => isAccount(login, githubId) && (typeof email !== "string" || NOREPLY.test(email));

/**
 * Whether the account a GitHub number opens was made by GitHub, read from its row as it is before an update. The hook for an update is
 * given what changes and not whose row it is, so this asks as Better Auth does, by the number. No answer is no: then who they are stays.
 */
async function githubMade(ctx: unknown, githubId: unknown): Promise<boolean> {
  type Finds = { context?: { internalAdapter?: { findAccountOwnerByKey?(key: { providerId: string; accountId: string }): Promise<{ user?: Row } | null> } } };
  const found = await (ctx as Finds | null | undefined)?.context?.internalAdapter?.findAccountOwnerByKey?.({ providerId: "github", accountId: String(githubId) });
  return found?.user ? cameByGitHub(found.user) : false;
}

/** GitHub's numbers for the handles that a setting names with none, as settings.ts kept them once. */
function keptNumber(env: Env, handle: string): string | null {
  try {
    const all = JSON.parse(env[NUMBERS] ?? "{}") as Record<string, unknown>;
    const number = Object.hasOwn(all, handle.toLowerCase()) ? all[handle.toLowerCase()] : null;
    return typeof number === "string" ? number : null;
  } catch {
    return null;
  }
}
/** LINES_OWNER_ACCOUNT, taken apart: a Lines account, or a GitHub handle with the number it says, as ana:1234, or none. */
function ownerKept(env: Env): { signer: string; number: string | null } | null {
  const value = env["LINES_OWNER_ACCOUNT"]?.trim();
  if (!value) return null;
  const [, handle, number] = /^@?([A-Za-z0-9-]{1,39}):([1-9]\d{0,15})$/.exec(value) ?? [];
  return handle && number ? { signer: handle, number } : { signer: value, number: null };
}
/** GitHub's number for a handle a setting names: the one said on Vercel, in either setting, else the one kept, else null. */
const numberOf = (env: Env, handle: string): string | null => {
  const kept = ownerKept(env);
  const said = kept?.number && kept.signer.toLowerCase() === handle.toLowerCase() ? kept.number : null;
  return said ?? adminsOf(env).get(handle.toLowerCase()) ?? keptNumber(env, handle);
};
/**
 * Whether this person is who a setting means by a GitHub handle: the handle, and GitHub's number for it. Never the handle alone: GitHub
 * lets someone else take one that was given up. And never the number on their own row, which is always right for them: numberOf's alone.
 * The orchestrator's order of Dec 20.
 */
const isWho = (env: Env, { login, githubId }: Row, handle: string): boolean =>
  typeof login === "string" && login.toLowerCase() === handle.toLowerCase() && githubId != null && numberOf(env, handle) === String(githubId);

/** The owner it names, as a signer: with no number, which is not part of how anyone is written. */
export const ownerAccount = (env: Env): string | null => ownerKept(env)?.signer ?? null;

/**
 * What to set on Vercel, for someone with a handle that a setting names, where neither the setting nor Lines knows the number: no one is
 * let in by it. Only the one who runs this Lines can set it, so the words may go to whoever holds the handle. Null where a number is
 * known: then one who has the handle and not the number is someone new, and is told nothing more.
 */
export function numberToSet(env: Env, { login, githubId }: Row): { setting: "LINES_OWNER_ACCOUNT" | "LINES_ADMINS"; entry: string } | null {
  if (!isAccount(login, githubId) || numberOf(env, login)) return null;
  const entry = `${login}:${String(githubId)}`;
  const kept = ownerKept(env);
  if (kept && kept.signer.toLowerCase() === login.toLowerCase()) return { setting: "LINES_OWNER_ACCOUNT", entry };
  return adminsOf(env).get(login.toLowerCase()) === null ? { setting: "LINES_ADMINS", entry } : null;
}

/** LINES_ADMINS names them: by their GitHub login and its number, or by an address they proved, the one they came by or one of a way they added. */
function isAdmin(env: Env, person: Row & { readonly ways?: Person["ways"] }): boolean {
  const { login } = person;
  if (typeof login === "string" && login) {
    if (adminsOf(env).has(login.toLowerCase()) && isWho(env, person, login)) return true;
  }
  const named = adminEmailsOf(env);
  return [provedEmail(person), ...(person.ways ?? []).map((w) => w.address?.toLowerCase() ?? null)].some((email) => email !== null && named.has(email));
}

/** A Lines account's id, as Better Auth makes it. */
const LINES_ID = /^[A-Za-z0-9]{1,64}$/;
/**
 * How a person is written wherever Lines keeps who did something: their GitHub login, or, with no GitHub, their Lines account,
 * in the engine's form for C7, Dec 16: "lines:" + the account id + one space + the display name. The name is cleaned exactly as
 * packages/shapes' linesSigner cleans it, held the same by sign-in-ways.test.ts: control characters become spaces, runs of
 * spaces fold, it is cut to 80 characters, and a name with an "@" in it is not written at all. The one writer: everything calls it.
 */
export function signerOf(person: Row): string | null {
  const { login, githubId, id, name } = person;
  // One who came by GitHub is their login, as before. One who came another way stays their Lines account after they link
  // GitHub, so a link never changes how what they did is kept.
  if (cameByGitHub(person)) return login as string;
  if (typeof id !== "string" || !LINES_ID.test(id)) return null;
  // A person with no name, or whose name may be an address, is "Lines account": nothing of an address goes in git.
  const label = plainName(name) || NO_NAME;
  return `lines:${id} ${label}`;
}

/** One cookie of ours, as the browser sent it, whichever way its name is written. */
export const kept = (headers: { get(name: string): string | null } | null | undefined, name: string): string | null =>
  new RegExp(`(?:^|;\\s*)(?:__Secure-)?${name.replace(".", "\\.")}=([^;]*)`).exec(headers?.get("cookie") ?? "")?.[1] ?? null;
/** And one to set. No seconds takes it away. */
export const keeps = (name: string, value: string, seconds: number, address: string): string => {
  const secure = address.startsWith("https:");
  return `${secure ? "__Secure-" : ""}${name}=${value}; Max-Age=${seconds}; Path=/; HttpOnly${secure ? "; Secure" : ""}; SameSite=Lax`;
};

/** This Lines' own address, as a browser names it: kept in agent-access.ts, so the sign-in server for agents reads the very same. */
export { addressOf };

/**
 * Vercel's Skew Protection lets a browser ask for an old deployment at this Lines' own address, with the admins that one was
 * made with, so someone taken off the list could ask for the day they were on it. With it on, no one signs in.
 */
const skewed = (env: Env): boolean => env["VERCEL_SKEW_PROTECTION_ENABLED"] === "1";

/** The address in an ID token that Better Auth has checked, where Google says it proved it. */
function provedIn(token: unknown): string | null {
  try {
    const said = JSON.parse(Buffer.from(String(token).split(".")[1] ?? "", "base64url").toString("utf8")) as Row;
    return provedEmail({ email: said["email"], emailVerified: said["email_verified"] === true });
  } catch {
    return null;
  }
}

/** What the email way is handed, as Better Auth's emailOTP plugin takes it, by the names 1.7.30 gives them (plugins/email-otp/types). */
export type CodeOptions = {
  sendVerificationOTP(data: { email: string; otp: string; type: string }): Promise<void>;
  otpLength: number;
  expiresIn: number;
  allowedAttempts: number;
  storeOTP: "hashed";
  rateLimit: { window: number; max: number };
};
/**
 * What the channel that makes Better Auth hands sign-in, beside the settings. Each part is optional, so the channel and this file
 * each change alone. With no emailOTP, the email way is off. With no waitUntil, an email is sent before the answer.
 */
export type SignInKit<P = never> = {
  /** Better Auth's own, from "better-auth/plugins". P is what it makes, so the options type-check where betterAuth takes them. */
  readonly emailOTP?: (options: CodeOptions) => P;
  /** Vercel's own, from "@vercel/functions": it lets an email finish after the answer has gone. */
  readonly waitUntil?: (promise: Promise<unknown>) => void;
  /** The sign-in server for agents' own plugins, G2 redone: agent-sign-in.ts. Without them, no agent signs in. */
  readonly agents?: AgentKit<P>;
  /** Better Auth's own, from "@better-auth/api-key": a key for each application, Phase J. Without it, no key is made and none gets in. */
  readonly apiKey?: (options: never) => P;
};

/** A code: 6 digits, for 5 minutes, and 3 wrong tries. Nate's order of Dec 16, C3. */
const CODE = { digits: 6, seconds: 5 * 60, tries: 3 } as const;
/** At most 3 codes in 10 minutes, for one address and for one network. C3. */
const CODES = { most: 3, seconds: MINUTES_10 } as const;

/** The email that carries a code. Only the code, the app's name, and what to do if they did not ask: no link, ever. C3. */
export const codeEmail = (code: string) => ({
  subject: "Your Lines code",
  text: `Your Lines code is ${code}.\n\nIf you did not ask for it, you can leave this email be.\n`,
});

/**
 * And the one that carries a code for an address someone adds to their account. A stranger may type any address, so it says who asked and
 * what typing it does, and no one is talked into reading it out.
 */
export const addedCodeEmail = (code: string) => ({
  subject: "Your Lines code",
  text: `Your Lines code is ${code}.\n\nSomeone who is signed in to Lines asked to add this address to their account. If that was you, type the code on the page where you asked for it, and this address opens your Lines account.\n\nIf it was not you, you need do nothing. Give the code to no one.\n`,
});

/** Sends one email with Resend, by its own API: POST https://api.resend.com/emails, with RESEND_API_KEY, the one variable its integration sets. */
export async function sendByResend(env: Env, to: string, email: { subject: string; text: string }): Promise<void> {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env["RESEND_API_KEY"] ?? ""}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env["LINES_EMAIL_FROM"], to: [to], ...email }),
  });
  // Nothing of it reaches the person: the answer has gone, and says the same whatever happens here.
  if (!r.ok) throw new Error(`Resend answered ${r.status}`);
}

/** The email code plugin's routes Lines never uses: a code signs a person in, and does nothing else. */
const CODE_ROUTES_OFF = ["/email-otp/check-verification-otp", "/email-otp/verify-email", "/forget-password/email-otp", "/email-otp/request-password-reset", "/email-otp/reset-password", "/email-otp/request-email-change", "/email-otp/change-email"];

/** Which ways in are on, by the settings alone: each is on only when all it needs is there. */
export function waysOf<P>(env: Env, kit: SignInKit<P> = {}): { github: boolean; google: boolean; email: boolean } {
  return {
    github: Boolean(env["LINES_GITHUB_CLIENT_ID"] && env["LINES_GITHUB_CLIENT_SECRET"]),
    google: Boolean(env["LINES_GOOGLE_CLIENT_ID"] && env["LINES_GOOGLE_CLIENT_SECRET"]),
    email: Boolean(kit.emailOTP && env["RESEND_API_KEY"] && env["LINES_EMAIL_FROM"]),
  };
}

/**
 * Better Auth's own options, for betterAuth(), or null when any setting it needs is missing, or no way in is on: then no one signs
 * in. `database` is a pg Pool, or anything Better Auth takes for one.
 */
export function signInOptions<D, P = never>(env: Env, database: D, kit: SignInKit<P> = {}) {
  const address = addressOf(env);
  const secret = env["BETTER_AUTH_SECRET"];
  const ways = waysOf(env, kit);
  if (skewed(env)) return null;
  // A short secret could be guessed from one cookie, so anything under 32 characters is no secret.
  if (!address || !secret || secret.length < 32 || !(ways.github || ways.google || ways.email)) return null;
  const db = database as unknown as PeoplePool;
  // A code for an added address is asked for under the address its account is kept by, which reaches no one. It goes to the added one.
  const sends = async (email: string, code: string) => {
    const to = NOREPLY.test(email) ? await addedTo(db, email) : email;
    if (to) await sendByResend(env, to, codeEmail(code));
  };
  /** The links by Google under way, so the address Google proved is kept for a way that was added, and for no other. */
  const adding = new WeakSet<object>();
  const hashed = { hash: async (identifier: string) => createHmac("sha256", secret).update(`lines verification:${identifier}`).digest("base64url") };
  return {
    appName: "Lines",
    baseURL: address,
    basePath: BETTER_AUTH,
    secret,
    // What goes wrong at a question of the library's is noted, since it does not always say: server/heard.ts.
    database: notedPool(database),
    // The login, and the address, are how an admin is known, so there is no way for one to change their own. Nor is there any
    // use here for the email code plugin's other routes: a code signs a person in, and does nothing else.
    // And the jwt plugin's own /token: an agent's token comes from the sign-in flow alone, G2 redone.
    disabledPaths: ["/update-user", ...CODE_ROUTES_OFF, ...(kit.agents ? ["/token"] : []), ...(kit.apiKey ? KEY_ROUTES_OFF : [])],
    trustedOrigins: [address],
    plugins: [
      ...(ways.email && kit.emailOTP ? [kit.emailOTP({ sendVerificationOTP: ({ email, otp }) => sends(email, otp), otpLength: CODE.digits, expiresIn: CODE.seconds, allowedAttempts: CODE.tries, storeOTP: "hashed", rateLimit: { window: CODES.seconds, max: CODES.most } })] : []),
      // The sign-in server for agents, G2 redone, where its plugins are handed in.
      ...agentPlugins(env, kit.agents, () => database as unknown as PeoplePool),
      ...keyPlugins(kit.apiKey),
    ] as P[],
    socialProviders: {
      ...(ways.google ? { google: {
        clientId: env["LINES_GOOGLE_CLIENT_ID"] ?? "",
        clientSecret: env["LINES_GOOGLE_CLIENT_SECRET"] ?? "",
        // Their name, and the address Google proved. Not their picture: Lines shows none.
        mapProfileToUser: (profile: { name?: string | null }) => ({ name: (profile.name || "").slice(0, 80), image: undefined }),
      } } : {}),
      ...(ways.github ? { github: {
        clientId: env["LINES_GITHUB_CLIENT_ID"] ?? "",
        clientSecret: env["LINES_GITHUB_CLIENT_SECRET"] ?? "",
        refreshAccessToken: (refreshToken: string) => renewed(env, refreshToken),
        // A login given up or changed is read afresh each time.
        overrideUserInfoOnSignIn: true,
        // Better Auth wants an email address of everyone, and Lines has no use for one. So it is given GitHub's own address for
        // that account's number, which reaches no one, and no person's real one is kept.
        // Nor their picture's address: Lines shows no one's picture, so it keeps none, as for Google.
        mapProfileToUser: (profile: { login: string; id: number | string; name?: string | null }) => ({ name: (profile.name || profile.login || "").slice(0, 80), login: profile.login, githubId: String(profile.id), email: `${profile.id}@users.noreply.github.com`, image: undefined }),
      } } : {}),
    },
    user: {
      modelName: "lines_user",
      // A person may have GitHub, or not. 1.7.30's email code sign-in passes a request's other fields to a new person's row
      // (plugins/email-otp/routes.mjs, parseUserInput), and an admin is known by the first two. input: false would keep them out,
      // but in 1.7.30 it keeps out what GitHub says too, so no one would have a login. So enterCode sends Better Auth only the
      // address, the code, and a name, and validateUserInfo refuses a new person by a code who has either. Planning's call c.
      additionalFields: { login: { type: "string" as const, required: false }, githubId: { type: "string" as const, required: false }, role: { type: "string" as const, required: false, input: false } },
      // Better Auth asks this before it keeps a row of anyone, new or known, with what the way in says of them now. What it
      // refuses is not kept, and gets no session. A new one is kept only when it is an admin's, or they pressed Create an account.
      async validateUserInfo({ user, source }: { user?: Record<string, unknown> | undefined; source: { method?: string | undefined; action?: string | undefined; oauth?: { providerId?: string | undefined; profile?: Record<string, unknown> | undefined } | undefined } }, ctx?: { headers?: Headers | undefined; request?: Request | undefined } | null) {
        const creating = source.action === "create-user" && kept(ctx?.headers, CREATING) === "1";
        const may = source.action === "sign-in" || creating;
        const profile = source.oauth?.profile ?? {};
        if (source.method === "oauth" && source.oauth?.providerId === "github") {
          const { login, id } = profile;
          // A link, by a signed-in person's own press: any whole GitHub account that is no one else's here.
          if (source.action === "link-account") return isAccount(login, id) ? undefined : { error: NO_ACCOUNT, errorDescription: "" };
          // One named with no number that Lines knows is kept too, and waits: the page tells them what to set.
          if (isAdmin(env, { login, githubId: id }) || numberToSet(env, { login, githubId: id })) return undefined;
          if (isAccount(login, id) && may) return undefined;
          return { error: NO_ACCOUNT, errorDescription: isHandle(login) ? login : "" };
        }
        if (source.method === "oauth" && source.oauth?.providerId === "google") {
          // Google says whether it checked the address. One it did not is no one here.
          const proved = { email: profile["email"], emailVerified: profile["email_verified"] === true };
          // A link, by a signed-in person's own press: any Google account that is no one else's here, with an address it checked.
          if (source.action === "link-account") {
            if (!proved.emailVerified) return { error: NOT_PROVED, errorDescription: "" };
            if (ctx?.request) adding.add(ctx.request);
            return undefined;
          }
          // An address that was added to an account opens that one, by a code. A second account is never made beside it.
          if (source.action === "create-user" && proved.emailVerified && (await keptBy(db, String(proved.email).toLowerCase()))) return { error: NOT_LINKED, errorDescription: "" };
          if (proved.emailVerified && (isAdmin(env, proved) || may)) return undefined;
          return { error: NO_ACCOUNT, errorDescription: "" };
        }
        // A code by email: only a new person comes here, and the code they gave proved the address.
        if (source.method === "email-otp") {
          if (user?.["login"] != null || user?.["githubId"] != null) return { error: NO_ACCOUNT, errorDescription: "" };
          if (isAdmin(env, { email: user?.["email"], emailVerified: true }) || creating) return undefined;
          return { error: NO_ACCOUNT, errorDescription: "" };
        }
        return { error: NO_ACCOUNT, errorDescription: "" };
      },
    },
    // A way that was added never changes who the person is. GitHub says its login, its number, its name and its made-up address
    // at a link, and again at every sign-in by it (overrideUserInfoOnSignIn, oauth2/link-account.mjs). Only one who came by GitHub
    // takes all of it. For anyone else the login and the number are kept, and their own name, address and whether it is proved stay:
    // signerOf and roleOf read them. Until Dec 19 a sign-in wrote over all four. Nate's order of Dec 19, Phase K.
    databaseHooks: {
      // Google's ID token holds a person's name, address, Google number, and picture, and Lines needs it only while they sign in.
      // 1.7.30 keeps it as Google sent it, unsealed (oauth2/link-account.mjs), so it is never kept: every account row is written
      // with none. 1.7.30 lays what a hook gives over the row it writes (db/with-hooks.mjs).
      account: {
        // For a Google that is being added, the address it proved is read from that token first and kept, by the orchestrator's call of
        // Dec 19: the page says which Google it is, and the settings may name it.
        create: { before: async (row: Record<string, unknown>, ctx?: unknown) => {
          const request = (ctx as { request?: object } | null | undefined)?.request;
          const address = row["providerId"] === "google" && request && adding.has(request) ? provedIn(row["idToken"]) : null;
          return { data: { ...row, idToken: null, ...(address ? { address } : {}) } };
        } },
        update: { before: async (row: Record<string, unknown>) => ("idToken" in row ? { data: { ...row, idToken: null } } : undefined) },
      },
      user: {
        update: {
          before: async (data: Record<string, unknown>, ctx?: unknown) => {
            // Google says no number here, and Better Auth writes what it says of a person only at a link: so its name is not taken either.
            if (!("githubId" in data)) return "name" in data ? { data: { ...data, name: undefined, image: undefined } } : undefined;
            if (await githubMade(ctx, data["githubId"])) return undefined;
            // 1.7.30 lays what this gives over the update, so a field is left as it was by giving it as undefined.
            return { data: { ...data, name: undefined, image: undefined, email: undefined, emailVerified: undefined } };
          },
        },
      },
    },
    session: { modelName: "lines_session", expiresIn: HOURS_12, disableSessionRefresh: true },
    account: {
      modelName: "lines_account",
      // The address Google proved, for a Google that was added. No request sets it.
      additionalFields: { address: { type: "string" as const, required: false, input: false } },
      // The GitHub tokens are kept sealed with the secret, so the database alone gives none away.
      encryptOAuthTokens: true,
      // One GitHub account is one person: nothing in common ever makes two of them one. Linking by a matching address stays off, C5: a way in
      // whose address is already an account's is refused (disableImplicitLinking, oauth2/link-account.mjs). A signed-in person may add GitHub or
      // Google by their own press, and take it off: ways.ts. Their addresses need not match. A GitHub that is added writes its login and number on
      // their row, and nothing else: the hook above.
      accountLinking: { enabled: true, disableImplicitLinking: true, allowDifferentEmails: true, updateUserInfoOnLink: true, allowUnlinkingAll: true },
    },
    verification: {
      modelName: "lines_verification",
      // A waiting code's row is named "sign-in-otp-<address>" (plugins/email-otp/utils.mjs), kept plain unless told. So it is kept
      // as a keyed hash: no address is kept while a code waits, nor after. Keyed with the secret, as the code count is, since an
      // unkeyed hash of an address can be matched against a list of addresses. 1.7.30's own option, verification.storeIdentifier,
      // for that prefix, and for the one an added address waits under, alone: the other rows, a sign-in's state among them, are as they were.
      storeIdentifier: { default: "plain" as const, overrides: { "sign-in-otp-": hashed, "change-email-otp-": hashed } },
    },
    // Ten tries a minute from one place, counted in the database, so every copy of the server counts the same. A code is asked
    // for at most 3 times in 10 minutes from one network, by the plugin's own rule (CODES above), and checked at most 10 times a
    // minute: each code has its own 3 wrong tries. The 3 for one address are counted by codeCounted, beside these.
    rateLimit: { enabled: true, storage: "database" as const, modelName: "lines_rate_limit", window: 60, max: 60, customRules: { "/sign-in/social": { window: 60, max: 10 }, "/callback/*": { window: 60, max: 10 }, "/sign-in/email-otp": { window: 60, max: 10 } } },
    onAPIError: { errorURL: address + ROUTES.refused },
    // 1.7.30 looks at every table it knows before its first answer, and where one is missing it refuses everyone, by every way in, and
    // keeps that answer until the server is started again (core's db/schema-check.mjs). So one new table that is not there yet, the
    // keys' own in Phase J, would shut a whole Lines. With this off, only what needs that table fails, and works once it is there. That
    // tables.sql makes each table as the plugins want it is held by the tests here. Found by the runs lane on the built app, Dec 19.
    advanced: { database: { validateSchema: false }, cookiePrefix: "lines", useSecureCookies: address.startsWith("https:"), ipAddress: { ipAddressHeaders: IP_FROM },
      // An email is sent after the answer, never awaited in it, as 1.7.30 advises (plugins/email-otp/types: "use waitUntil").
      ...(kit.waitUntil ? { backgroundTasks: { handler: kit.waitUntil } } : {}),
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
  /** Its own store, for a person's ways in. */
  readonly $context?: Promise<{ internalAdapter?: { findAccounts?(userId: string): Promise<Row[]> } }> | undefined;
  /** What it was made with: here, only which plugins are on. */
  options?: { plugins?: readonly { id?: string }[] | undefined } | undefined;
  api: {
    getSession(a: { headers: Headers }): Promise<{ session: { id: string }; user: Record<string, unknown> } | null>;
    listUserAccounts(a: { headers: Headers }): Promise<{ id: string; providerId: string }[]>;
    getAccessToken(a: { headers: Headers; body: { accountId: string } }): Promise<{ accessToken?: string | undefined }>;
  };
};
/** `auth` gives Better Auth, or null when signInOptions was. It may throw, as when there is no database. */
export type Outside = {
  readonly env: Env;
  auth(): Auth | null;
  /** The one owner: a GitHub login, or a Lines account in the engine's form. config/owner.json's, unless it is given. */
  readonly owner?: string | null;
  /** The owner's Lines account, when they have one, in the engine's form, C7: config/owner.json's "lines", unless it is given. */
  readonly ownerLines?: string | null;
  /** The database, where there is one, for the codes counted for each address. With none, the email way asks for no code. */
  readonly pool?: (() => CodePool) | undefined;
  /** Lines' own GitHub App's token for the rules repo, for one with no GitHub, C6: server/app-token.ts. Never a person's. */
  readonly appToken?: (() => Promise<string | null>) | undefined;
};
export type CodePool = { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
/** Better Auth, when it can be had. With no database there is no sign-in, and the rest of Lines goes on. */
export function authOf({ auth }: Outside): Auth | null {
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
export const atHome = (request: Request, address: string): boolean => (request.headers.get("host") ?? new URL(request.url).host).toLowerCase() === new URL(address).host;

/** What a person may do here. The owner: everything. An admin also races. A member reads, chats, and drafts. One who waits: nothing. */
export type Role = "owner" | "admin" | "member";
export type Account = {
  /** How they are written wherever Lines keeps who did something: signerOf. Their GitHub login, or their Lines account. */
  readonly handle: string;
  /** GitHub's number for them, or, with no GitHub, their Lines account's id. */
  readonly id: string;
  /** Their name, to show. */
  readonly name: string;
  /** Their GitHub login, when they came by GitHub, or null. */
  readonly github: string | null;
  readonly role: Role | "waiting";
  /** Their handle is theirs by GitHub's number, or they are a Lines account, known by its id. Not proved: no yes is taken in that handle. */
  readonly proved: boolean;
};
export type Session = Account & { readonly role: Role };

/** config/owner.json's Lines account for the owner, C7's optional "lines" field, or null. */
const OWNER_LINES = ((config as { lines?: unknown }).lines as string | undefined) ?? null;
/** The id in a Lines account's written form, or null. */
const linesId = (signer: string | null | undefined): string | null => /^lines:([A-Za-z0-9]{1,64}) /.exec(signer ?? "")?.[1] ?? null;

/** Two written signers are one person: a Lines account by its id, whatever the names say, and a login by its letters, as one. */
export const sameSigner = (a: string | null | undefined, b: string | null | undefined): boolean => {
  if (!a || !b) return false;
  const [ia, ib] = [linesId(a), linesId(b)];
  return ia !== null || ib !== null ? ia === ib : a.toLowerCase() === b.toLowerCase();
};

/**
 * LINES_OWNER_ACCOUNT first: the owner the setup page kept, Phase D, who is the owner and needs no LINES_ADMINS. Then LINES_ADMINS, so what
 * let a person in before accounts lets them in now. Then the owner's yes, on their row.
 */
export function roleOf({ env, owner = ownerGitHub(), ownerLines = OWNER_LINES }: Outside, person: Person): Account["role"] {
  const { id, role } = person;
  const kept = ownerKept(env);
  if (kept && (linesId(kept.signer) !== null ? sameSigner(signerOf(person), kept.signer) : cameByGitHub(person) && isWho(env, person, kept.signer))) return "owner";
  if (isAdmin(env, person)) {
    // The owner is whoever matches either: their GitHub login and its number, or their Lines account's id. The engine's rule, C7.
    const byLogin = Boolean(owner && isWho(env, person, owner));
    const byAccount = linesId(ownerLines) !== null && linesId(ownerLines) === id;
    return byLogin || byAccount ? "owner" : "admin";
  }
  return role === "admin" || role === "member" ? role : "waiting";
}
/** Their own LINES_ADMINS says so, and not a row, so it is not for a press to change. */
export const isNamed = ({ env }: Outside, person: Person): boolean => isAdmin(env, person);

/** The way an account was made, and what it is known by there: it stays, whatever is added. */
export function cameBy(p: Person): { way: "github" | "google" | "email"; as: string | null } {
  if (cameByGitHub(p)) return { way: "github", as: String(p["login"]) };
  const google = p.ways.find((w) => w.way === "google");
  // A Google that was added keeps its address in its own row. One the person came by has none there: ways.ts.
  return { way: google && google.address === null ? "google" : "email", as: typeof p["email"] === "string" ? p["email"] : null };
}

type NoAnswer = typeof NO_ANSWER;
/** The person behind a request, as the one reader makes them, or null for no one, or NO_ANSWER where the database did not say, or not in time. */
const personHere = (request: Request, outside: Outside): Promise<Person | NoAnswer | null> => inItsTime(request, () => personAsked(request, outside));
async function personAsked(request: Request, outside: Outside): Promise<Person | NoAnswer | null> {
  if (settingsUnread()) return NO_ANSWER;
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (!auth || !address || !atHome(request, address)) return null;
  try {
    const got = await auth.api.getSession({ headers: request.headers });
    if (!got) return null;
    // Each way in comes from Better Auth's own store, since not every route that asks who is here is handed the database.
    return personFrom(got.user, (await (await auth.$context)?.internalAdapter?.findAccounts?.(String(got.user["id"]))) ?? []);
  } catch (e) {
    // A database that gives no answer has not said who this is. Anything else that goes wrong is no one signed in, so a person whose cookie
    // is damaged may sign in again.
    return gaveNoAnswer(e) ? NO_ANSWER : null;
  }
}
/** GitHub's number for one who came by GitHub, or, with no GitHub, their Lines account's id: what an account is told apart by. */
export const idOf = (person: Row): string => String(cameByGitHub(person) ? person["githubId"] : person["id"]);
/**
 * Whether a yes may be taken in this person's handle: packages/rules knows the owner by the words in config/owner.json, and no number is
 * there. So one who holds the owner's old handle, and was made an admin here, would give the owner's yeses. The engine found it, Dec 20.
 */
const isProved = (outside: Outside, person: Person, handle: string): boolean =>
  linesId(handle) !== null || roleOf(outside, person) === "owner" || isWho(outside.env, person, handle);
function accountOf(user: Person | null, outside: Outside): Account | null {
  const handle = user && signerOf(user);
  if (!user || !handle) return null;
  const { login, githubId, name } = user;
  const github = isAccount(login, githubId) ? login : null;
  return { handle, id: idOf(user), name: typeof name === "string" && name ? name : (github ?? "Lines account"), github, role: roleOf(outside, user), proved: isProved(outside, user, handle) };
}
/** Who is signed in, let in or still waiting, or null, or NO_ANSWER. Read each time, so a person taken off is out at once. */
export const account = async (request: Request, outside: Outside): Promise<Account | NoAnswer | null> => {
  const person = await personHere(request, outside);
  return person === NO_ANSWER ? NO_ANSWER : accountOf(person, outside);
};
/** Who is signed in and let in, or null, or NO_ANSWER. */
export async function session(request: Request, outside: Outside): Promise<Session | NoAnswer | null> {
  const a = await account(request, outside);
  if (a === NO_ANSWER) return NO_ANSWER;
  return a && a.role !== "waiting" ? { ...a, role: a.role } : null;
}

/**
 * A new token for the one whose 8 hours are up, from GitHub, or it throws. The library does this itself, but gives one error alike for a GitHub
 * that refused and one that was not reached, so Lines asks, and notes which it was. GitHub takes a refresh token once, and its pages name no
 * code for one that it refuses. So any error of its own is taken for that, but for the one that is about this Lines' keys and not the person.
 */
async function renewed(env: Env, refreshToken: string) {
  type Said = { access_token?: unknown; refresh_token?: string; token_type?: string; expires_in?: number; refresh_token_expires_in?: number; error?: unknown };
  const said = await noted("GitHub", async () => {
    const body = new URLSearchParams({ client_id: env["LINES_GITHUB_CLIENT_ID"] ?? "", client_secret: env["LINES_GITHUB_CLIENT_SECRET"] ?? "", grant_type: "refresh_token", refresh_token: refreshToken });
    const got = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { accept: "application/json" }, body, redirect: "error" });
    const b = (await got.json()) as Said | null;
    if (b && ((typeof b.access_token === "string" && b.access_token) || (typeof b.error === "string" && b.error !== "incorrect_client_credentials"))) return b;
    throw new Error("GitHub gave no token, and did not refuse one.");
  });
  if (typeof said.access_token !== "string" || !said.access_token) throw new Error("GitHub refused to renew a token.");
  const until = (seconds?: number) => (seconds ? new Date(Date.now() + seconds * 1000) : undefined);
  return { accessToken: said.access_token, refreshToken: said.refresh_token, tokenType: said.token_type, accessTokenExpiresAt: until(said.expires_in), refreshTokenExpiresAt: until(said.refresh_token_expires_in) };
}

/**
 * The signed-in person's own GitHub token, or null when Lines looked and it has ended. Only the server ever holds it. It throws where anything
 * else went wrong, marked by who was asked: that says nothing of the token, and no one is sent to sign in again for it.
 */
async function tokenOf(request: Request, auth: Auth): Promise<string | null> {
  const { headers } = request;
  const heard = hears();
  const look = async () => {
    // Better Auth asks GitHub for a new one when the old one's 8 hours are up. Two requests at once ask twice, and GitHub takes
    // only the first, so the second looks again for what the first was given. After a fault there is no second look. The library says no by
    // an error of one name, and anything else it throws is a fault of Lines' own, which says nothing of their sign-in.
    for (let tries = 0; tries < 2 && heard.was === null; tries++) {
      try {
        const account = (await auth.api.listUserAccounts({ headers })).find((a) => a.providerId === "github");
        const token = account ? (await auth.api.getAccessToken({ headers, body: { accountId: account.id } })).accessToken : null;
        if (token || !account) return token ?? null;
      } catch (e) {
        if (heard.was === null && (e as { name?: unknown } | null)?.name !== "APIError") throw e;
      }
    }
    return null;
  };
  const got = await inItsTime(request, () => hearing(heard, look), { most: PRESS_MS, least: TOKEN_LEAST_MS });
  if (got === NO_ANSWER) return asking(heard.of, () => Promise.reject<never>(late()));
  if (got === null && heard.was !== null) throw heard.was;
  return got;
}

/** A browser says when another site's page is asking. One that says nothing is not held to it: an old one, or no browser. */
export const fromAnother = (request: Request): boolean => ["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? "");

/** The request came from this Lines' own page, as the browser says. One that says nothing is refused: it is not a page's. */
export function fromHere(request: Request, env: Env): boolean {
  const address = addressOf(env);
  return address !== null && request.headers.get("origin") === address;
}

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
export const say = (status: number, body: unknown): Response => Response.json(body, { status, headers: NO_STORE });

const READS = ["GET", "HEAD"];
export type Admin = Session & {
  /**
   * With GitHub linked, their own GitHub token, or null when it has ended: then the route says to sign in again. With none, Lines'
   * own GitHub App's token for the rules repo, or null when the owner set "own tokens only" or kept no key. Never another person's. It throws
   * where the database gave no answer. One request asks once: whoever asks again in it is told the same, that it failed too.
   */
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
    if (s === NO_ANSWER) return say(503, { why: CODE_WORDS.noDatabase });
    if (!s || !auth) return say(401, { why: "Sign in first." });
    const { role } = s;
    if (role === "waiting") return say(403, { why: "Your account waits for the owner's yes." });
    if (!may.includes(role)) return say(403, { why });
    let asked: Promise<string | null> | undefined;
    const token = () => (asked ??= s.github ? tokenOf(request, auth) : (outside.appToken?.() ?? Promise.resolve(null)));
    const got = await route(request, { ...s, role, token });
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

export const escaped = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A plain page that runs nothing and loads nothing. `body` is HTML, so whoever hands it over escapes what is not Lines' own. */
export function plainPage(status: number, title: string, body: string): Response {
  const headers = new Headers({ ...NO_STORE, "content-type": "text/html; charset=utf-8", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${escaped(title)}</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:15vh auto;padding:0 1rem;color-scheme:light dark"><h1 style="font-size:1.25rem">${escaped(title)}</h1>${body}</body></html>`,
    { status, headers },
  );
}
/** The same, with these words, and the way back to Lines. */
export const page = (status: number, title: string, words: string): Response => plainPage(status, title, `<p>${escaped(words)}</p><p><a href="/">Back to Lines</a></p>`);
const go = (to: string): Response => new Response(null, { status: 302, headers: { ...NO_STORE, location: to } });

const NOT_SET_UP = "Sign-in is not set up for this Lines yet. Its owner sets it up from their own machine, with lines setup.";
const WAY_OFF = "That way of signing in is not on for this Lines. Go back, and use another.";
export const WAITS = "Your account waits for the owner's yes.";
/** A yes in a handle that is not known to be theirs: Account.proved. */
export const NOT_PROVED_YES = "Only this Lines' owner gives a yes, and this GitHub account is not known here as theirs. Nothing changed.";
/** A way that is another account's here: what is so, the way out, and that nothing changed. The owner is told that they can do it. */
export const TAKEN = {
  said: (what: string, byOwner: boolean) => `${what} ${byOwner ? "You" : "The owner"} can remove that account in Settings, People. Then add it here. Nothing changed.`,
  github: "That GitHub account is already another Lines account's here, so it was not added to yours.",
  google: "That Google account already has its own Lines account here.",
  email: "That address already has its own Lines account here.",
} as const;
const UNPROVED = "Google has not checked that account's email address, so it was not added. Nothing changed.";
// It may have been added, where the database went silent as it was, so this claims neither.
const NOT_ADDED = "That did not finish. Go back to Lines and look at your Ways in before you try again.";
const ALREADY = "That address already has a Lines account, made another way. Go back, and sign in with a code sent to it. Once in, you may add this way from your own page.";
const AGAIN = "That sign-in did not finish. Go back to Lines and sign in again.";
const TOO_MANY = "That is too many tries. Wait a minute, and sign in again.";
const SKEWED = "Sign-in is off while Vercel's Skew Protection is on for this project, since an old deployment could let back in someone taken off the list. Its owner turns that off in the project's settings, and deploys again.";
const notSetUp = (env: Env) => (skewed(env) ? page(404, "Sign-in is off", SKEWED) : page(404, "Not set up yet", NOT_SET_UP));
const again = () => page(502, "Sign in again", AGAIN);
/** For a sign-in address on a copy that has never read its settings: whether sign-in is set up here, and how, is not known. */
const notKnown = () => page(503, "No answer yet", CODE_WORDS.noDatabase);

/** A request to Better Auth, at its own address, with what the browser sent that it needs. */
export function toBetterAuth(request: Request, address: string, path: string, body?: unknown): Request {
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
export function withCookies(response: Response, from: Response): Response {
  for (const c of from.headers.getSetCookie()) response.headers.append("set-cookie", c);
  return response;
}

/** Where each way's sign-in page is: the browser is only ever sent there. */
const AUTHORIZE = { github: "https://github.com/login/oauth/authorize?", google: "https://accounts.google.com/o/oauth2/v2/auth?" } as const;

/** Which ways in are on here, now: by the settings, and for the email way, by whether Better Auth was made with its plugin. */
export function waysOn(outside: Outside): { github: boolean; google: boolean; email: boolean } {
  const auth = authOf(outside);
  const ways = waysOf(outside.env);
  const email = Boolean(outside.env["RESEND_API_KEY"] && outside.env["LINES_EMAIL_FROM"] && auth?.options?.plugins?.some((p) => p.id === "email-otp"));
  return auth ? { github: ways.github, google: ways.google, email } : { github: false, google: false, email: false };
}

/** Sends the browser to GitHub, or with ?with=google, to Google. */
export async function signIn(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (settingsUnread()) return notKnown();
  if (!auth || !address) return notSetUp(outside.env);
  const provider = new URL(request.url).searchParams.get("with") === "google" ? "google" : "github";
  if (!waysOn(outside)[provider]) return page(404, "Not on here", WAY_OFF);
  // Another site's page may link to it, and may not use up a person's tries with a picture that is not one.
  if (fromAnother(request) && request.headers.get("sec-fetch-dest") !== "document") return say(403, { why: "That did not come from this page." });
  // From any other address, like an old deployment's, to this one, which starts the sign-in over.
  if (!atHome(request, address)) return go(address + ROUTES.in);
  try {
    const then = new URL(request.url).searchParams.get("then") === "setup" ? SETUP_HOME : HOME;
    const got = await auth.handler(toBetterAuth(request, address, `${BETTER_AUTH}/sign-in/social`, { provider, callbackURL: then, errorCallbackURL: ROUTES.refused }));
    if (got.status === 429) return page(429, "Too many tries", TOO_MANY);
    const { url } = (await got.json()) as { url?: unknown };
    // Only ever to that way's own page.
    if (!got.ok || typeof url !== "string" || !url.startsWith(AUTHORIZE[provider])) return again();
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

/** Where GitHub, or Google, sends the browser back. */
export async function callback(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (settingsUnread()) return notKnown();
  if (!auth || !address) return notSetUp(outside.env);
  if (!atHome(request, address)) return go(address + ROUTES.in);
  const asked = new URL(request.url);
  const back = asked.pathname === ROUTES.backGoogle ? ROUTES.backGoogle : ROUTES.back;
  try {
    const got = await auth.handler(toBetterAuth(request, address, back + asked.search));
    if (got.status === 429) return page(429, "Too many tries", TOO_MANY);
    const to = new URL(got.headers.get("location") ?? "", address);
    // Home, or the page that says why not. Nothing in the request can send a browser anywhere else.
    if (got.status !== 302 || to.origin !== address) return withCookies(again(), got);
    const why = to.searchParams.get("error") ?? "";
    if (to.pathname !== HOME && to.pathname !== SETUP_HOME && why === NOT_LINKED) return withCookies(page(409, "Sign in another way", ALREADY), got);
    if (to.pathname !== HOME && to.pathname !== SETUP_HOME && why === "account_already_linked_to_different_user") {
      // One the database could not name is told as anyone but the owner is.
      const a = await account(request, outside);
      return withCookies(page(409, "Not added", TAKEN.said(TAKEN[back === ROUTES.backGoogle ? "google" : "github"], a !== NO_ANSWER && a?.role === "owner")), got);
    }
    if (to.pathname !== HOME && why === NOT_PROVED) return withCookies(page(409, "Not added", UNPROVED), got);
    // Any other end of an adding: they are signed in as they were, so they are sent to no sign-in.
    if (to.pathname === ROUTES.refused && to.searchParams.has("added")) return withCookies(page(409, "Not finished", NOT_ADDED), got);
    if (to.pathname !== HOME && to.pathname !== SETUP_HOME && why === NO_ACCOUNT) {
      const as = to.searchParams.get("error_description");
      const turned = go(TURNED_AWAY);
      if (isHandle(as)) turned.headers.append("set-cookie", keeps(CAME_AS, as, 120, address));
      return withCookies(turned, got);
    }
    // They took too long, or began in two windows. Nothing was let through, so it begins again by itself, once: GitHub, which
    // they have already said yes to, sends them straight back.
    if (to.pathname !== HOME && to.pathname !== SETUP_HOME && why === TOO_LONG && kept(request.headers, OVER) === null) {
      const over = go(back === ROUTES.backGoogle ? `${ROUTES.in}?with=google` : ROUTES.in);
      over.headers.append("set-cookie", keeps(OVER, "1", 60, address));
      return withCookies(over, got);
    }
    const added = to.searchParams.get("added");
    const done = go(to.pathname === HOME ? (added === "github" || added === "google" ? `${IN}&added=${added}` : IN) : to.pathname === SETUP_HOME ? SETUP_HOME : ROUTES.refused);
    if (kept(request.headers, CREATING) !== null) done.headers.append("set-cookie", keeps(CREATING, "", 0, address));
    return withCookies(done, got);
  } catch {
    // Nothing of what went wrong is said: it could hold the code or the token.
    return again();
  }
}

export const CODE_WORDS = {
  notAnAddress: "That is not an email address. Check it, and try again.",
  addressFull: "That address has had 3 codes in 10 minutes. Wait a while, and ask for one again.",
  networkFull: "This network has asked for 3 codes in 10 minutes. Wait a while, and ask for one again.",
  notSent: "No code could be asked for just now. Try again.",
  wrong: "That code is not right, or it has been used. Check it, or ask for a new one.",
  spent: "That code had 3 wrong tries, so it is used up. Ask for a new one.",
  expired: "That code is past its 5 minutes. Ask for a new one.",
  nameHasAt: NAME_HAS_AT,
  noAccount: "You have no account here yet. Go back, and press Create an account.",
  noDatabase: "This Lines could not reach its database. Try again in a moment.",
} as const;

/** One address, as a person typed it: trimmed, and big and small letters as one. Null when it is not one. */
export const addressGiven = (email: unknown): string | null => {
  const e = typeof email === "string" ? email.trim().toLowerCase() : "";
  return e.length <= 254 && EMAIL.test(e) && !NOREPLY.test(e) ? e : null;
};
/** A press's body, or null. */
const bodyGiven = async (request: Request): Promise<Record<string, unknown> | null> => {
  try {
    const b: unknown = await request.json();
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/**
 * Counts one code asked for this address, in the database, beside Better Auth's own counts: at most 3 in 10 minutes, C3. True
 * when this one may go. Each is a numbered place, 1 to 3, so two asks at the same moment cannot both take the third. The address
 * is never kept: only a keyed hash of it, with the secret, which no one can turn back into it.
 */
export async function codeCounted(pool: () => CodePool, secret: string, email: string, { what = "lines code", most = CODES.most }: { what?: string; most?: number } = {}): Promise<boolean> {
  const key = createHmac("sha256", secret).update(`${what}:${email}`).digest("hex");
  const query = async (sql: string, values: unknown[] = []) => (await pool().query(sql, values)).rows;
  await query(`delete from "lines_codes" where "at" < now() - make_interval(secs => $1)`, [CODES.seconds]);
  for (let tries = 0; tries < 3; tries++) {
    const took = await query(`insert into "lines_codes" ("key", "n") select $1, s from generate_series(1, $2::int) s where not exists (select 1 from "lines_codes" where "key" = $1 and "n" = s) order by s limit 1 on conflict do nothing returning "n"`, [key, most]);
    if (took.length) return true;
    const [held] = await query(`select count(*)::int as "n" from "lines_codes" where "key" = $1`, [key]);
    if (Number(held?.["n"] ?? 0) >= most) return false;
  }
  return false;
}

/**
 * Sends a code to the address given, from this Lines' own page. An address with an account and one with none get the same answer,
 * so no one can learn who has one here (C4). With { create: true }, it is Create an account, as ?create is for GitHub.
 */
export async function sendCode(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (fromAnother(request) || !fromHere(request, outside.env)) return say(403, { why: "That did not come from this page." });
  if (settingsUnread()) return say(503, { why: CODE_WORDS.noDatabase });
  if (!auth || !address || !atHome(request, address)) return say(404, { why: NOT_SET_UP });
  if (!waysOn(outside).email) return say(404, { why: WAY_OFF });
  const b = await bodyGiven(request);
  const email = addressGiven(b?.["email"]);
  if (!email) return say(400, { why: CODE_WORDS.notAnAddress });
  if (!outside.pool) return say(503, { why: CODE_WORDS.noDatabase });
  try {
    if (!(await codeCounted(outside.pool, outside.env["BETTER_AUTH_SECRET"] ?? "", email))) return say(429, { why: CODE_WORDS.addressFull });
    const asked = toBetterAuth(request, address, `${BETTER_AUTH}/email-otp/send-verification-otp`, { email: (await keptBy(outside.pool(), email)) ?? email, type: "sign-in" });
    const got = await answered(() => auth.handler(asked));
    if (got.status === 429) return say(429, { why: CODE_WORDS.networkFull });
    if (!got.ok) return say(502, { why: CODE_WORDS.notSent });
    const sent = withCookies(say(200, { sent: true }), got);
    sent.headers.append("set-cookie", b?.["create"] === true ? keeps(CREATING, "1", MINUTES_10, address) : keeps(CREATING, "", 0, address));
    return sent;
  } catch {
    return say(503, { why: CODE_WORDS.noDatabase });
  }
}

/** Signs in with a code sent to an address. With a name, for Create an account, that is the name they go by. */
export async function enterCode(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (fromAnother(request) || !fromHere(request, outside.env)) return say(403, { why: "That did not come from this page." });
  if (settingsUnread()) return say(503, { why: CODE_WORDS.noDatabase });
  if (!auth || !address || !atHome(request, address)) return say(404, { why: NOT_SET_UP });
  if (!waysOn(outside).email) return say(404, { why: WAY_OFF });
  const b = await bodyGiven(request);
  const email = addressGiven(b?.["email"]);
  const code = typeof b?.["code"] === "string" ? b["code"].trim() : "";
  if (!email) return say(400, { why: CODE_WORDS.notAnAddress });
  if (!new RegExp(`^\\d{${CODE.digits}}$`).test(code)) return say(400, { why: CODE_WORDS.wrong });
  // eslint-disable-next-line no-control-regex
  const name = typeof b?.["name"] === "string" ? b["name"].replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim().slice(0, 80) : "";
  // Before the code is used, so it works once the name is mended.
  if (hasAt(name)) return say(400, { why: CODE_WORDS.nameHasAt });
  try {
    const got = await auth.handler(toBetterAuth(request, address, `${BETTER_AUTH}/sign-in/email-otp`, { email: (outside.pool && (await keptBy(outside.pool(), email))) || email, otp: code, ...(name ? { name } : {}) }));
    if (got.status === 429) return say(429, { why: TOO_MANY });
    if (got.ok) {
      const done = withCookies(say(200, { in: true, to: IN }), got);
      if (kept(request.headers, CREATING) !== null) done.headers.append("set-cookie", keeps(CREATING, "", 0, address));
      return done;
    }
    const { code: why } = ((await got.json().catch(() => ({}))) ?? {}) as { code?: unknown };
    if (why === NO_ACCOUNT) return say(403, { why: CODE_WORDS.noAccount, noAccount: true });
    if (why === "TOO_MANY_ATTEMPTS") return say(400, { why: CODE_WORDS.spent, spent: true });
    if (why === "OTP_EXPIRED") return say(400, { why: CODE_WORDS.expired, spent: true });
    if (why === "INVALID_OTP") return say(400, { why: CODE_WORDS.wrong });
    return say(502, { why: AGAIN });
  } catch {
    return say(502, { why: AGAIN });
  }
}

/** The page for a sign-in that did not finish. */
export const refused = (): Response => page(400, "Sign in again", AGAIN);

/**
 * Signs out this browser, and ends its session in the database. Only from this page, so no other site can sign a person out. Its
 * questions go one after another, and a person waits no longer for them than for any press: what is said then is so whether or not they are done.
 */
export async function signOut(request: Request, outside: Outside): Promise<Response> {
  const address = addressOf(outside.env);
  const auth = authOf(outside);
  if (!address || !fromHere(request, outside.env)) return say(403, { why: "That did not come from this page." });
  // Nothing was asked to end the session, so this browser may still be signed in once the database is back.
  if (settingsUnread()) return say(503, { why: "You may still be signed in. Try again." });
  if (!auth) return new Response(null, { status: 204, headers: NO_STORE });
  try {
    const heard = hears();
    const got = await inItsTime(request, () => hearing(heard, () => auth.handler(toBetterAuth(request, address, `${BETTER_AUTH}/sign-out`, {}))), { most: PRESS_MS, least: LEAST_MS });
    // The library says that it is done though the database never ended the session. Then the browser keeps it, so a second press ends it.
    if (got === NO_ANSWER || silentIn(heard)) return say(503, { why: "You may still be signed in. Try again." });
    if (!got.ok) return say(502, { why: "You may still be signed in. Try again." });
    return withCookies(new Response(null, { status: 204, headers: NO_STORE }), got);
  } catch {
    return say(502, { why: "You may still be signed in. Try again." });
  }
}

/** For the page: whether sign-in is set up, who is signed in, and what they may do. It says nothing of who could be. */
export async function who(request: Request, outside: Outside): Promise<Response> {
  const person = await personHere(request, outside);
  if (person === NO_ANSWER) return say(503, { why: CODE_WORDS.noDatabase });
  const a = accountOf(person, outside);
  const as = a ? null : kept(request.headers, CAME_AS);
  // Which commit is running, so an admin's page can tell when their own change is.
  const running = a && a.role !== "waiting" ? { running: outside.env["VERCEL_GIT_COMMIT_SHA"] ?? null } : {};
  const setUp = authOf(outside) !== null && addressOf(outside.env) !== null;
  return say(200, { setUp, ways: setUp ? waysOn(outside) : { github: false, google: false, email: false }, handle: a?.handle ?? null, ...(a && person ? { name: a.name, github: a.github, role: a.role, by: cameBy(person), ...(a.role === "waiting" && numberToSet(outside.env, person) ? { toSet: numberToSet(outside.env, person) } : {}) } : {}), ...(isHandle(as) ? { cameAs: as } : {}), ...running });
}
