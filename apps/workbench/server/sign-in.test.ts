// Sign in with GitHub, by Better Auth: who gets in, who does not, and everything a stranger might try. Better Auth is the real
// one, over a real Postgres in memory. GitHub is made up, and nothing here leaves this machine.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { inspect } from "node:util";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import config from "../../../config/owner.json" with { type: "json" };
import { CLIENT_SECRET, madeUpAuth, madeUpGitHub, TOKEN } from "./made-up-auth.mjs";
import { NO_ANSWER } from "./no-answer.ts";
import { account, type Admin, admin, addressOf, adminsOf, type Auth, callback, type Env, fromHere, member, type Outside, owner, refused, ROUTES, session, signIn, signInOptions, signOut, who } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const SECRET = "a made-up Secret 4 the tests, long enough";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: SECRET, LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "Ana:7, bo:8" };
const HOUR = 3600_000;
const CAME_AS = "__Secure-lines.came-as";
const TABLES = ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"];

type Made = Awaited<ReturnType<typeof madeUpAuth>>;
let made: Made;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of TABLES) await made.db.query(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
/** Better Auth under other settings, over the same database: another deployment of the same Lines. */
const under = (env: Env): Outside => {
  const options = signInOptions(env, made.pool);
  return { env, auth: () => (options ? (betterAuth({ ...options, logger: { disabled: true } } as never) as unknown as Auth) : null) };
};
const counts = async () => Object.fromEntries(await Promise.all(["lines_user", "lines_account", "lines_session"].map(async (t) => [t, (await made.rows(t)).length])));

/** Who is here, where the database answers, as it does in all but the check of one that does not. */
const said = <T>(who: T | typeof NO_ANSWER): T => {
  assert.notEqual(who, NO_ANSWER);
  return who as T;
};
/** A browser, with its own cookies and its own place on the web. */
let places = 0;
const browser = (outside: Outside = { env: ENV, auth: () => made.auth }) => {
  const jar = new Map<string, string>();
  const set: string[] = [];
  const ip = `203.0.113.${++places % 250}`;
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) {
      set.push(c);
      const [pair = ""] = c.split(";");
      const name = pair.slice(0, pair.indexOf("="));
      if (/Max-Age=0(;|$)/.test(c)) jar.delete(name);
      else jar.set(name, pair.slice(pair.indexOf("=") + 1));
    }
    return r;
  };
  const ask = (path: string, init: RequestInit & { origin?: string } = {}) => {
    const headers = new Headers(init.headers);
    headers.set("x-forwarded-for", ip);
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    if (init.origin) headers.set("origin", init.origin);
    return new Request(path.startsWith("http") ? path : ADDRESS + path, { ...init, headers });
  };
  const b = {
    jar,
    set,
    ask,
    outside,
    take,
    begin: async () => {
      const r = take(await signIn(ask(ROUTES.in), outside));
      const to = new URL(r.headers.get("location") ?? ADDRESS);
      gitHub.challenge = to.searchParams.get("code_challenge") ?? "";
      return { r, to };
    },
    come: async (path: string) => take(await callback(ask(path), outside)),
    full: async () => {
      const { to } = await b.begin();
      return b.come(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`);
    },
    who: async () => said(await session(ask("/"), outside)),
    account: async () => said(await account(ask("/"), outside)),
    /** Create an account, pressed on this Lines' own page. */
    create: async () => {
      const r = take(await signIn(ask(`${ROUTES.in}?create`, { headers: { "sec-fetch-site": "same-origin" } }), outside));
      const to = new URL(r.headers.get("location") ?? ADDRESS);
      gitHub.challenge = to.searchParams.get("code_challenge") ?? "";
      return b.come(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`);
    },
    token: async () => {
      let got: string | null | undefined;
      await admin(async (_r, a: Admin) => ((got = await a.token()), Response.json({})), outside)(ask("/"));
      return got;
    },
  };
  return b;
};

test("an admin signs in, and is known by the next request, by their own login, with their own token", async () => {
  gitHub.says = { ...gitHub.says, login: "Ana", id: 7 };
  const b = browser();
  const r = await b.full();
  assert.deepEqual([r.status, r.headers.get("location")], [302, "/admin.html?layout=canvas"]);
  assert.deepEqual(await b.who(), { handle: "Ana", id: "7", name: "Ana", github: "Ana", role: "admin", proved: true });
  assert.equal(await b.token(), TOKEN);
  assert.deepEqual(await (await who(b.ask(ROUTES.who), b.outside)).json(), { setUp: true, ways: { github: true, google: false, email: false }, handle: "Ana", name: "Ana", github: "Ana", role: "admin", by: { way: "github", as: "Ana" }, running: null });
  const { running } = (await (await who(b.ask(ROUTES.who), { ...b.outside, env: { ...ENV, VERCEL_GIT_COMMIT_SHA: "abc" } })).json()) as { running: string };
  assert.equal(running, "abc");
  assert.deepEqual(await counts(), { lines_user: 1, lines_account: 1, lines_session: 1 });
});

