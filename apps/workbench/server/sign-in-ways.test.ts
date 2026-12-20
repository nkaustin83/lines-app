// Sign-in beyond GitHub, by Nate's order of Dec 16, Phase C: a code by email and Google, beside GitHub. Better Auth 1.7.30 is
// the real one, with its own email code plugin, over a real Postgres in memory. Resend, GitHub, and Google are stand-ins: nothing
// here leaves this machine, and no email is sent.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP } from "better-auth/plugins";
import { LINES_ACCOUNT, linesSigner } from "@eve-lines/shapes";

import { CLIENT_SECRET, madeUpAuth, madeUpGitHub, TOKEN } from "./made-up-auth.mjs";
import { account, admin, type Admin, type Auth, callback, type CodePool, codeEmail, type Env, enterCode, linkGitHub, member, type Outside, ROUTES, roleOf, sendCode, signerOf, signIn, signInOptions, unlinkGitHub, waysOf, who } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const SECRET = "a made-up Secret 4 the tests, long enough";
const ENV: Env = {
  BETTER_AUTH_URL: ADDRESS,
  BETTER_AUTH_SECRET: SECRET,
  LINES_GITHUB_CLIENT_ID: "Iv23made",
  LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET,
  LINES_GOOGLE_CLIENT_ID: "made.apps.googleusercontent.com",
  LINES_GOOGLE_CLIENT_SECRET: "made-up-google-secret",
  RESEND_API_KEY: "re_madeUpKeyNobodyShouldEverSee",
  LINES_EMAIL_FROM: "Lines <sign-in@lines.example>",
  LINES_ADMINS: "ana, Dana@Example.com",
};
const kit = { emailOTP: emailOTP as never };
const TABLES = ["lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit", "lines_codes"];

type Made = Awaited<ReturnType<typeof madeUpAuth>>;
let made: Made;
let gitHub = madeUpGitHub();
/** Each email Resend was asked to send. */
let sent: { from: string; to: string[]; subject: string; text: string; html?: string; key: string }[] = [];
/** What Google says of the person, in its id token. */
let google: Record<string, unknown> = {};
const realFetch = globalThis.fetch;

before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions: (env: Env, pool: unknown) => signInOptions(env, pool, kit) }, ENV);
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  await made.db.query(sql.slice(sql.indexOf(`create table if not exists "lines_codes"`)).split(";")[0] ?? "");
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of TABLES) await made.db.query(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  sent = [];
  google = { sub: "g-1001", email: "gale@example.com", email_verified: true, name: "Gale G" };
  globalThis.fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init);
    const at = request.url;
    if (at === "https://api.resend.com/emails") {
      sent.push({ ...(await request.json()), key: request.headers.get("authorization") ?? "" });
      return Response.json({ id: "made-up" });
    }
    if (at === "https://oauth2.googleapis.com/token") {
      const body = new URLSearchParams(await request.text());
      if (body.get("code") !== "good" || body.get("client_secret") !== ENV["LINES_GOOGLE_CLIENT_SECRET"]) return Response.json({ error: "invalid_grant" }, { status: 400 });
      const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
      return Response.json({ access_token: "ya29.madeUp", expires_in: 3599, token_type: "Bearer", id_token: `${part({ alg: "RS256", kid: "k" })}.${part({ iss: "https://accounts.google.com", aud: ENV["LINES_GOOGLE_CLIENT_ID"], ...google })}.sig` });
    }
    return gitHub.fetch(input, init);
  };
});

const outsideOf = (env: Env = ENV, auth: () => Auth | null = () => made.auth as unknown as Auth): Outside => ({ env, auth, pool: () => made.pool as unknown as CodePool });

