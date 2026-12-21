// The deployed app, shown: `eve build`, run here as production would, and every route in it tried as a stranger would.
// Each value is made up, no env file is read, and every call beyond this machine is written down and stopped.
//
//   node agents/brief/scripts/prove-deploy.mjs
import { execSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { closeSync, cpSync, openSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { checkDeploy, DOORS, OPEN, STRANGER, visitorWho } from "./check-deploy.mjs";
import { agentDir, check, finish, freePort, reached, seedCatalog, tried, wait, watcher, work } from "./harness.mjs";
import { postgresHere } from "./postgres-here.mjs";
import { proveKeys } from "./prove-keys.mjs";
import { proveReads } from "./prove-reads.mjs";

const SITE = "https://a-listed-site.example";
/** Every press that adds a way in or removes one, Phase K. */
const WAY_PRESSES = [{ do: "add", way: "github" }, { do: "add", way: "google" }, { do: "code", email: "made-up@example.com" }, { do: "enter", email: "made-up@example.com", code: "000000" }, ...["github", "google", "email"].map((way) => ({ do: "remove", way }))];
/** Nothing of this machine's own but what a program needs to start. */
const plain = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(path|systemroot|temp|tmp|tmpdir|home|userprofile|comspec|pathext|appdata|localappdata|programdata|lang)$/i.test(name)));

seedCatalog(agentDir);
execSync("pnpm exec eve build", { cwd: agentDir, env: { ...plain, LINES_ZONE: "" }, stdio: ["ignore", "ignore", "inherit"], timeout: 300_000 });
// Run from a folder of its own, so it finds no file of this checkout's.
const built = join(work, "built");
cpSync(join(agentDir, ".output"), built, { recursive: true });

const routes = new Set();
for (const file of readdirSync(join(built, "server"), { recursive: true, encoding: "utf8" })) {
  if (file.endsWith(".mjs")) for (const [, route] of readFileSync(join(built, "server", file), "utf8").matchAll(/\broute: "(\/[^"]*)"/g)) routes.add(route);
}
const fits = (route, path) => new RegExp(`^${route.replace(/[.]/g, "\\.").replace(/:[A-Za-z]+/g, "[^/]+")}$`).test(path);
// A door that fits two routes counts for the one that names it most closely.
const closest = (path) => [...routes].filter((route) => fits(route, path)).toSorted((a, b) => a.split(":").length - b.split(":").length)[0];
const doors = new Set([...DOORS.map((d) => d.path.split("?")[0]), ...OPEN].map(closest));
const untried = [...routes].filter((route) => !doors.has(route));
check("Every route in the build is tried", routes.size > 10 && untried.length === 0, untried.length > 0 ? `not tried: ${untried.join(", ")}` : `${routes.size} routes`);

async function asProduction(name, extra, run, start = [join(built, "server", "index.mjs")]) {
  const port = await freePort();
  const watch = join(work, `${name}.txt`);
  const base = `http://127.0.0.1:${port}`;
  const env = { ...plain, NODE_ENV: "production", VERCEL_ENV: "production", PORT: String(port), HOST: "127.0.0.1", NODE_OPTIONS: watcher, WATCH_FILE: watch, SLACK_BOT_TOKEN: "made-up-bot-token", SLACK_SIGNING_SECRET: "made-up-signing-secret", GITHUB_SANDBOX_TOKEN: "made-up-github-token", LINES_BRIEF_CHANNEL: "C0MADEUP01", LINES_REPO: "made-up/sandbox", LINES_OWNER: "slack:T0MADEUP:U0OWNER", ...extra, ...(extra.BETTER_AUTH_SECRET ? { BETTER_AUTH_URL: base } : {}) };
  // What it writes, kept beside the watcher's, so a proof can look in it for what must not be there.
  const said = join(work, `${name}.log`);
  const log = openSync(said, "a");
  const app = spawn(process.execPath, start, { cwd: built, env, stdio: ["ignore", log, log] });
  try {
    for (const end = Date.now() + 60_000; ; await wait(250)) {
      if ((await fetch(`${base}/eve/v1/health`).catch(() => null)) !== null) break;
      if (Date.now() > end || app.exitCode !== null) throw new Error("the built app did not start");
    }
    await run(base, () => reached(watch), () => tried(watch), () => readFileSync(said, "utf8"));
  } finally {
    app.kill();
    closeSync(log);
  }
}