test("someone with no account who only signs in is refused, and not a row is kept of them", async () => {
  for (const login of ["mallory", "ana2", "an", "-ana", "ana ", "аna", "ana​", "bo,ana", "", 5, null, ["ana"], { toLowerCase: 1 }]) {
    gitHub.says = { ...gitHub.says, login, id: 99 };
    const b = browser();
    const r = await b.full();
    const to = r.headers.get("location") ?? "";
    assert.ok(r.status === 302 ? to === "/admin.html?refused" || to.startsWith(ROUTES.refused) : r.status === 502, `${inspect(login)}: ${r.status} ${to}`);
    assert.deepEqual([await b.who(), [...b.jar.keys()].filter((k) => k !== CAME_AS && !k.endsWith("lines.over")), await counts()], [null, [], { lines_user: 0, lines_account: 0, lines_session: 0 }], inspect(login));
  }
  gitHub.says = { ...gitHub.says, login: "mallory", id: 99 };
  const r = await browser().full();
  assert.equal(r.headers.get("location"), "/admin.html?refused");
});

test("someone turned away is told which account they came as, and only what GitHub said of it", async () => {
  gitHub.says = { ...gitHub.says, login: "Mallory-2", id: 99 };
  const b = browser();
  await b.full();
  assert.deepEqual(await (await who(b.ask("/"), b.outside)).json(), { setUp: true, ways: { github: true, google: false, email: false }, handle: null, cameAs: "Mallory-2" });
  assert.match(b.set.find((c) => c.includes("came-as"))!, /^__Secure-lines\.came-as=Mallory-2; Max-Age=120; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  // A login no account can have is not kept, and a made-up cookie shows nothing that is not one.
  for (const login of ["<img src=x>", "a b", "x; Domain=evil", "-x"]) {
    gitHub.says = { ...gitHub.says, login };
    const c = browser();
    await c.full();
    assert.equal(((await (await who(c.ask("/"), c.outside)).json()) as { cameAs?: string }).cameAs, undefined, login);
    if (login.includes(";")) continue;
    c.jar.set(CAME_AS, login);
    assert.equal(((await (await who(c.ask("/"), c.outside)).json()) as { cameAs?: string }).cameAs, undefined, login);
  }
  // Nothing in an address puts a name there.
  const d = browser();
  const { to } = await d.begin();
  const r = await d.come(`${ROUTES.back}?error=not_an_admin&error_description=ana&state=${to.searchParams.get("state")}`);
  assert.ok(r.headers.get("location") !== null);
  const e = (await (await who(new Request(`${ADDRESS}/?error=not_an_admin&error_description=ana&refused=ana`), d.outside)).json()) as { cameAs?: string };
  assert.equal(e.cameAs, undefined);
});

test("Try another account has GitHub ask which, and nothing else changes", async () => {
  const b = browser();
  const plain = new URL((await signIn(b.ask(ROUTES.in), b.outside)).headers.get("location")!);
  const another = new URL((await signIn(b.ask(`${ROUTES.in}?another`), b.outside)).headers.get("location")!);
  assert.deepEqual([plain.searchParams.get("prompt"), another.searchParams.get("prompt")], [null, "select_account"]);
  for (const k of ["client_id", "redirect_uri", "code_challenge_method"]) assert.equal(another.searchParams.get(k), plain.searchParams.get(k), k);
});

test("a stranger with an admin's own email address is not that admin", async () => {
  await browser().full();
  gitHub.says = { ...gitHub.says, login: "mallory", id: 99 };
  const b = browser();
  await b.full();
  assert.equal(await b.who(), null);
  // Nor is another admin: each is known by their own GitHub account.
  gitHub.says = { ...gitHub.says, login: "bo", id: 8 };
  const c = browser();
  await c.full();
  assert.deepEqual(await c.who(), { handle: "bo", id: "8", name: "Ana", github: "bo", role: "admin", proved: true });
  // And no one's own address is kept.
  assert.deepEqual((await made.rows("lines_user")).map((u) => [u.login, u.email]), [["ana", "7@users.noreply.github.com"], ["bo", "8@users.noreply.github.com"]]);
});

test("an admin named with GitHub's number keeps out whoever takes their login after", async () => {
  const on = under({ ...ENV, LINES_ADMINS: "ana:7,bo" });
  const b = browser(on);
  await b.full();
  assert.ok(await b.who());
  gitHub.says = { ...gitHub.says, login: "ana", id: 999, email: "other@example.com" };
  const c = browser(on);
  assert.equal((await c.full()).headers.get("location"), "/admin.html?refused");
  for (const twice of ["ana:7,ana", "ana,ana:7"]) assert.deepEqual([...adminsOf({ LINES_ADMINS: twice })], [["ana", "7"]], twice);
  for (const bad of ["ana:", "ana:x", "ana:7:8", "ana:07", "ana:-7", "ana:7.0"]) assert.deepEqual([...adminsOf({ LINES_ADMINS: bad })], [], bad);
});

test("an admin who was known, and has changed their login to one not on the list, is an admin no more", async () => {
  await browser().full();
  gitHub.says = { ...gitHub.says, login: "ana-was" };
  const b = browser();
  await b.full();
  assert.deepEqual([await b.who(), (await b.account())?.role], [null, "waiting"]);
});

test("an admin who changes their login to another on the list is known by the new one, where the list gives it their number", async () => {
  const on = under({ ...ENV, LINES_ADMINS: "Ana:7, bo:7" });
  await browser(on).full();
  gitHub.says = { ...gitHub.says, login: "Bo" };
  const b = browser(on);
  await b.full();
  assert.deepEqual(await b.who(), { handle: "Bo", id: "7", name: "Ana", github: "Bo", role: "admin", proved: true });
  assert.equal((await made.rows("lines_user")).length, 1);
  const not = browser();
  await not.full();
  assert.deepEqual([await not.who(), (await not.account())?.role], [null, "waiting"], "where the list gives bo another number, Ana under the name Bo is not Bo");
});

test("a login taken off the list is out, whatever its cookie says", async () => {
  const b = browser();
  await b.full();
  assert.ok(await b.who());
  const off = under({ ...ENV, LINES_ADMINS: "bo" });
  assert.equal(await session(b.ask("/"), off), null);
  for (const guard of [member, admin, owner]) assert.equal((await guard(() => assert.fail("let in"), off)(b.ask("/x"))).status, 403);
});

test("it asks GitHub with state and PKCE, for this Lines' own way back, and no secret goes to the browser", async () => {
  const b = browser();
  const { to, r } = await b.begin();
  assert.equal(to.origin + to.pathname, "https://github.com/login/oauth/authorize");
  const q = Object.fromEntries(to.searchParams);
  assert.deepEqual([q["client_id"], q["redirect_uri"], q["code_challenge_method"]], ["Iv23made", `${ADDRESS}${ROUTES.back}`, "S256"]);
  assert.ok((q["state"] ?? "").length >= 32 && (q["code_challenge"] ?? "").length === 43);
  await b.come(`${ROUTES.back}?code=good&state=${q["state"]}`);
  const verifier = gitHub.sent?.get("code_verifier") ?? assert.fail("no verifier");
  for (const s of [verifier, CLIENT_SECRET, SECRET]) assert.ok(!`${to.href}${inspect(r)}${b.set.join()}`.includes(s));
});

test("a way back that this browser did not begin does nothing: GitHub is not asked, and no one is signed in", async () => {
  const a = browser();
  const { to } = await a.begin();
  const good = to.searchParams.get("state") ?? "";
  for (const q of ["code=good", "code=good&state=", "code=good&state=wrong", `code=good&state=${good}x`, `code=good&state=${good.slice(0, -1)}`]) {
    const b = browser();
    for (const [k, v] of a.jar) b.jar.set(k, v);
    const r = await b.come(`${ROUTES.back}?${q}`);
    assert.ok(([ROUTES.refused, ROUTES.in] as string[]).includes(r.headers.get("location") ?? ROUTES.refused), q);
    assert.deepEqual([gitHub.calls, await b.who()], [[], null], q);
  }
  // Another person's browser, with the right state and none of its cookie: the state alone signs no one in.
  const other = browser();
  await other.come(`${ROUTES.back}?code=good&state=${good}`);
  assert.deepEqual([gitHub.calls, await other.who()], [[], null]);
});

test("a try is good once", async () => {
  const b = browser();
  const { to } = await b.begin();
  const back = `${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`;
  const kept = new Map(b.jar);
  assert.equal((await b.come(back)).headers.get("location"), "/admin.html?layout=canvas");
  const again = browser();
  for (const [k, v] of kept) again.jar.set(k, v);
  await again.come(back);
  assert.equal(await again.who(), null);
});

test("a session lasts twelve hours and not a moment more, however much it is used", async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const b = browser();
  await b.full();
  for (const h of [3, 6, 9, 11]) {
    t.mock.timers.setTime(start + h * HOUR);
    assert.ok(await b.who(), `${h} hours`);
  }
  t.mock.timers.setTime(start + 12 * HOUR + 1000);
  assert.equal(await b.who(), null);
  assert.match(b.set.find((c) => c.includes("session_token"))!, /Max-Age=43200;/);
});