/** A browser, with its own cookies, its own network, and this Lines' own page as where its presses come from. */
let places = 0;
const browser = (outside: Outside = outsideOf()) => {
  const jar = new Map<string, string>();
  const ip = `198.51.100.${++places % 250}`;
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) {
      const [pair = ""] = c.split(";");
      const name = pair.slice(0, pair.indexOf("="));
      if (/Max-Age=0(;|$)/.test(c)) jar.delete(name);
      else jar.set(name, pair.slice(pair.indexOf("=") + 1));
    }
    return r;
  };
  const ask = (path: string, init: RequestInit = {}, fromPage = true) => {
    const headers = new Headers(init.headers);
    headers.set("x-forwarded-for", ip);
    if (fromPage) headers.set("origin", ADDRESS);
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    return new Request(ADDRESS + path, { ...init, headers });
  };
  const post = (path: string, body: unknown, fromPage = true) => ask(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }, fromPage);
  return {
    jar,
    ask,
    /** Asks for a code; the code, if one was sent. */
    code: async (email: string, more: Record<string, unknown> = {}) => {
      const before = sent.length;
      const r = take(await sendCode(post(ROUTES.code, { email, ...more }), outside));
      const mail = sent.length > before ? sent.at(-1) : undefined;
      return { r, body: (await r.json()) as Record<string, unknown>, code: /\b(\d{6})\b/.exec(mail?.text ?? "")?.[1] ?? null, mail };
    },
    enter: async (email: string, code: string, more: Record<string, unknown> = {}) => {
      const r = take(await enterCode(post(ROUTES.enter, { email, code, ...more }), outside));
      return { r, body: (await r.json()) as Record<string, unknown> };
    },
    account: () => account(ask("/"), outside),
    who: async () => (await who(ask(ROUTES.who), outside)).json() as Promise<Record<string, unknown>>,
    /** Link GitHub, by the press, through GitHub, and back. */
    link: async () => {
      const r = take(await linkGitHub(post(ROUTES.link, {}), outside));
      const body = (await r.json()) as { to?: string; why?: string };
      if (!body.to) return { r, body, back: null };
      const to = new URL(body.to);
      gitHub.challenge = to.searchParams.get("code_challenge") ?? "";
      const back = take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`, {}, false), outside));
      return { r, body, back };
    },
    unlink: async () => {
      const r = take(await unlinkGitHub(post(ROUTES.unlink, {}), outside));
      return { r, body: (await r.json()) as Record<string, unknown> };
    },
    /** GitHub, from the press to the way back. */
    github: async () => {
      const r = take(await signIn(ask(ROUTES.in), outside));
      const to = new URL(r.headers.get("location") ?? ADDRESS);
      gitHub.challenge = to.searchParams.get("code_challenge") ?? "";
      return take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`, {}, false), outside));
    },
    /** Google, from the press to the way back. */
    google: async (create = false) => {
      const r = take(await signIn(ask(`${ROUTES.in}?with=google${create ? "&create" : ""}`, { headers: { "sec-fetch-site": "same-origin" } }), outside));
      const to = new URL(r.headers.get("location") ?? ADDRESS);
      const back = take(await callback(ask(`${ROUTES.backGoogle}?code=good&state=${to.searchParams.get("state")}`, {}, false), outside));
      return { to, back };
    },
  };
};
const rows = async (table: string) => made.rows(table);

// The email the code goes in. C3: "The email says only the code, the app's name, and that it was not asked for if they did not
// ask. No link." Nate's words, by his order of Dec 16.