const stranger = (results, where = "") => {
  const open = results.filter((r) => !r.ok);
  check(`A stranger is refused at every door${where}`, results.length === DOORS.length + 1 && open.length === 0, open.map((r) => `${r.name}: HTTP ${r.status}`).join(", ") || `${DOORS.length} doors`);
};

// What a person's agent meets before it has signed in, G2, and Slack's own signed first question, which must be answered whatever
// the sign-in's settings are. eve fixes its paths at the build and the address is read at the start, so one build is asked twice:
// with no address, and with one.
const WHERE = "/.well-known/oauth-protected-resource/eve/v1/mcp";
const SERVER = "/.well-known/oauth-authorization-server/eve/v1/lines/auth";
async function agentAsks(base) {
  const list = await fetch(`${base}/eve/v1/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  const hello = JSON.stringify({ type: "url_verification", challenge: "a-challenge" });
  const now = String(Math.floor(Date.now() / 1000));
  const slack = await fetch(`${base}/eve/v1/slack`, { method: "POST", headers: { "content-type": "application/json", "x-slack-request-timestamp": now, "x-slack-signature": `v0=${createHmac("sha256", "made-up-signing-secret").update(`v0:${now}:${hello}`).digest("hex")}` }, body: hello });
  const read = async (path) => {
    const r = await fetch(`${base}${path}`);
    return { status: r.status, said: r.status === 200 ? await r.json() : null };
  };
  return { list: list.status, told: list.headers.get("www-authenticate") ?? "", where: await read(WHERE), server: await read(SERVER), slack: `${slack.status} ${await slack.text()}` };
}

await asProduction("as-it-ships", { LINES_TRY_KEY: "made-up", LINES_TRY_SALT: "made-up" }, async (base, out) => {
  stranger(await checkDeploy(base));
  const agent = await agentAsks(base);
  check("With no address set, an agent is refused, and told of nowhere to sign in", agent.list === 401 && agent.where.status === 404 && agent.server.status === 404 && !agent.told.includes("resource_metadata"), `HTTP ${agent.list}, ${agent.where.status}, ${agent.server.status}`);
  check("and Slack is answered", agent.slack.startsWith("200") && agent.slack.includes("a-challenge"), agent.slack);
  // Off means off, for a visitor on the app's own page too, with a key and all the rest set.
  const tries = [];
  for (const origin of [base, STRANGER, null]) tries.push((await fetch(`${base}/eve/v1/try`, { method: "POST", headers: { "content-type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify({ title: "Made up", body: "" }) })).status);
  check("With LINES_TRY unset, no visitor can start a try", tries.join() === "404,404,404", tries.join(" "));
  const page = await (await fetch(base)).text();
  check("The page anyone may read holds no value of the app's own", !/made-up|C0MADEUP01|U0OWNER/.test(page));
  check("and nothing left this machine", out().length === 0, out().join(", "));
});

// LINES_SPIKE set by mistake opens nothing, and the Try box is open to the one site it names.
await asProduction("with-a-try", { LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_TRY: "1", LINES_TRY_SALT: "made-up", LINES_TRY_SITES: SITE }, async (base, out) => {
  stranger(await checkDeploy(base, fetch, { tryOn: true }), ", with the Try box on");
  check("A Try box that is on fails the check of one that should be off", (await checkDeploy(base)).filter((r) => !r.ok).map((r) => r.status).join() === "403,403");
  const ask = (origin, method = "OPTIONS") => fetch(`${base}/eve/v1/try`, { method, headers: { origin, "content-type": "application/json", "access-control-request-method": "POST" }, ...(method === "POST" ? { body: "{}" } : {}) });
  const yes = await ask(SITE);
  check("The one listed site is told it may try", yes.status === 204 && yes.headers.get("access-control-allow-origin") === SITE, `HTTP ${yes.status}`);
  const read = await ask(SITE, "POST");
  check("and may read the answer, with how long to wait", read.status === 400 && read.headers.get("access-control-allow-origin") === SITE && read.headers.get("access-control-expose-headers") === "Retry-After", `HTTP ${read.status}`);
  const no = await ask(STRANGER, "POST");
  check("Any other is told nothing", no.status === 403 && ![...no.headers.keys()].some((name) => name.startsWith("access-control")), `HTTP ${no.status}`);
  check("and nothing left this machine", out().length === 0, out().join(", "));
});

const postgres = await postgresHere();
for (const statement of readFileSync(join(agentDir, "tables.sql"), "utf8").replace(/^--.*$/gm, "").split(";")) if (statement.trim() !== "") await postgres.db.query(statement);

// The workbench's sign-in, set up with made-up keys and a database. No one can get past GitHub, which is never reached.
const SIGN_IN = { AI_GATEWAY_API_KEY: "made-up", DATABASE_URL: postgres.url, BETTER_AUTH_SECRET: "made-up-and-longer-than-32-characters", LINES_GITHUB_CLIENT_ID: "made-up-id", LINES_GITHUB_CLIENT_SECRET: "made-up", LINES_ADMINS: "made-up-admin:1234", LINES_RULES_REPO: "made-up/sandbox", LINES_RULES_BRANCH: "main" };
await asProduction("with-sign-in", SIGN_IN, async (base, out, calls) => {
  stranger(await checkDeploy(base));
  const agent = await agentAsks(base);
  check("The same build, with an address: an agent is refused, and told where to sign in, here and nowhere else", agent.list === 401 && agent.told.includes(`resource_metadata="${base}${WHERE}"`) && agent.where.said?.resource === `${base}/eve/v1/mcp` && agent.where.said.authorization_servers.join() === `${base}/eve/v1/lines/auth`, `HTTP ${agent.list}, ${JSON.stringify(agent.where.said)}`);
  check("and the sign-in server there says the same of itself, and takes no stranger's program on its word", agent.server.said?.issuer === `${base}/eve/v1/lines/auth` && agent.server.said.client_id_metadata_document_supported === true && agent.server.said.registration_endpoint === undefined, `HTTP ${agent.server.status}, ${agent.server.said?.issuer}`);
  check("and Slack is answered all the same", agent.slack.startsWith("200") && agent.slack.includes("a-challenge"), agent.slack);
  const at = `${base}/eve/v1/lines`;
  const go = await fetch(`${at}/sign-in`, { redirect: "manual" });
  const to = URL.parse(go.headers.get("location") ?? "");
  check("Signing in goes to GitHub, and nowhere else", go.status === 302 && to?.origin + to?.pathname === "https://github.com/login/oauth/authorize" && to.searchParams.get("client_id") === "made-up-id" && to.searchParams.get("redirect_uri") === `${at}/auth/callback/github`, `HTTP ${go.status}`);
  const own = (part, cookie) => fetch(`${at}/${part}`, { method: "POST", headers: { origin: base, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ do: "off", rule: "made-up" }) });
  check("A press from its own page needs a sign-in", (await own("rules")).status === 401 && (await own("race")).status === 401);
  // A session in the database, for one whose account waits for the owner's yes, and a cookie no secret made. A GitHub sign-in
  // keeps GitHub's own address for the account's number, which reaches no one, and no person's real one.
  await postgres.db.query(`insert into lines_user ("id", "name", "email", "emailVerified", "login", "githubId") values ('u', 'made-up', '5@users.noreply.github.com', true, 'made-up-other', '5')`);
  await postgres.db.query(`insert into lines_session ("id", "expiresAt", "token", "updatedAt", "userId") values ('s', now() + interval '1 hour', 'made-up-token', now(), 'u')`);
  const signedWith = (secret, token) => `lines.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", secret).update(token).digest("base64")}`)}`;
  const named = async (cookie) => (await (await fetch(`${at}/who`, { headers: { cookie } })).json()).handle;
  const forged = signedWith("not-the-secret-and-longer-than-32-characters", "made-up-token");
  check("and a sign-in someone made up is none", (await named(forged)) === null && (await own("rules", forged)).status === 401);
  // A race, pressed every way a page can: by a visitor, by a cookie no secret made, and by someone GitHub knows whose
  // account waits.
  const offList = signedWith(SIGN_IN.BETTER_AUTH_SECRET, "made-up-token");
  const press = (cookie, body, from = base) => fetch(`${at}/race`, { method: "POST", headers: { origin: from, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ rule: "type", models: ["made-up/model-1"], from: "issues", ...body }) });
  const pressed = [];
  for (const cookie of ["", forged, offList]) {
    for (const body of [{ do: "plan" }, { do: "run", capUsd: 0.01, estimateUsd: 25 }, { do: "run", capUsd: 25, estimateUsd: 25, typed: "yes" }, { do: "sign", race: "00000000-0000-4000-8000-000000000000", model: "made-up/model-1", typed: "type" }]) pressed.push((await press(cookie, body)).status);
    pressed.push((await fetch(`${at}/race`, { headers: cookie ? { cookie } : {} })).status);
  }
  const begun = async () => (await postgres.db.query("select id from lines_races")).rows.length;
  check("A visitor, a made-up sign-in, and an account that waits start no race and see none", pressed.length === 15 && pressed.slice(0, 10).every((status) => status === 401) && pressed.slice(10).every((status) => status === 403) && (await begun()) === 0 && (await named(offList)) === "made-up-other", pressed.join(" "));
  const people = [(await fetch(`${at}/people`, { headers: { cookie: offList } })).status, (await fetch(`${at}/people`, { method: "POST", headers: { origin: base, "content-type": "application/json", cookie: offList }, body: JSON.stringify({ do: "admin", id: "u" }) })).status];
  const { rows: still } = await postgres.db.query("select role from lines_user where id = 'u'");
  check("and it cannot say yes to itself, or see who else has an account", people.join() === "403,403" && still[0]?.role == null, people.join(" "));
  // A way in, added or removed by a person's own press, Phase K, and the App's key, the owner's alone, C6: a visitor and a made-up
  // sign-in are asked to sign in, and an account that waits gets no further: "Your account waits for the owner's yes."
  const pressAt = (part, cookie, body = {}) => fetch(`${at}/${part}`, { method: "POST", headers: { origin: base, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const keyAsked = async () => (await postgres.db.query("select id from lines_app")).rows.length;
  const theirOwn = [];
  for (const cookie of ["", forged, offList]) {
    for (const body of WAY_PRESSES) theirOwn.push((await pressAt("ways", cookie, body)).status);
    theirOwn.push((await fetch(`${at}/app-key`, { headers: cookie ? { cookie } : {} })).status, (await pressAt("app-key", cookie, { do: "own-tokens-only", on: true })).status);
  }
  const each = WAY_PRESSES.length + 2;
  const waysKept = async () => (await postgres.db.query("select id from lines_account")).rows.length;
  check("A way in added or removed, and the App's key: none for a visitor, a made-up sign-in, or an account that waits", theirOwn.join() === [401, 401, 403].flatMap((status) => Array(each).fill(status)).join() && (await keyAsked()) === 0 && (await waysKept()) === 0, theirOwn.join(" "));
  const looks = [];
  for (const cookie of ["", forged, offList]) looks.push((await fetch(`${at}/ways`, { headers: cookie ? { cookie } : {} })).status);
  check("and no ways in are shown to any of the three", looks.join() === "401,401,403", looks.join(" "));
  // The chat, asked the same three ways.
  const chats = async () => (await postgres.db.query("select seq from lines_chats")).rows.length;
  const ask = (cookie, from = base) => fetch(`${at}/chat`, { method: "POST", headers: { origin: from, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ turns: [{ by: "person", text: "made up" }], draft: null }) });
  const turnedAway = [];
  for (const cookie of ["", forged, offList]) turnedAway.push((await ask(cookie)).status, (await fetch(`${at}/chat`, { headers: cookie ? { cookie } : {} })).status);
  check("A visitor, a made-up sign-in, and an account that waits start no chat", turnedAway.join() === "401,401,401,401,403,403" && (await chats()) === 0, turnedAway.join(" "));
  const who = await (await fetch(`${at}/who`)).text();
  // Set up, no one's handle, and which ways in are on, as three yes-or-no answers. Anything more fails it.
  check("It tells no one who the admins are", visitorWho(who) && JSON.parse(who).setUp === true, who);
  check("and nothing left this machine", out().length === 0, out().join(", "));
  // A sign-in begun here, with a made-up code brought back: it asks GitHub alone, and the watcher stops it there.
  const cookie = go.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
  const back = await fetch(`${at}/auth/callback/github?code=made-up&state=${encodeURIComponent(to.searchParams.get("state"))}`, { redirect: "manual", headers: { cookie } });
  const { rows } = await postgres.db.query("select id from lines_user where id <> 'u'");
  check("A sign-in begun here asks GitHub, and no one else, and lets no one in", [302, 502].includes(back.status) && rows.length === 0 && out().join() === "github.com", `HTTP ${back.status}, ${out().join(", ")}`);
  // And one who is on the list is let in, so the refusals above are the list's, and not a door that opens for no one.
  await postgres.db.query(`insert into lines_user ("id", "name", "email", "emailVerified", "login", "githubId") values ('a', 'made-up', '1234@users.noreply.github.com', true, 'made-up-admin', '1234')`);
  await postgres.db.query(`insert into lines_session ("id", "expiresAt", "token", "updatedAt", "userId") values ('t', now() + interval '1 hour', 'made-up-token-2', now(), 'a'), ('old', now() - interval '1 hour', 'made-up-token-3', now(), 'a')`);
  const admin = signedWith(SIGN_IN.BETTER_AUTH_SECRET, "made-up-token-2");
  const seen = await (await fetch(`${at}/race`, { headers: { cookie: admin } })).json();
  check("An admin who is signed in may race, up to 5 cents before a typed yes", (await named(admin)) === "made-up-admin" && seen.can === true && seen.capUsd === 0.05, JSON.stringify({ can: seen.can, capUsd: seen.capUsd }));
  const over = await press(admin, { do: "run", capUsd: 0.06, estimateUsd: 0.06 });
  const said = await over.json();
  check("and past it nothing runs without one", over.status === 409 && said.needsYes === true && (await begun()) === 0, `HTTP ${over.status}`);
  check("nor from another site's page, nor once the session is over", (await press(admin, { do: "run", capUsd: 0.01, estimateUsd: 1 }, STRANGER)).status === 403 && (await named(signedWith(SIGN_IN.BETTER_AUTH_SECRET, "made-up-token-3"))) === null && (await begun()) === 0);
  const chat = await (await fetch(`${at}/chat`, { headers: { cookie: admin } })).json();
  check("An admin who is signed in may chat, up to 5 cents an ask", chat.can === true && chat.askCapUsd === 0.05 && chat.todayUsd === 0, JSON.stringify(chat));
  check("and not from another site's page", (await ask(admin, STRANGER)).status === 403 && (await chats()) === 0);
  const keyed = [(await fetch(`${at}/app-key`, { headers: { cookie: admin } })).status, (await pressAt("app-key", admin, { do: "own-tokens-only", on: true })).status];
  check("The App's key is the owner's alone: an admin is refused it", keyed.join() === "403,403" && (await keyAsked()) === 0, keyed.join(" "));
  const before = calls().length;
  const answer = await ask(admin);
  const went = calls().slice(before);
  check("An ask goes to the Gateway, and to GitHub for the rules, and nowhere else", answer.status === 502 && went.includes("ai-gateway.vercel.sh") && went.every((host) => ["api.github.com", "ai-gateway.vercel.sh"].includes(host)) && (await chats()) === 1, `HTTP ${answer.status}, ${[...new Set(went)].join(", ")}`);
  let last = 0;
  for (let i = 0; i < 12; i += 1) last = (await fetch(`${at}/sign-in`, { redirect: "manual" })).status;
  check("Too many tries are turned away", last === 429, `HTTP ${last}`);
});

// The email way on, with a made-up Resend key, so the codes' doors are tried with it open. Its sends are stopped by the
// watcher. An address with an account and one with none get the same answer, so no one can learn who has one here: C4.
await asProduction("with-email", { ...SIGN_IN, RESEND_API_KEY: "made-up", LINES_EMAIL_FROM: "sign-in@made-up.example" }, async (base, out) => {
  stranger(await checkDeploy(base), ", with the email way on");
  const at = `${base}/eve/v1/lines`;
  const who = await (await fetch(`${at}/who`)).text();
  check("The email way is on, and a visitor still learns no one's name", visitorWho(who) && JSON.parse(who).ways.email === true, who);
  const post = (part, body) => fetch(`${at}/${part}`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify(body) });
  const seen = async (r) => ({ status: r.status, text: await r.text(), cookies: r.headers.getSetCookie().map((one) => one.split("=")[0]).toSorted().join() });
  const sessions = async () => (await postgres.db.query("select id from lines_session")).rows.length;
  const before = await sessions();
  // made-up@example.com has an account, one made by a code, with no GitHub. made-up-nobody@example.com has none.
  await postgres.db.query(`insert into lines_user ("id", "name", "email", "emailVerified") values ('e', 'made-up', 'made-up@example.com', true)`);
  const [known, unknown] = [await seen(await post("sign-in/code", { email: "made-up@example.com" })), await seen(await post("sign-in/code", { email: "made-up-nobody@example.com" }))];
  check("A code asked for an address with an account, and for one with none: the same answer", known.status === 200 && JSON.stringify(known) === JSON.stringify(unknown), `${known.status} ${known.text} | ${unknown.status} ${unknown.text}`);
  const [wrongKnown, wrongUnknown] = [await seen(await post("sign-in/enter", { email: "made-up@example.com", code: "000000" })), await seen(await post("sign-in/enter", { email: "made-up-nobody@example.com", code: "000000" }))];
  check("A wrong code for each: the same answer, and no one is let in", wrongKnown.status === 400 && JSON.stringify(wrongKnown) === JSON.stringify(wrongUnknown) && (await sessions()) === before, `${wrongKnown.status} ${wrongKnown.text} | ${wrongUnknown.status} ${wrongUnknown.text}`);
  // The same at the ways in, Phase K. A visitor hears one thing of both. So does one signed in, when they ask for a code: that the
  // address is another's is said only once its own code is typed, by the one it was sent to. The limits are counted from nothing here.
  await postgres.db.query("delete from lines_rate_limit");
  await postgres.db.query("delete from lines_codes");
  const signedIn = `lines.session_token=${encodeURIComponent(`made-up-token-2.${createHmac("sha256", SIGN_IN.BETTER_AUTH_SECRET).update("made-up-token-2").digest("base64")}`)}`;
  const way = async (email, cookie) => await seen(await fetch(`${at}/ways`, { method: "POST", headers: { origin: base, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ do: "code", email }) }));
  const [strangers, theirs] = [[], []];
  for (const email of ["made-up@example.com", "made-up-nobody@example.com"]) {
    strangers.push(await way(email));
    theirs.push(await way(email, signedIn));
  }
  check("A code to add an address: a visitor hears the same of one with an account and one with none, and so does one signed in", strangers[0].status === 401 && theirs[0].status === 200 && [strangers, theirs].every(([a, b]) => JSON.stringify(a) === JSON.stringify(b)), [...strangers, ...theirs].map((one) => `${one.status} ${one.text}`).join(" | "));
  check("and nothing but Resend was asked for", out().every((host) => host === "api.resend.com"), out().join(", ") || "nothing");
});