test("a GitHub token whose 8 hours are up is had again from GitHub, and when it cannot be there is none", async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const b = browser();
  await b.full();
  t.mock.timers.setTime(start + 8 * HOUR + 60_000);
  assert.equal(await b.token(), `${TOKEN}2`);
  gitHub.says.refreshes = false;
  const c = browser();
  await c.full();
  t.mock.timers.setTime(start + 17 * HOUR);
  assert.ok(await c.who());
  assert.equal(await c.token(), null);
});

test("the GitHub token is sealed in the database, and nowhere a person, a page, or a log could read it", async () => {
  const b = browser();
  const r = await b.full();
  const kept = JSON.stringify(await Promise.all(TABLES.map((t) => made.rows(t))));
  const all = [...b.set, r.headers.get("location"), inspect(r), await r.text(), JSON.stringify(await (await who(b.ask("/"), b.outside)).json()), inspect(await b.who()), kept].join("\n");
  for (const s of [TOKEN, "ghr_madeUp", Buffer.from(TOKEN).toString("base64").slice(0, 20), CLIENT_SECRET, SECRET]) assert.ok(!all.includes(s), s);
});

test("every cookie is for this host alone, over https, and out of reach of a page's code", async () => {
  const b = browser();
  await b.full();
  assert.ok(b.set.length >= 2);
  for (const c of b.set) {
    assert.match(c, /^__Secure-lines\./);
    for (const must of ["Path=/", "HttpOnly", "Secure", "SameSite=Lax"]) assert.ok(c.split("; ").includes(must), `${c.slice(0, 30)} lacks ${must}`);
    assert.ok(!/domain=/i.test(c));
  }
});