test("a code's email holds the code, Lines' name, and what to do if they did not ask: no link, and nothing else", async () => {
  const b = browser();
  const { r, code, mail } = await b.code("new@example.com", { create: true });
  assert.equal(r.status, 200);
  assert.match(code ?? "", /^\d{6}$/);
  assert.deepEqual({ from: mail?.from, to: mail?.to, subject: mail?.subject }, { from: ENV["LINES_EMAIL_FROM"], to: ["new@example.com"], subject: "Your Lines code" });
  assert.equal(mail?.text, codeEmail(code!).text);
  assert.equal(mail?.html, undefined);
  assert.doesNotMatch(JSON.stringify(mail), /https?:|www\.|lines\.example\//);
  assert.equal(mail?.key, `Bearer ${ENV["RESEND_API_KEY"]}`);
  // The code is kept only as its hash.
  assert.ok(!JSON.stringify(await rows("lines_verification")).includes(code!));
});

test("Create an account by a code: the person waits, by the name they gave, and no address of theirs is how they are written", async () => {
  const b = browser();
  const { code } = await b.code("new@example.com", { create: true });
  const { r, body } = await b.enter("New@Example.com ", code!, { name: "New Person" });
  assert.deepEqual([r.status, body], [200, { in: true, to: "/admin.html?layout=canvas" }]);
  const a = await b.account();
  const [row] = await rows("lines_user");
  assert.deepEqual(a, { handle: `lines:${String(row!["id"])} New Person`, id: row!["id"], name: "New Person", github: null, role: "waiting" });
  assert.deepEqual([row!["login"], row!["githubId"], row!["role"], row!["emailVerified"]], [null, null, null, true]);
  const got = await member(() => assert.fail("let in"), outsideOf())(b.ask("/x"));
  assert.deepEqual([got.status, await got.json()], [403, { why: "Your account waits for the owner's yes." }]);
  const w = await b.who();
  assert.deepEqual([w["name"], w["github"], w["role"]], ["New Person", null, "waiting"]);
  assert.ok(!String(a?.handle).includes("example"));
});

test("someone with no account who only asks for a code gets the same answer, and when they give it, is told so, and nothing is kept", async () => {
  const known = browser();
  await known.enter("dana@example.com", (await known.code("dana@example.com")).code!);
  assert.equal((await rows("lines_user")).length, 1);
  const stranger = browser();
  const a = await stranger.code("dana@example.com");
  const b = await stranger.code("nobody@example.com");
  // The same answer, for an address with an account and one with none: no one can learn who has one here. C4.
  assert.deepEqual([a.r.status, a.body, [...a.r.headers.keys()].sort()], [b.r.status, b.body, [...b.r.headers.keys()].sort()]);
  const { r, body } = await stranger.enter("nobody@example.com", b.code!);
  assert.deepEqual([r.status, body["noAccount"]], [403, true]);
  assert.match(String(body["why"]), /no account here yet/);
  assert.equal((await rows("lines_user")).length, 1);
  assert.equal((await rows("lines_session")).length, 1);
  assert.equal(await stranger.account(), null);
});

test("an address LINES_ADMINS names is an admin by a code sent to it, big and small letters as one, and needs no Create", async () => {
  const b = browser();
  const { code } = await b.code("dana@example.com");
  assert.equal((await b.enter("dana@example.com", code!)).r.status, 200);
  assert.equal((await b.account())?.role, "admin");
  // An address is not a login, and a login is not an address.
  assert.equal(waysOf(ENV).email, false);
  const [row] = await rows("lines_user");
  assert.equal(roleOf(outsideOf(), { ...row, emailVerified: false }), "waiting");
  assert.equal(roleOf(outsideOf(), { login: "dana@example.com", githubId: "5" }), "waiting");
});

test("a wrong code, a code tried 3 times wrong, a used code, and an old one each sign no one in, and say which", async (t) => {
  const b = browser();
  const first = await b.code("dana@example.com");
  const wrong = first.code === "000000" ? "111111" : "000000";
  const w = await b.enter("dana@example.com", wrong);
  assert.deepEqual([w.r.status, w.body["spent"]], [400, undefined]);
  assert.match(String(w.body["why"]), /not right/);
  await b.enter("dana@example.com", wrong);
  await b.enter("dana@example.com", wrong);
  // Three wrong tries: the code is used up, right or not.
  const spent = await b.enter("dana@example.com", first.code!);
  assert.deepEqual([spent.r.status, spent.body["spent"]], [400, true]);
  assert.match(String(spent.body["why"]), /3 wrong tries/);
  // A good code is good once.
  const c = browser();
  const second = await c.code("dana@example.com");
  assert.equal((await c.enter("dana@example.com", second.code!)).r.status, 200);
  const again = await browser().enter("dana@example.com", second.code!);
  assert.equal(again.r.status, 400);
  // And 5 minutes, and not a moment more.
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const d = browser();
  const third = await d.code("dana@example.com");
  t.mock.timers.setTime(start + 5 * 60_000 + 1000);
  const old = await d.enter("dana@example.com", third.code!);
  assert.deepEqual([old.r.status, old.body["spent"]], [400, true]);
  assert.match(String(old.body["why"]), /5 minutes/);
});

test("at most 3 codes for one address in 10 minutes, wherever they are asked from, and 3 from one network; then, after the wait, more", async () => {
  for (let i = 0; i < 3; i++) assert.equal((await browser().code("dana@example.com")).r.status, 200);
  const fourth = await browser().code("dana@example.com");
  assert.deepEqual([fourth.r.status, fourth.code], [429, null]);
  assert.match(String(fourth.body["why"]), /3 codes in 10 minutes/);
  // The address is never kept: only a keyed hash of it.
  assert.ok(!JSON.stringify(await rows("lines_codes")).includes("dana"));
  // The wait: 10 minutes on, it may have more.
  await made.db.query(`update "lines_codes" set "at" = "at" - interval '11 minutes'`);
  assert.equal((await browser().code("dana@example.com")).r.status, 200);
  // One network, three addresses, and then no more from there.
  const one = browser();
  for (const e of ["a@example.com", "b@example.com", "c@example.com"]) assert.equal((await one.code(e)).r.status, 200);
  const next = await one.code("d@example.com");
  assert.deepEqual([next.r.status, next.code], [429, null]);
  assert.match(String(next.body["why"]), /This network/);
  assert.equal((await browser().code("d@example.com")).r.status, 200);
});

test("a code's sign-in takes no login, number, or role from what a request sends", async () => {
  const b = browser();
  const { code } = await b.code("mallory@example.com", { create: true });
  // Through Lines' own route: what it does not know, it does not pass on.
  await b.enter("mallory@example.com", code!, { login: "ana", githubId: "7", role: "admin" });
  const [row] = await rows("lines_user");
  assert.deepEqual([row!["login"], row!["githubId"], row!["role"]], [null, null, null]);
  assert.equal((await b.account())?.role, "waiting");
  // And straight to Better Auth's own: refused, and nothing kept.
  const c = browser();
  const second = await c.code("eve@example.com", { create: true });
  const r = await made.auth.handler(new Request(`${ADDRESS}/eve/v1/lines/auth/sign-in/email-otp`, { method: "POST", headers: { origin: ADDRESS, "content-type": "application/json", cookie: c.ask("/").headers.get("cookie") ?? "", "x-forwarded-for": "198.51.100.250" }, body: JSON.stringify({ email: "eve@example.com", otp: second.code, login: "ana", githubId: "7" }) }));
  assert.equal(r.status, 403);
  assert.equal((await rows("lines_user")).length, 1);
});

test("the email way is on only with Resend's key, a from-address, and Better Auth's plugin; off, it sends nothing", async () => {
  for (const off of ["RESEND_API_KEY", "LINES_EMAIL_FROM"]) {
    const env = { ...ENV, [off]: undefined };
    const o = outsideOf(env, () => betterAuth({ ...signInOptions(env, made.pool, kit)!, logger: { disabled: true } } as never) as unknown as Auth);
    const b = browser(o);
    assert.deepEqual((await b.who())["ways"], { github: true, google: true, email: false }, off);
    assert.deepEqual([(await b.code("dana@example.com")).r.status, sent.length], [404, 0], off);
  }
  // With no plugin handed in, as before the channel hands it.
  const o = outsideOf(ENV, () => betterAuth({ ...signInOptions(ENV, made.pool)!, logger: { disabled: true } } as never) as unknown as Auth);
  assert.equal(((await browser(o).who())["ways"] as { email: boolean }).email, false);
  assert.equal((await browser(o).code("dana@example.com")).r.status, 404);
  assert.deepEqual((await browser().who())["ways"], { github: true, google: true, email: true });
  // With no way in at all, no one signs in.
  assert.equal(signInOptions({ BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: SECRET }, made.pool, kit), null);
});

test("a code is asked for only from this Lines' own page", async () => {
  const b = browser();
  const r = await sendCode(b.ask(ROUTES.code, { method: "POST", body: JSON.stringify({ email: "dana@example.com" }), headers: { "content-type": "application/json" } }, false), outsideOf());
  const s = await sendCode(b.ask(ROUTES.code, { method: "POST", body: JSON.stringify({ email: "dana@example.com" }), headers: { "content-type": "application/json", "sec-fetch-site": "cross-site" } }), outsideOf());
  assert.deepEqual([r.status, s.status, sent.length], [403, 403, 0]);
  assert.equal((await b.code("not an address")).r.status, 400);
  assert.equal((await b.code("7@users.noreply.github.com")).r.status, 400);
});

// Google.

test("Google: Create an account keeps their name and the address Google proved, and they wait", async () => {
  const b = browser();
  const { to, back } = await b.google(true);
  assert.ok(to.href.startsWith("https://accounts.google.com/o/oauth2/v2/auth?"));
  assert.equal(to.searchParams.get("redirect_uri"), `${ADDRESS}/eve/v1/lines/auth/callback/google`);
  assert.equal(to.searchParams.get("code_challenge_method"), "S256");
  assert.deepEqual([back.status, back.headers.get("location")], [302, "/admin.html?layout=canvas"]);
  const [row] = await rows("lines_user");
  assert.deepEqual([row!["email"], row!["name"], row!["login"], row!["image"]], ["gale@example.com", "Gale G", null, null]);
  assert.deepEqual(await b.account(), { handle: `lines:${String(row!["id"])} Gale G`, id: row!["id"], name: "Gale G", github: null, role: "waiting" });
});

test("Google: one with no account who only signs in is refused, and one whose address Google did not check is no one", async () => {
  const b = browser();
  const { back } = await b.google();
  assert.equal(back.headers.get("location"), "/admin.html?refused");
  assert.equal((await rows("lines_user")).length, 0);
  google = { ...google, email: "dana@example.com", email_verified: false };
  await browser().google(true);
  assert.equal((await rows("lines_user")).length, 0);
  // Named in LINES_ADMINS, and proved by Google: an admin, with no Create.
  google = { ...google, email: "dana@example.com", email_verified: true };
  const c = browser();
  await c.google();
  assert.equal((await c.account())?.role, "admin");
});

test("Google: an address that already has an account, made by a code, is not joined to it: linking by address stays off", async () => {
  const b = browser();
  await b.enter("gale@example.com", (await b.code("gale@example.com", { create: true })).code!, { name: "Gale" });
  const c = browser();
  const { back } = await c.google();
  assert.equal(back.status, 409);
  assert.match(await back.text(), /already has a Lines account/);
  assert.equal(await c.account(), null);
  assert.deepEqual([(await rows("lines_user")).length, (await rows("lines_account")).filter((a) => a["providerId"] === "google").length], [1, 0]);
});

test("each way is on only with its own settings: Google with both of its, GitHub with both of its", async () => {
  assert.deepEqual(waysOf({ ...ENV, LINES_GOOGLE_CLIENT_SECRET: undefined }, kit), { github: true, google: false, email: true });
  assert.deepEqual(waysOf({ ...ENV, LINES_GITHUB_CLIENT_ID: undefined }, kit), { github: false, google: true, email: true });
  const env = { ...ENV, LINES_GOOGLE_CLIENT_ID: undefined };
  const o = outsideOf(env, () => betterAuth({ ...signInOptions(env, made.pool, kit)!, logger: { disabled: true } } as never) as unknown as Auth);
  const r = await signIn(browser(o).ask(`${ROUTES.in}?with=google`), o);
  assert.equal(r.status, 404);
  // GitHub off, and Google and email on, still signs people in.
  assert.ok(signInOptions({ ...ENV, LINES_GITHUB_CLIENT_ID: undefined }, made.pool, kit));
});

// Who a person is written as, and the owner.

test("a person with no GitHub is written in the engine's form for C7: lines:, the id, one space, and a clean name", () => {
  const id = "Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu";
  assert.equal(signerOf({ id, name: "Dana Reyes" }), `lines:${id} Dana Reyes`);
  assert.equal(signerOf({ id, name: "  Dana\u0007  @Reyes\n" }), `lines:${id} Dana Reyes`);
  // The same as the engine's own writer, packages/shapes' linesSigner, for every name, and always its form.
  for (const name of ["Dana@Reyes", "x".repeat(200), "Zoë 🦊 Ångström", "🦊".repeat(90), "a\tb\u0085c", "  @  Dana  ", "Ann\u2028Lee"]) {
    assert.equal(signerOf({ id, name }), linesSigner(id, name), name);
    assert.match(signerOf({ id, name })!, LINES_ACCOUNT, name);
  }
  assert.equal(signerOf({ id, name: "x".repeat(200) }), `lines:${id} ${"x".repeat(80)}`);
  assert.equal(signerOf({ id, name: "", email: "dana@example.com" }), `lines:${id} Lines account`);
  assert.equal(signerOf({ id: "not one!", name: "Dana" }), null);
  // GitHub, as today.
  assert.equal(signerOf({ id, login: "Ana", githubId: "7", name: "Ana A" }), "Ana");
});

test("the owner is whoever matches either: their GitHub login, or their Lines account", () => {
  const id = "Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu";
  const o: Outside = { ...outsideOf(), owner: "nkaustin83", ownerLines: `lines:${id} Nate` };
  const dana = { id, email: "dana@example.com", emailVerified: true };
  assert.equal(roleOf(o, dana), "owner");
  assert.equal(roleOf({ ...o, ownerLines: null }, dana), "admin");
  assert.equal(roleOf(o, { ...dana, id: "someoneElse1" }), "admin");
  // Not named in LINES_ADMINS: no one, whatever owner.json says.
  assert.equal(roleOf(o, { ...dana, email: "other@example.com" }), "waiting");
});

// Linking GitHub, C5: "A signed-in person may link GitHub from their own page, by a press, and unlink it."

/** One who came by a code, signed in, as Dana, whom LINES_ADMINS names. */
const byCode = async () => {
  const b = browser();
  await b.enter("dana@example.com", (await b.code("dana@example.com")).code!);
  return b;
};

test("one who came by a code links GitHub by a press: they are written as before, and GitHub is theirs", async () => {
  const b = await byCode();
  const before = await b.account();
  gitHub.says = { ...gitHub.says, login: "Dana-gh", id: 4242, name: "Dana on GitHub" };
  const { r, body, back } = await b.link();
  assert.equal(r.status, 200);
  assert.ok(body.to?.startsWith("https://github.com/login/oauth/authorize?"));
  assert.deepEqual([back?.status, back?.headers.get("location")], [302, "/admin.html?layout=canvas"]);
  const after = await b.account();
  // How they are written stays: a link never changes how what they did is kept.
  assert.equal(after?.handle, before?.handle);
  assert.deepEqual([after?.github, after?.role], ["Dana-gh", "admin"]);
  const [row] = await rows("lines_user");
  assert.deepEqual([row!["login"], row!["githubId"], row!["email"]], ["Dana-gh", "4242", "dana@example.com"]);
  assert.equal((await rows("lines_account")).filter((a) => a["providerId"] === "github").length, 1);
  // And again, it says so, and changes nothing.
  assert.equal((await b.link()).r.status, 409);
});

// Nate's order of Dec 19, Phase K, part 0: a way that was added opens the account, and never changes who it is. Until Dec 19 the first
// sign-in by a GitHub that was linked wrote GitHub's made-up address and name over the person's own.
const whoTheyAre = async () => {
  const [row] = await rows("lines_user");
  return [row!["id"], row!["email"], row!["emailVerified"], row!["name"], signerOf(row!)];
};

test("one who came by a code and linked GitHub signs in by GitHub: the same account, address, name, role and signer, and a code still opens it", async () => {
  const b = browser();
  await b.enter("dana@example.com", (await b.code("dana@example.com")).code!, { name: "Dana D" });
  const before = await b.account();
  assert.equal(before?.role, "admin");
  const row = await whoTheyAre();
  gitHub.says = { ...gitHub.says, login: "Dana-gh", id: 4242, name: "Dana on GitHub" };
  await b.link();
  assert.deepEqual(await whoTheyAre(), row);
  // Signed out, and in again by GitHub, whose login and name have changed since.
  gitHub.says = { ...gitHub.says, login: "Dana-new", name: "Another Name" };
  const c = browser();
  assert.equal((await c.github()).status, 302);
  assert.deepEqual(await whoTheyAre(), row);
  assert.deepEqual(await c.account(), { ...before, github: "Dana-new" });
  // A second time too, and then by a code to their own address: one account, all along.
  await browser().github();
  const d = browser();
  const { code } = await d.code("dana@example.com");
  assert.deepEqual((await d.enter("dana@example.com", code!)).r.status, 200);
  assert.deepEqual(await d.account(), { ...before, github: "Dana-new" });
  assert.equal((await rows("lines_user")).length, 1);
  // GitHub is still a way they added, so they may take it off, and then it opens nothing.
  assert.equal((await d.unlink()).r.status, 200);
  assert.deepEqual(await d.account(), before);
  const e = browser();
  await e.github();
  assert.equal(await e.account(), null);
});

test("an owner kept as their Lines account is the owner still, after they sign in by the GitHub they linked", async () => {
  const b = await byCode();
  const signer = (await b.account())?.handle ?? "";
  const outside = outsideOf({ ...ENV, LINES_OWNER_ACCOUNT: signer });
  gitHub.says = { ...gitHub.says, login: "Dana-gh", id: 4242, name: "Dana on GitHub" };
  await b.link();
  const c = browser(outside);
  await c.github();
  const a = await c.account();
  assert.deepEqual([a?.role, a?.handle], ["owner", signer]);
});

test("one who came by Google and linked GitHub signs in by GitHub, and by Google after: nothing of who they are changes", async () => {
  const b = browser();
  await b.google(true);
  await made.db.query(`update "lines_user" set "role" = 'member'`);
  const before = await b.account();
  const row = await whoTheyAre();
  gitHub.says = { ...gitHub.says, login: "Gale-gh", id: 4343, name: "Gale on GitHub" };
  await b.link();
  const c = browser();
  await c.github();
  assert.deepEqual(await whoTheyAre(), row);
  assert.deepEqual(await c.account(), { ...before, github: "Gale-gh" });
  const d = browser();
  await d.google();
  assert.deepEqual(await d.account(), { ...before, github: "Gale-gh" });
  assert.equal((await rows("lines_user")).length, 1);
});

test("one who came by GitHub is as before: a changed login and name are taken up at the next sign-in", async () => {
  const b = browser();
  gitHub.says = { ...gitHub.says, login: "ana", id: 7, name: "Ana" };
  await b.github();
  gitHub.says = { ...gitHub.says, login: "ana-new", name: "Ana New" };
  const c = browser();
  await c.github();
  const a = await c.account();
  assert.deepEqual([a?.handle, a?.github, a?.name, a?.id], ["ana-new", "ana-new", "Ana New", "7"]);
  const [row] = await rows("lines_user");
  assert.deepEqual([row!["email"], row!["name"]], ["7@users.noreply.github.com", "Ana New"]);
});

test("a GitHub account that is another Lines account's is not linked to a second", async () => {
  const theirs = browser();
  gitHub.says = { ...gitHub.says, login: "ana", id: 7 };
  await theirs.github();
  assert.equal((await theirs.account())?.github, "ana");
  const b = await byCode();
  const { back } = await b.link();
  assert.equal(back?.status, 409);
  assert.match((await back?.text()) ?? "", /already another Lines account/);
  assert.equal((await b.account())?.github, null);
});

test("unlinking takes GitHub off their account, and they are who they were; one who came by GitHub cannot unlink it", async () => {
  const b = await byCode();
  gitHub.says = { ...gitHub.says, login: "Dana-gh", id: 4242 };
  await b.link();
  const handle = (await b.account())?.handle;
  const { r } = await b.unlink();
  assert.equal(r.status, 200);
  assert.deepEqual([(await b.account())?.github, (await b.account())?.handle], [null, handle]);
  const [row] = await rows("lines_user");
  assert.deepEqual([row!["login"], row!["githubId"]], [null, null]);
  assert.equal((await rows("lines_account")).filter((a) => a["providerId"] === "github").length, 0);
  assert.equal((await b.unlink()).r.status, 409);
  // One who came by GitHub: it is their one way in.
  const c = browser();
  gitHub.says = { ...gitHub.says, login: "ana", id: 7 };
  await c.github();
  const no = await c.unlink();
  assert.deepEqual([no.r.status, (await c.account())?.github], [409, "ana"]);
});

test("a link or an unlink is pressed only on this Lines' own page, by one signed in", async () => {
  const b = await byCode();
  const other = await linkGitHub(b.ask(ROUTES.link, { method: "POST", headers: { "sec-fetch-site": "cross-site" } }), outsideOf());
  const none = await linkGitHub(b.ask(ROUTES.link, { method: "POST" }, false), outsideOf());
  const stranger = await linkGitHub(browser().ask(ROUTES.link, { method: "POST" }), outsideOf());
  assert.deepEqual([other.status, none.status, stranger.status], [403, 403, 401]);
  assert.equal((await unlinkGitHub(b.ask(ROUTES.unlink, { method: "POST" }, false), outsideOf())).status, 403);
});

// Writes, C6: "token() never falls back to another person's token."

test("one with no GitHub writes by Lines' own App's token; one with GitHub, by their own, and never the App's", async () => {
  let asked = 0;
  const app: Outside = { ...outsideOf(), appToken: async () => (asked++, "ghs_theAppsOwn") };
  const tokenOf = async (b: ReturnType<typeof browser>, o: Outside) => {
    let got: string | null | undefined;
    const r = await admin(async (_r, a: Admin) => ((got = await a.token()), Response.json({})), o)(b.ask("/x"));
    assert.equal(r.status, 200);
    return got;
  };
  const dana = await byCode();
  assert.equal(await tokenOf(dana, app), "ghs_theAppsOwn");
  // With none from the App, as when the owner set own tokens only: none at all.
  assert.equal(await tokenOf(dana, { ...app, appToken: async () => null }), null);
  assert.equal(await tokenOf(dana, outsideOf()), null);
  // One who came by GitHub: their own.
  gitHub.says = { ...gitHub.says, login: "ana", id: 7 };
  const ana = browser(app);
  await ana.github();
  const before = asked;
  assert.equal(await tokenOf(ana, app), TOKEN);
  // The App is never asked for one with GitHub. When their own has ended there is none: sign-in.test.ts holds that.
  assert.equal(asked, before);
  // One who came by a code and linked GitHub: their own, as today.
  gitHub.says = { ...gitHub.says, login: "dana-gh", id: 4242 };
  await dana.link();
  assert.equal(await tokenOf(dana, app), TOKEN);
});

test("one with GitHub whose own token has ended gets none: never the App's in its place", async (t) => {
  let asked = 0;
  const app: Outside = { ...outsideOf(), appToken: async () => (asked++, "ghs_theAppsOwn") };
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  gitHub.says = { ...gitHub.says, login: "ana", id: 7, refreshes: false };
  const ana = browser(app);
  await ana.github();
  t.mock.timers.setTime(start + 9 * 3600_000);
  let got: string | null | undefined;
  const r = await admin(async (_r, a: Admin) => ((got = await a.token()), Response.json({})), app)(ana.ask("/x"));
  assert.deepEqual([r.status, got, asked], [200, null, 0]);
});

test("through hostedRoutes: one with no GitHub reads the rules by the App's token, and its two calls go by the send handed in", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const { seal, forgetAppTokens } = await import("./app-token.ts");
  const { hostedRoutes, RULES } = await import("./hosted.ts");
  const sql = (await import("node:fs")).readFileSync(new URL("./tables.sql", import.meta.url), "utf8");
  await made.db.query(/create table if not exists "lines_app"[^;]*;/.exec(sql)![0]);
  await made.db.query(`delete from "lines_app"`);
  forgetAppTokens();
  const key = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" }).toString();
  await made.db.query(`insert into "lines_app" ("id", "sealed", "kept_at") values ('app', $1, now())`, [seal(SECRET, key)]);
  const sent: string[] = [];
  const send = (async (url: string) => {
    sent.push(url);
    return url.endsWith("/installation") ? Response.json({ id: 9 }) : Response.json({ token: "ghs_viaTheDoor", expires_at: new Date(Date.now() + 3600_000).toISOString() });
  }) as typeof fetch;
  const used: string[] = [];
  const rules = { githubRepo: ({ token }: { token: string }) => (used.push(token), { read: async () => ({ files: {}, at: "abc" }), write: async () => ({ at: "abc" }) }) };
  const env = { ...ENV, LINES_RULES_REPO: "ana/lines", LINES_RULES_BRANCH: "main" };
  const o = { env, auth: () => made.auth as unknown as Auth, pool: () => made.pool as never, send };
  const routes = hostedRoutes(rules as never, o);
  const dana = browser(o);
  await dana.enter("dana@example.com", (await dana.code("dana@example.com")).code!);
  const before = sent.length;
  const r = await routes.find((x) => x.method === "GET" && x.path === RULES)!.handler(dana.ask(RULES));
  assert.equal(r.status, 200);
  assert.deepEqual(used, ["ghs_viaTheDoor"]);
  assert.deepEqual(sent.slice(before), ["https://api.github.com/repos/ana/lines/installation", "https://api.github.com/app/installations/9/access_tokens"]);
  forgetAppTokens();
});

