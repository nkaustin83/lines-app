// The database goes silent at each question in turn, for everything that goes through the sign-in library: the real Better Auth, 1.7.30, with
// its plugins, over a real Postgres in memory. A stand-in that throws at a silence says nothing here, since the library hides some: it gives
// no session where it could not look for one. So a person was told that their sign-in had ended when it had not.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";

import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { emailOTP, jwt } from "better-auth/plugins";

import { agentAuthRoutes } from "./agent-sign-in.ts";
import { theirToken } from "./hosted.ts";
import { madeUpGitHub } from "./made-up-auth.mjs";
import { admin, callback, CODE_WORDS, type Env, enterCode, type Outside, ROUTES, sendCode, signIn, signOut, who } from "./sign-in.ts";
import { READ_AGAIN, stepOf, trouble } from "./trouble.ts";
import { WAYS, wayRoutes } from "./ways.ts";
import { type Browser, GITHUB, realLibrary } from "../test/real-library.ts";

const ADDRESS = "http://localhost:3000";
const ENV: Env = {
  ...GITHUB, BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: "ana:7,dana@example.com",
  LINES_GOOGLE_CLIENT_ID: "made.apps.googleusercontent.com", LINES_GOOGLE_CLIENT_SECRET: "made-up-google-secret", RESEND_API_KEY: "re_madeUp", LINES_EMAIL_FROM: "Lines <sign-in@lines.example>",
};
const AUTH = "/eve/v1/lines/auth";
const BACK = "http://localhost:53123/callback";
const RESOURCE = `${ADDRESS}/eve/v1/mcp`;
/** Any application's address gives its document, each with that address in it. */
const document = async (at: RequestInfo | URL) =>
  Response.json({ client_id: String(at instanceof Request ? at.url : at), client_name: "Made-up Agent", redirect_uris: [BACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }, { headers: { "cache-control": "max-age=3600" } });
/** One that is known here from before the first test. */
const KNOWN = "https://agent.example/client.json";

let lib: Awaited<ReturnType<typeof realLibrary>>;
let outside: Outside;
let mail: string[] = [];
const realFetch = globalThis.fetch;
before(async () => {
  lib = await realLibrary(ENV, { emailOTP, agents: { jwt, mcp, cimd, fetchClientMetadataResource: document } });
  outside = { env: ENV, auth: () => lib.auth, owner: "ana", pool: () => lib.pool as never };
  await clean();
  // The first request of a copy also makes the sign-in server's own rows. That is done before anything here is counted.
  await allowing(await signedIn(), asks().path);
});
after(async () => {
  globalThis.fetch = realFetch;
  await lib.end();
});
const clean = async () => {
  lib.silent();
  for (const t of ["lines_oauth_refresh_token", "lines_oauth_access_token", "lines_oauth_consent", "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_codes"]) await lib.db.query(`delete from "${t}"`);
  await lib.db.query(`delete from "lines_oauth_client" where "clientId" <> $1`, [KNOWN]);
  [mail, lib.s.gitHub] = [[], madeUpGitHub()];
  globalThis.fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init);
    if (request.url !== "https://api.resend.com/emails") return lib.s.gitHub.fetch(input, init);
    mail.push(((await request.json()) as { text: string }).text);
    return Response.json({ id: "made-up" });
  };
};
beforeEach(clean);