test("a made-up cookie is no one", async () => {
  const b = browser();
  await b.full();
  const good = b.jar.get("__Secure-lines.session_token")!;
  const [token] = decodeURIComponent(good).split(".");
  for (const v of [token, `${token}.`, `${token}.x`, good.slice(0, -4), `${good}x`, "x", "", "a".repeat(50_000)]) {
    b.jar.set("__Secure-lines.session_token", v ?? "");
    assert.equal(await b.who(), null, String(v).slice(0, 30));
  }
  // And one made by another secret.
  const c = browser(under({ ...ENV, BETTER_AUTH_SECRET: "Another secret, 4 the tests, long enough!" }));
  await c.full();
  b.jar.set("__Secure-lines.session_token", c.jar.get("__Secure-lines.session_token")!);
  assert.equal(await b.who(), null);
});

test("an old deployment, at an address of its own, signs no one in and knows no one, whoever it lists", async () => {
  const OLD = "https://lines-git-old.vercel.example";
  const b = browser();
  const { to } = await b.begin();
  const went = await signIn(b.ask(OLD + ROUTES.in), b.outside);
  assert.deepEqual([went.status, went.headers.get("location"), went.headers.getSetCookie()], [302, ADDRESS + ROUTES.in, []]);
  const back = await callback(b.ask(`${OLD}${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`), b.outside);
  assert.deepEqual([back.headers.get("location"), back.headers.getSetCookie(), gitHub.calls], [ADDRESS + ROUTES.in, [], []]);
  await b.full();
  assert.equal(await session(b.ask(`${OLD}/`), b.outside), null);
  // Behind a proxy the request's own address may be the machine's: the host the browser asked for is what counts.
  assert.ok(await session(b.ask("http://127.0.0.1:3000/", { headers: { host: "LINES.example" } }), b.outside));
  assert.equal(await session(b.ask("/", { headers: { host: "lines-git-old.vercel.example" } }), b.outside), null);
});

test("with Vercel's Skew Protection on, no one signs in, and it says why", async () => {
  const on = under({ ...ENV, VERCEL_SKEW_PROTECTION_ENABLED: "1" });
  const b = browser();
  await b.full();
  assert.equal(await session(b.ask("/"), on), null);
  const r = await signIn(b.ask(ROUTES.in), on);
  assert.equal(r.status, 404);
  assert.match(await r.text(), /Skew Protection/);
});

test("an admin cannot change their own login, even through Better Auth's own routes", async () => {
  const b = browser();
  await b.full();
  const r = await made.auth.handler(b.ask("/eve/v1/lines/auth/update-user", { method: "POST", origin: ADDRESS, headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "bo", githubId: "8" }) }));
  assert.equal(r.status, 404);
  assert.deepEqual(await b.who(), { handle: "ana", id: "7", name: "Ana", github: "ana", role: "admin", proved: true });
});