test("one whose account waits can neither link GitHub nor unlink it", async () => {
  const b = browser();
  await b.enter("new@example.com", (await b.code("new@example.com", { create: true })).code!, { name: "New Person" });
  assert.equal((await b.account())?.role, "waiting");
  const link = await b.link();
  const unlink = await b.unlink();
  assert.deepEqual([link.r.status, link.body.why, unlink.r.status, unlink.body["why"]], [403, "Your account waits for the owner's yes.", 403, "Your account waits for the owner's yes."]);
  assert.equal(link.back, null);
  assert.equal((await rows("lines_account")).filter((a) => a["providerId"] === "github").length, 0);
});

// Privacy, by the orchestrator's call, Dec 16, so Nate's own privacy words for his copy stand.

test("no one's picture is kept: not GitHub's, not Google's, at sign-in or after", async () => {
  gitHub.says = { ...gitHub.says, login: "ana", id: 7, avatar: "https://avatars.githubusercontent.com/u/7?v=4" };
  const ana = browser();
  await ana.github();
  await browser().github();
  google = { ...google, picture: "https://lh3.googleusercontent.com/a/made-up" };
  const gale = browser();
  await gale.google(true);
  await browser().google();
  const users = await rows("lines_user");
  assert.equal(users.length, 2);
  assert.deepEqual(users.map((u) => u["image"]), [null, null]);
  assert.doesNotMatch(JSON.stringify(users), /avatars\.githubusercontent|googleusercontent/);
});