const agents = (method: string, end: string) => agentAuthRoutes(outside, () => lib.pool as never).find((r) => r.method === method && r.path.endsWith(end)) ?? assert.fail(end);
const signedIn = async () => {
  const b = lib.browser();
  await b.comes(outside);
  return b;
};
const ways = (b: Browser, body?: object) => (wayRoutes(() => lib.pool as never, outside).find((x) => x.method === (body ? "POST" : "GET")) ?? assert.fail()).handler(b.ask(WAYS, body));
const code = () => /\b(\d{6})\b/.exec(mail.at(-1) ?? "")?.[1] ?? assert.fail("no code was sent");
let applications = 0;
/** A new application's address, each time: one whose document is asked for twice in a moment is told to wait. */
const aNewOne = () => `https://agent-${++applications}.example/client.json`;
const asks = (client = KNOWN) => {
  const verifier = randomBytes(32).toString("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: BACK, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", scope: "lines.ask offline_access", state: "s1", resource: RESOURCE });
  return { verifier, path: `${AUTH}/oauth2/authorize?${q}` };
};
const authorize = (b: Browser, path: string) => agents("GET", "/oauth2/authorize").handler(b.ask(path));
/** The Allow page's own question, as it was sent there. */
const allowing = async (b: Browser, path: string) => new URL((await authorize(b, path)).headers.get("location") ?? "", ADDRESS).search.slice(1);
const allow = (b: Browser, oauth_query: string) => agents("POST", "/oauth2/consent").handler(b.ask(`${AUTH}/oauth2/consent`, { accept: true, oauth_query }));
const sends = (end: string, body: object) => agents("POST", end).handler(lib.browser().ask(`${AUTH}${end}`, body, true));
/** An application that was allowed, with the code it was given. */
const allowed = async () => {
  const [b, a] = [await signedIn(), asks()];
  const { url } = (await (await allow(b, await allowing(b, a.path))).json()) as { url: string };
  return { client_id: KNOWN, code_verifier: a.verifier, code: new URL(url).searchParams.get("code"), grant_type: "authorization_code", redirect_uri: BACK, resource: RESOURCE };
};
const connected = async () => {
  const got = await sends("/oauth2/token", await allowed());
  return ((await got.json()) as { refresh_token: string }).refresh_token;
};