test("another site's page reads nothing, does nothing, and cannot use up a person's tries", async () => {
  const b = browser();
  await b.full();
  let ran = 0;
  const route = admin(() => ((ran += 1), Response.json({})), b.outside);
  for (const site of ["cross-site", "same-site"]) assert.equal((await route(b.ask("/x", { headers: { "sec-fetch-site": site } }))).status, 403);
  for (const site of ["same-origin", "none"]) assert.equal((await route(b.ask("/x", { headers: { "sec-fetch-site": site } }))).status, 200);
  assert.equal(ran, 2);
  for (let i = 0; i < 20; i++) assert.equal((await signIn(b.ask(ROUTES.in, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "image" } }), b.outside)).status, 403);
  // A link on another site is fine: the person goes to GitHub, and sees where they are.
  assert.equal((await signIn(b.ask(ROUTES.in, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "document" } }), b.outside)).status, 302);
});

test("three requests at once, when the GitHub token's hours are up, all have the new one", async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const b = browser();
  await b.full();
  t.mock.timers.setTime(start + 8 * HOUR + 60_000);
  // GitHub takes each refresh token once.
  let took = 0;
  const real = gitHub.fetch;
  gitHub.fetch = (async (input: string, init?: RequestInit) => (String(init?.body ?? "").includes("refresh_token") && ++took > 1 ? Response.json({ error: "bad_refresh_token" }) : real(input, init))) as typeof fetch;
  assert.deepEqual(await Promise.all([b.token(), b.token(), b.token()]), Array(3).fill(`${TOKEN}2`));
});

test("a login's big and small letters are one, and spaces and an @ are forgiven", () => {
  assert.deepEqual([...adminsOf({ LINES_ADMINS: " @Ana,BO ,, " }).keys()], ["ana", "bo"]);
});

test("with no list, the owner alone; with a list no one can read, no one", () => {
  const owner = config.github.toLowerCase();
  assert.deepEqual([{}, { LINES_ADMINS: "" }, { LINES_ADMINS: " , " }].map((env) => [...adminsOf(env).keys()]), [[owner], [owner], [owner]]);
  assert.deepEqual([...adminsOf({}, null)], [], "a copy whose owner has not said who they are");
  assert.deepEqual([...adminsOf({ LINES_ADMINS: "*" })], []);
  assert.deepEqual([...adminsOf({ LINES_ADMINS: "an_a, b--o, -x, y-" })], []);
});

test("a write needs both: signed in, and from this page", async () => {
  const b = browser();
  const post = (origin?: string) => b.ask("/x", { method: "POST", ...(origin === undefined ? {} : { origin }) });
  let ran = 0;
  const write = admin(() => ((ran += 1), Response.json({}, { headers: { "cache-control": "public, max-age=60" } })), b.outside);
  const status = async (r: Request) => (await write(r)).status;
  assert.equal(await status(post(ADDRESS)), 401);
  await b.full();
  assert.equal(await status(post(ADDRESS)), 200);
  assert.equal((await write(b.ask("/x"))).headers.get("cache-control"), "no-store", "whatever the route said");
  ran = 0;
  for (const origin of [undefined, "null", "https://evil.example", "http://lines.example", `${ADDRESS}.evil.example`, `${ADDRESS}:8443`, `${ADDRESS}/`, "https://LINES.example.evil"]) assert.equal(await status(post(origin)), 403, String(origin));
  for (const method of ["PUT", "DELETE", "PATCH", "OPTIONS"]) assert.equal(await status(b.ask("/x", { method })), 403, method);
  assert.equal(ran, 0);
  // The request's own address proves nothing: anyone can name any host.
  assert.equal(fromHere(new Request("https://evil.example/x", { method: "POST", headers: { origin: "https://evil.example", host: "evil.example" } }), ENV), false);
});

test("a visitor asking for what only an admin sees is told to sign in, and nothing else", async () => {
  const b = browser();
  const r = await admin(() => Response.json({ secret: 1 }), b.outside)(b.ask("/evidence"));
  assert.deepEqual([r.status, await r.json(), r.headers.get("cache-control")], [401, { why: "Sign in first." }, "no-store"]);
});

test("with any of its settings missing or too weak, or no database, no one signs in and no one is signed in", async () => {
  const b = browser();
  await b.full();
  const closed = async (o: Outside, what: string) => {
    assert.equal(await session(b.ask("/"), o), null, what);
    assert.equal((await signIn(b.ask(ROUTES.in), o)).status, 404, what);
    assert.equal((await callback(b.ask(`${ROUTES.back}?code=x&state=y`), o)).status, 404, what);
    assert.deepEqual(await (await who(b.ask("/"), o)).json(), { setUp: false, ways: { github: false, google: false, email: false }, handle: null }, what);
    assert.ok([401, 403].includes((await admin(() => Response.json({}), o)(b.ask("/", { method: "POST", origin: ADDRESS }))).status), what);
  };
  for (const lack of ["LINES_GITHUB_CLIENT_ID", "LINES_GITHUB_CLIENT_SECRET", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]) await closed(under({ ...ENV, [lack]: undefined }), lack);
  for (const weak of ["", "short", "x".repeat(31)]) await closed(under({ ...ENV, BETTER_AUTH_SECRET: weak }), weak);
  await closed({ env: ENV, auth: () => { throw new Error("DATABASE_URL is not set"); } }, "no database");
});