test("Google's ID token is never kept: not when the account is made, nor when it signs in again", async () => {
  const b = browser();
  await b.google(true);
  const [made1] = (await rows("lines_account")).filter((a) => a["providerId"] === "google");
  assert.equal(made1!["idToken"], null);
  await browser().google();
  const after = (await rows("lines_account")).filter((a) => a["providerId"] === "google");
  assert.deepEqual(after.map((a) => a["idToken"]), [null]);
  // Nothing of what it held is anywhere in the account rows: the name, the address, or Google's number.
  assert.doesNotMatch(JSON.stringify(await rows("lines_account")), /Gale G|gale@example\.com|eyJ/);
  // And it still signs in.
  assert.ok(await b.account());
});

test("while a code waits, its row names no address: only a keyed hash, and the code still works", async () => {
  const b = browser();
  const { code } = await b.code("dana@example.com");
  const waiting = await rows("lines_verification");
  assert.equal(waiting.length, 1);
  assert.doesNotMatch(JSON.stringify(waiting), /dana|example\.com|sign-in-otp/);
  // Not the plain hash either, which anyone with a list of addresses could match.
  const { createHash } = await import("node:crypto");
  assert.notEqual(waiting[0]!["identifier"], createHash("sha256").update("sign-in-otp-dana@example.com").digest("base64url"));
  assert.equal((await b.enter("dana@example.com", code!)).r.status, 200);
});