/** A route that needs the person's own GitHub token, as each that asks GitHub for them does. */
const tokenBy = (outside: Outside) => (b: Browser) =>
  admin(async (r, a) => {
    const step = stepOf(r, READ_AGAIN);
    try {
      return Response.json((await theirToken(a, step)) ? {} : { why: "Your GitHub sign-in has ended." }, { status: 200 });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside)(b.ask("/x"));
const token = (b: Browser) => tokenBy(outside)(b);
const endsNow = () => lib.db.query(`update "lines_account" set "accessTokenExpiresAt" = now() - interval '1 minute'`);

const NO_DATABASE = "This Lines could not reach its database.";
const NOTHING_ALLOWED = `${NO_DATABASE.slice(0, -1)}, so nothing was allowed. Try again from your application.`;
const LOST = `${NO_DATABASE} Try again from your application.`;
const UNFINISHED = "That sign-in did not finish. Go back to Lines and sign in again.";
const STILL_IN = "You may still be signed in. Try again.";
const sessions = async (n: number) => (await lib.rows("lines_session")).length === n;
/** An application's next token, by what it was given with the last. */
const next = (refresh_token = "none") => sends("/oauth2/token", { grant_type: "refresh_token", refresh_token, client_id: KNOWN, resource: RESOURCE });
type Told = { to: string; b: Record<string, string> };
/**
 * Everything that goes through the library: what goes before, and the press itself, with the only things that may be said in a silence, each of
 * which is said at some question. And how it is known to be done. The library asks some questions over, and needs no answer to others, so a
 * press may be done though one was silent: then it is so, and never only said.
 */
const EACH: Record<string, { from: () => Promise<() => Promise<Response>>; says: [number, string][]; done: (told: Told) => boolean | Promise<boolean> }> = {
  "who is here": { from: async () => { const b = await signedIn(); return () => who(b.ask(ROUTES.who), outside); }, says: [[503, CODE_WORDS.noDatabase]], done: ({ b }) => b["handle"] === "ana" },
  "a token": { from: async () => { const b = await signedIn(); return () => token(b); }, says: [[503, CODE_WORDS.noDatabase], [503, `${NO_DATABASE} ${READ_AGAIN}`]], done: ({ b }) => b["why"] === undefined },
  "a token that has to be renewed": { from: async () => { const b = await signedIn(); await endsNow(); return () => token(b); }, says: [[503, CODE_WORDS.noDatabase], [503, `${NO_DATABASE} ${READ_AGAIN}`]], done: ({ b }) => b["why"] === undefined },
  "to GitHub": { from: async () => { const b = lib.browser(); return () => signIn(b.ask(ROUTES.in), outside); }, says: [[502, UNFINISHED]], done: ({ to }) => to.startsWith("https://github.com/login/oauth/authorize?") },
  "back from GitHub, a new person": { from: async () => { const b = lib.browser(); const at = await b.toGitHub(outside, `${ROUTES.in}?create`); return () => callback(b.ask(at), outside); }, says: [[502, UNFINISHED], [302, ROUTES.refused]], done: ({ to }) => to.startsWith("/admin.html") && sessions(1) },
  "back from GitHub, one with an account": { from: async () => { await signedIn(); const b = lib.browser(); const at = await b.toGitHub(outside); return () => callback(b.ask(at), outside); }, says: [[502, UNFINISHED], [302, ROUTES.refused]], done: ({ to }) => to.startsWith("/admin.html") && sessions(2) },
  // A code is sent only once it is kept.
  "a code": { from: async () => { const b = lib.browser(); return () => sendCode(b.ask(ROUTES.code, { email: "dana@example.com" }), outside); }, says: [[503, CODE_WORDS.noDatabase]], done: async () => (await enterCode(lib.browser().ask(ROUTES.enter, { email: "dana@example.com", code: code() }), outside)).status === 200 },
  "in by a code": {
    from: async () => { const b = lib.browser(); b.take(await sendCode(b.ask(ROUTES.code, { email: "dana@example.com" }), outside)); return () => enterCode(b.ask(ROUTES.enter, { email: "dana@example.com", code: code() }), outside); },
    says: [[502, UNFINISHED]],
    done: () => sessions(1),
  },
  "out": { from: async () => { const b = await signedIn(); return () => signOut(b.ask(ROUTES.out, {}), outside); }, says: [[502, STILL_IN], [503, STILL_IN]], done: () => sessions(0) },
  "the ways in": { from: async () => { const b = await signedIn(); return () => ways(b); }, says: [[503, CODE_WORDS.noDatabase]], done: ({ b }) => Array.isArray(b["ways"]) },
  "Google, to add": { from: async () => { const b = await signedIn(); return () => ways(b, { do: "add", way: "google" }); }, says: [[503, `${NO_DATABASE} Try again in a minute.`]], done: ({ b }) => b["to"]?.startsWith("https://accounts.google.com/") === true },
  "a code, to add an address": { from: async () => { const b = await signedIn(); return () => ways(b, { do: "code", email: "ana@example.com" }); }, says: [[503, `${NO_DATABASE} Try again in a minute.`], [503, `${NO_DATABASE} Ask for a code again in a minute.`]], done: () => mail.length === 1 },
  "an address, added by its code": {
    from: async () => { const b = await signedIn(); await ways(b, { do: "code", email: "ana@example.com" }); return () => ways(b, { do: "enter", email: "ana@example.com", code: code() }); },
    says: [[503, `${NO_DATABASE} Try again in a minute.`], [503, `${NO_DATABASE} Your address may be added. Look again. If it is not there, ask for a new code.`]],
    done: async () => (await lib.rows("lines_account")).length === 2,
  },
  "a new application asks": { from: async () => { const [b, a] = [await signedIn(), asks(aNewOne())]; return () => authorize(b, a.path); }, says: [[503, NOTHING_ALLOWED]], done: ({ to }) => new URL(to, ADDRESS).searchParams.has("sig") },
  "Allow": { from: async () => { const [b, a] = [await signedIn(), asks()]; const q = await allowing(b, a.path); return () => allow(b, q); }, says: [[503, NOTHING_ALLOWED], [503, LOST]], done: ({ b }) => new URL(b["url"] ?? ADDRESS).searchParams.has("code") },
  "an application's token": { from: async () => { const given = await allowed(); return () => sends("/oauth2/token", given); }, says: [[503, LOST]], done: async ({ b }) => (await next(b["refresh_token"])).status === 200 },
  "an application's next token": { from: async () => { const token = await connected(); return () => next(token); }, says: [[503, LOST]], done: async ({ b }) => (await next(b["refresh_token"])).status === 200 },
  "an application that ends its own": { from: async () => { const token = await connected(); return () => sends("/oauth2/revoke", { token, client_id: KNOWN, token_type_hint: "refresh_token" }); }, says: [[503, LOST]], done: async () => (await lib.rows("lines_oauth_refresh_token")).every((r) => r["revoked"]) },
};

for (const [what, { from, says, done }] of Object.entries(EACH)) {
  test(`${what}, with the database silent at each question in turn: what is said is so, and no one is told that their sign-in has ended`, async (t) => {
    t.mock.method(console, "error", () => {});
    const heard = new Set<string>();
    // From that question on no connection is had, or that one answer alone is lost.
    for (const how of [{ line: true }, { times: 1, done: true }]) {
      for (let at = 1; ; at++) {
        await clean();
        const press = await from();
        lib.silent({ from: at, ...how });
        const got = await press();
        const text = await got.text();
        const [to, lost] = [got.headers.get("location") ?? "", lib.s.lost];
        const said = says.find(([status, words]) => got.status === status && (text.includes(words) || to === words));
        if (said) heard.add(said.join(" "));
        else {
          lib.silent();
          const told = { to, b: text.startsWith("{") ? (JSON.parse(text) as Record<string, string>) : {} };
          assert.ok(got.status < 400 && (await done(told)), `${lost ? `silent at question ${at}${how.done ? ", which was done all the same" : ""}` : "all is well"}: ${got.status} ${to} ${text.replace(/<[^>]+>/g, " ")}`);
        }
        if (lost === 0) {
          assert.ok(at > 1 && !said, "with nothing silent it is done");
          break;
        }
      }
    }
    assert.deepEqual([...heard].sort(), says.map((s) => s.join(" ")).sort());
  });
}

/** What GitHub says when it is asked to renew a token, in place of its stand-in's own answer. */
const renews = (says: () => Response) => {
  const before = globalThis.fetch;
  let times = 0;
  globalThis.fetch = async (input, init) => {
    if (String(input instanceof Request ? input.url : input) !== "https://github.com/login/oauth/access_token") return before(input, init);
    times += 1;
    return says();
  };
  return () => times;
};
const cut = () => new TypeError("fetch failed", { cause: Object.assign(new Error("made up"), { code: "ECONNRESET" }) });

test("a token that has to be renewed: only a GitHub that refuses ends the sign-in, and one that was not reached, or said something else, is told as that", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const ENDED = "Your GitHub sign-in has ended.";
  const [SILENT, ODD] = [`GitHub did not answer. ${READ_AGAIN}`, `Lines asked GitHub, and could not use what came back. ${READ_AGAIN}`];
  const says: Record<string, [() => Response, number, string, number]> = {
    // Two requests at once ask twice, and it takes the first alone, so a refusal is looked at once more.
    "it refuses": [() => Response.json({ error: "bad_refresh_token" }), 200, ENDED, 2],
    "it refuses, by a code that Lines does not know": [() => Response.json({ error: "a_new_code" }, { status: 400 }), 200, ENDED, 2],
    "it is not reached": [() => { throw cut(); }, 502, SILENT, 1],
    "its answer is cut": [() => new Response(new ReadableStream({ pull: (c) => c.error(cut().cause) })), 502, SILENT, 1],
    "it is down": [() => new Response("<html>", { status: 502 }), 502, ODD, 1],
    "it is asked too often": [() => Response.json({ message: "made up" }, { status: 429 }), 502, ODD, 1],
    "it does not know this Lines' own keys": [() => Response.json({ error: "incorrect_client_credentials" }), 502, ODD, 1],
  };
  for (const [what, [answer, status, why, times]] of Object.entries(says)) {
    await clean();
    const b = await signedIn();
    await endsNow();
    const kept = await lib.rows("lines_account");
    const asked = renews(answer);
    const got = await token(b);
    assert.deepEqual([got.status, ((await got.json()) as { why?: string }).why, asked()], [status, why, times], what);
    assert.deepEqual(await lib.rows("lines_account"), kept, `${what}: what is kept stays`);
  }
  assert.equal(log.mock.calls.every((c) => /^GET \/x failed at token, asking GitHub: [A-Za-z]+( ECONNRESET)?$/.test(String(c.arguments[0]))), true);
});

test("a token that GitHub renews is kept with its new times, and so is what renews it next; two requests at once both have it", async () => {
  const b = await signedIn();
  await lib.db.query(`update "lines_account" set "refreshTokenExpiresAt" = now() + interval '1 day'`);
  const [first] = await lib.rows("lines_account");
  await endsNow();
  const at = Date.now();
  const both = await Promise.all([token(b), token(b)]);
  assert.deepEqual(await Promise.all(both.map(async (r) => [r.status, await r.json()])), [[200, {}], [200, {}]]);
  const [now] = await lib.rows("lines_account");
  const inHours = (v: unknown) => Math.round(((v as Date).getTime() - at) / 3_600_000);
  assert.deepEqual([inHours(now!["accessTokenExpiresAt"]), inHours(now!["refreshTokenExpiresAt"])], [8, 4416]);
  assert.ok(now!["accessToken"] !== first!["accessToken"] && now!["refreshToken"] !== first!["refreshToken"]);
  // The next one asks GitHub nothing.
  const asked = renews(() => assert.fail("it is not renewed again"));
  assert.deepEqual([(await token(b)).status, asked()], [200, 0]);
});

test("a database that answered with an error of its own, where the library hides that too, is not told as a sign-in that has ended", async (t) => {
  t.mock.method(console, "error", () => {});
  for (let at = 4; at <= 9; at++) {
    await clean();
    const b = await signedIn();
    lib.silent({ from: at, as: Object.assign(new Error("made up"), { code: "42703" }) });
    const got = await token(b);
    assert.deepEqual([got.status, await got.json()], [500, { why: `Lines could not do that. ${READ_AGAIN}` }], `question ${at}`);
  }
});

test("a fault inside the library, with nothing asked of anyone, is Lines' own, and no word on their sign-in", async (t) => {
  t.mock.method(console, "error", () => {});
  const b = await signedIn();
  const api = new Proxy(lib.auth.api, { get: (it, name) => (name === "getAccessToken" ? () => Promise.reject(new TypeError("made up")) : Reflect.get(it, name)) });
  const got = await tokenBy({ ...outside, auth: () => ({ ...lib.auth, api }) })(b);
  assert.deepEqual([got.status, await got.json()], [500, { why: `Lines could not do that. ${READ_AGAIN}` }]);
});

test("two people at the same moment: what goes silent for one is never told to the other", async (t) => {
  t.mock.method(console, "error", () => {});
  const [ana, other] = [await signedIn(), await signedIn()];
  const mine = decodeURIComponent([...ana.jar].find(([k]) => k.endsWith("session_token"))![1]).split(".")[0];
  // Silent for the one session alone, once it has been read a first time.
  lib.silent({ from: 2, of: mine! });
  const all = await Promise.all([token(ana), token(other), token(other), token(other)]);
  assert.deepEqual(all.map((r) => r.status), [503, 200, 200, 200]);
});