test("a database that stops answering is said, no one signs in or out by it, and nothing it knows is told", async () => {
  const b = browser();
  await b.full();
  const cut = Object.assign(new Error(`no answer, with ${SECRET}`), { code: "ECONNRESET" });
  // Better Auth itself, over a database that is cut off at every question: it hides some of that, so a stand-in would not do as it does.
  const query = () => Promise.reject(cut);
  const down = { query, connect: async () => ({ query, release() {} }), end: async () => {} };
  const o: Outside = { env: ENV, auth: () => betterAuth({ ...signInOptions(ENV, down as never), logger: { disabled: true } } as never) as unknown as Auth };
  assert.equal(await session(b.ask("/"), o), NO_ANSWER);
  for (const r of [await who(b.ask(ROUTES.who), o), await admin(() => Response.json({}), o)(b.ask("/x"))]) {
    assert.equal(r.status, 503);
    assert.ok(!(await r.text()).includes(SECRET));
  }
  const answers = { in: await signIn(b.ask(ROUTES.in), o), back: await callback(b.ask(`${ROUTES.back}?code=good&state=x`), o), out: await signOut(b.ask(ROUTES.out, { method: "POST", origin: ADDRESS }), o) };
  for (const [what, r] of Object.entries(answers)) {
    assert.equal(r.status, 502, what);
    assert.ok(!(await r.text()).includes(SECRET));
    assert.deepEqual(r.headers.getSetCookie().filter((c) => c.includes("session")), [], `${what}: this browser's own is left as it is`);
  }
});

test("this Lines' address is https, or this machine's own", () => {
  assert.equal(addressOf({ BETTER_AUTH_URL: "https://lines.example/some/where?x=1" }), ADDRESS);
  assert.equal(addressOf({ VERCEL_PROJECT_PRODUCTION_URL: "lines.example" }), ADDRESS);
  assert.equal(addressOf({ BETTER_AUTH_URL: "http://localhost:4327" }), "http://localhost:4327");
  for (const bad of ["http://lines.example", "javascript:alert(1)", "lines.example", "", "file:///x", "http://localhost.evil.example"]) assert.equal(addressOf({ BETTER_AUTH_URL: bad }), null, bad);
});

test("GitHub failing signs no one in, keeps no one, and says nothing it knows", async () => {
  const GH = "https://github.com/login/oauth/access_token";
  for (const how of [{ breaks: GH }, { breaks: "https://api.github.com/user" }, { breaks: "https://api.github.com/user/emails" }, { says: { status: 500 } }, { token: null }, { says: { id: undefined } }] as { breaks?: string; says?: object; token?: null }[]) {
    gitHub = madeUpGitHub();
    if (how.breaks) gitHub.breaks = how.breaks;
    if (how.token === null) gitHub.token = null;
    Object.assign(gitHub.says, how.says);
    const b = browser();
    const r = await b.full();
    const to = r.headers.get("location") ?? ROUTES.refused;
    assert.ok(to.startsWith(ROUTES.refused), `${inspect(how)}: ${r.status} ${to}`);
    const words = `${to}${await r.text()}${b.set.join()}`;
    for (const s of [TOKEN, CLIENT_SECRET, SECRET, "could not reach"]) assert.ok(!words.includes(s), `${inspect(how)} said ${s}`);
    assert.deepEqual([await b.who(), (await counts())["lines_session"]], [null, 0], inspect(how));
  }
});

test("a GitHub App that may not read an email address signs people in all the same: Lines keeps none", async () => {
  gitHub.says.email = null;
  const b = browser();
  await b.full();
  assert.ok(await b.who());
});

test("what GitHub or anyone puts in the address is never shown, and never sends a browser anywhere else", async () => {
  const bad = "error=<script>alert(1)</script>&error_description=%22%3E%3Cimg%20src=x%20onerror=alert(1)%3E";
  const words = await refused().text();
  assert.ok(!/script|onerror|alert/.test(words));
  const r = refused();
  assert.match(r.headers.get("content-security-policy") ?? "", /default-src 'none'/);
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  const b = browser();
  const { to } = await b.begin();
  const back = await b.come(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}&callbackURL=https://evil.example&redirect_uri=//evil.example`);
  assert.equal(back.headers.get("location"), "/admin.html?layout=canvas");
  const c = browser();
  const { to: cTo } = await c.begin();
  assert.equal((await c.come(`${ROUTES.back}?state=${cTo.searchParams.get("state")}&${bad}`)).headers.get("location"), ROUTES.refused);
});