// Phase J: an application with a key, beside one that signed in.
await proveKeys(asProduction, SIGN_IN);

// One that only reads, beside one that may ask: Nate's Pick 2 of Dec 20.
await proveReads(asProduction, SIGN_IN);

// With Vercel's Skew Protection on, an old deployment could let back in someone taken off the list. So no one signs in.
await asProduction("skewed", { ...SIGN_IN, VERCEL_SKEW_PROTECTION_ENABLED: "1" }, async (base) => {
  check("With Skew Protection on, no one signs in", (await fetch(`${base}/eve/v1/lines/sign-in`, { redirect: "manual" })).status === 404);
});

// The same app, built as Vercel builds it, its one function run here, with a Postgres that is not Neon's, over a real
// socket. eve's own health page needs a real deploy, so it is not asked here. A visitor's try is counted first,
// and the watcher stops what comes after: the model's call.
execSync("pnpm exec eve build", { cwd: agentDir, env: { ...plain, VERCEL: "1", LINES_ZONE: "" }, stdio: ["ignore", "ignore", "inherit"], timeout: 300_000 });
const output = join(agentDir, ".vercel", "output");
const onVercel = join(work, "on-vercel");
cpSync(join(output, "functions", "__server.func"), onVercel, { recursive: true });
const serve = join(work, "serve.mjs");
writeFileSync(serve, `import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
const { default: app } = await import(pathToFileURL(process.argv[2]).href);
createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
  const answer = await app.fetch(new Request(\`http://\${req.headers.host}\${req.url}\`, { method: req.method, headers: req.headers, body }));
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.end(Buffer.from(await answer.arrayBuffer()));
}).listen(Number(process.env.PORT), "127.0.0.1");
`);
await asProduction("on-vercel", { VERCEL: "1", VERCEL_DEPLOYMENT_ID: "dpl_madeup", DATABASE_URL: postgres.url, LINES_TRY: "1", LINES_TRY_SALT: "made-up", LINES_TRY_KEY: "made-up" }, async (base, out) => {
  const tries = [];
  for (let i = 0; i < 3; i += 1) tries.push((await fetch(`${base}/eve/v1/try`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "Made up", body: "" }) })).status);
  const { rows } = await postgres.db.query("SELECT n FROM lines_tries");
  check("Vercel's build reaches any Postgres by the standard driver, and keeps what it counts", rows.length === 1 && rows[0].n === 3 && postgres.opened() >= 1, `${rows[0]?.n ?? 0} of 3 tries counted, over ${postgres.opened()} connections`);
  check("and nothing but the Gateway is asked for", out().every((host) => host === "ai-gateway.vercel.sh"), out().join(", "));
}, [serve, join(onVercel, "index.mjs")]);
await postgres.close();

finish();