test("signing out ends it: this browser's cookie goes, and the session in the database", async () => {
  const b = browser();
  await b.full();
  const kept = new Map(b.jar);
  const r = b.take(await signOut(b.ask(ROUTES.out, { method: "POST", origin: ADDRESS }), b.outside));
  assert.equal(r.status, 204);
  assert.equal((await counts())["lines_session"], 0);
  // A copy of the cookie made before is no use to anyone.
  for (const [k, v] of kept) b.jar.set(k, v);
  assert.equal(await b.who(), null);
});

test("another site cannot sign a person out", async () => {
  const b = browser();
  await b.full();
  for (const origin of ["https://evil.example", undefined]) assert.equal((await signOut(b.ask(ROUTES.out, { method: "POST", ...(origin ? { origin } : {}) }), b.outside)).status, 403);
  assert.ok(await b.who());
});

test("a flood of tries from one place is slowed, and another place is not", async () => {
  const b = browser();
  for (let i = 0; i < 10; i++) assert.equal((await b.begin()).r.status, 302);
  assert.equal((await b.begin()).r.status, 429);
  for (let i = 0; i < 10; i++) await b.come(`${ROUTES.back}?code=x&state=y`);
  const calls = gitHub.calls.length;
  assert.equal((await b.come(`${ROUTES.back}?code=x&state=y`)).status, 429);
  assert.equal(gitHub.calls.length, calls);
  const c = browser();
  await c.full();
  assert.ok(await c.who());
});

test("the tables are the ones in tables.sql, and it makes them by itself", async () => {
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  const db = new PGlite();
  await db.exec(sql);
  // Run twice, as a person might, it changes nothing.
  await db.exec(sql);
  const shape = `select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name not in ('lines_races', 'lines_drafts', 'lines_labels', 'lines_codes', 'lines_app', 'lines_settings', 'lines_kept', 'lines_comments', 'lines_comments_seen', 'lines_jwks', 'lines_oauth_client', 'lines_oauth_resource', 'lines_oauth_client_resource', 'lines_oauth_refresh_token', 'lines_oauth_access_token', 'lines_oauth_consent', 'lines_oauth_client_assertion', 'lines_api_key', 'lines_keys_ended', 'lines_ask_minutes', 'lines_asks', 'lines_asks_since') order by 1, 2`;
  assert.deepEqual((await db.query(shape)).rows, (await made.db.query(shape)).rows);
  await db.close();
});

// Accounts. Nate's words, Dec 11: "I also noticed we don't have a create account portal or method - that needs to exist."
const MALLORY = { login: "Mallory", id: 99, name: "Mallory M", email: "mallory@example.com" };

test("Create an account keeps a login and a name, marked waiting, and lets no one in to anything", async () => {
  Object.assign(gitHub.says, MALLORY);
  const b = browser();
  const r = await b.create();
  assert.deepEqual([r.status, r.headers.get("location")], [302, "/admin.html?layout=canvas"]);
  assert.deepEqual([await b.who(), await b.account()], [null, { handle: "Mallory", id: "99", name: "Mallory M", github: "Mallory", role: "waiting", proved: false }]);
  assert.deepEqual(await (await who(b.ask("/"), b.outside)).json(), { setUp: true, ways: { github: true, google: false, email: false }, handle: "Mallory", name: "Mallory M", github: "Mallory", role: "waiting", by: { way: "github", as: "Mallory" } });
  for (const guard of [member, admin, owner]) {
    const got = await guard(() => assert.fail("let in"), b.outside)(b.ask("/x"));
    assert.deepEqual([got.status, await got.json()], [403, { why: "Your account waits for the owner's yes." }]);
  }
  const [row] = await made.rows("lines_user");
  assert.deepEqual([row!.login, row!.name, row!.role], ["Mallory", "Mallory M", null]);
  assert.ok(!JSON.stringify(await made.rows("lines_user")).includes("mallory@example.com"));
  assert.equal([...b.jar.keys()].some((k) => k.includes("creating")), false);
  // They are known the next time they only sign in, and still wait.
  const again = browser();
  await again.full();
  assert.equal((await again.account())?.role, "waiting");
  assert.equal((await counts())["lines_user"], 1);
});

test("no link on another site's page makes an account, and a plain sign-in takes the press back", async () => {
  Object.assign(gitHub.says, MALLORY);
  const go = async (b: ReturnType<typeof browser>, path: string, site: string) => {
    const r = b.take(await signIn(b.ask(path, { headers: { "sec-fetch-site": site, "sec-fetch-dest": "document" } }), b.outside));
    const to = new URL(r.headers.get("location")!);
    gitHub.challenge = to.searchParams.get("code_challenge")!;
    return () => b.come(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`);
  };
  for (const site of ["cross-site", "same-site"]) {
    const back = await go(browser(), `${ROUTES.in}?create`, site);
    assert.equal((await back()).headers.get("location"), "/admin.html?refused", site);
  }
  const b = browser();
  await go(b, `${ROUTES.in}?create`, "same-origin");
  const back = await go(b, ROUTES.in, "same-origin");
  assert.equal((await back()).headers.get("location"), "/admin.html?refused");
  assert.deepEqual(await counts(), { lines_user: 0, lines_account: 0, lines_session: 0 });
});

test("only a whole GitHub account makes one here", async () => {
  for (const says of [{ login: "a b" }, { login: "-x" }, { login: "" }, { login: 5 }, { id: 0 }, { id: "x" }]) {
    Object.assign(gitHub.says, MALLORY, says);
    await browser().create();
    assert.deepEqual(await counts(), { lines_user: 0, lines_account: 0, lines_session: 0 }, inspect(says));
  }
});

test("each role may do what it may, and no more", async () => {
  const on = { ...under(ENV), owner: "Ana" };
  const ran = async (b: ReturnType<typeof browser>) => Promise.all([member, admin, owner].map(async (guard) => (await guard((_r, w: Admin) => Response.json(w.role), on)(b.ask("/x"))).status));
  const ana = browser(on);
  await ana.full();
  assert.deepEqual([await ran(ana), (await ana.who())?.role], [[200, 200, 200], "owner"]);
  Object.assign(gitHub.says, { login: "bo", id: 8 });
  const bo = browser(on);
  await bo.full();
  assert.deepEqual([await ran(bo), (await bo.who())?.role], [[200, 200, 403], "admin"]);
  Object.assign(gitHub.says, MALLORY);
  const m = browser(on);
  await m.create();
  for (const [role, want] of [["member", [200, 403, 403]], ["admin", [200, 200, 403]], ["owner", [403, 403, 403]], ["waiting", [403, 403, 403]], ["", [403, 403, 403]], [null, [403, 403, 403]]] as const) {
    await made.db.query(`update "lines_user" set "role" = $1 where "login" = 'Mallory'`, [role]);
    assert.deepEqual(await ran(m), want, String(role));
  }
  // No owner named is no owner.
  for (const none of [null, ""]) assert.equal((await owner(() => Response.json({}), { ...on, owner: none })(ana.ask("/x"))).status, 403);
});

// Dec 11, 9:57 a.m.: "State mismatch: State not persisted correctly." Nate pressed Authorize more than five minutes after the
// sign-in began, when the browser had dropped its cookie and the database still had its row.
test("a person who takes long at GitHub gets ten minutes, and past that it begins again by itself, once", async () => {
  const b = browser();
  const { to } = await b.begin();
  assert.match(b.set.find((c) => /lines\.state=/.test(c))!, /Max-Age=600;/);
  // The browser drops the cookie, as it does when its time is up.
  b.jar.delete("__Secure-lines.state");
  const late = await b.come(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`);
  assert.deepEqual([late.status, late.headers.get("location"), gitHub.calls], [302, ROUTES.in, []]);
  // The browser follows, by way of GitHub, which sends it straight back.
  const r = b.take(await signIn(b.ask(ROUTES.in, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "document" } }), b.outside));
  const anew = new URL(r.headers.get("location")!);
  gitHub.challenge = anew.searchParams.get("code_challenge")!;
  assert.equal((await b.come(`${ROUTES.back}?code=good&state=${anew.searchParams.get("state")}`)).headers.get("location"), "/admin.html?layout=canvas");
  assert.ok(await b.who());
  // A browser that keeps no cookie for it is told, and never sent round and round.
  const c = browser();
  const first = await c.come(`${ROUTES.back}?code=good&state=x`);
  const second = await c.come(`${ROUTES.back}?code=good&state=x`);
  assert.deepEqual([first.headers.get("location"), second.headers.get("location")], [ROUTES.in, ROUTES.refused]);
});

test("two windows: the one begun first is sent round again, and signs in", async () => {
  const b = browser();
  const { to: first } = await b.begin();
  await b.begin();
  assert.equal((await b.come(`${ROUTES.back}?code=good&state=${first.searchParams.get("state")}`)).headers.get("location"), ROUTES.in);
  await b.full();
  assert.ok(await b.who());
});

test("creating an account that took too long still creates it", async () => {
  Object.assign(gitHub.says, MALLORY);
  const b = browser();
  b.take(await signIn(b.ask(`${ROUTES.in}?create`, { headers: { "sec-fetch-site": "same-origin" } }), b.outside));
  await b.come(`${ROUTES.back}?code=good&state=x`);
  const r = b.take(await signIn(b.ask(ROUTES.in, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "document" } }), b.outside));
  const to = new URL(r.headers.get("location")!);
  gitHub.challenge = to.searchParams.get("code_challenge")!;
  await b.come(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`);
  assert.equal((await b.account())?.role, "waiting");
});
