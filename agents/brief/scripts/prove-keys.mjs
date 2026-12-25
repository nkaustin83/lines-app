// Phase J, shown on the built app, for scripts/prove-deploy.mjs: an application with a key, from its person's press to its end, at
// the address for a key, beside one that signed in at /eve/v1/mcp. What no live site can show. Everyone and every value is made up,
// the AI Gateway is a stand-in in the app's own process, and no model is called.
import { spawn } from "node:child_process";
import { createHash, createHmac, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { symmetricEncrypt } from "better-auth/crypto";

import { agentDir, check, tried, wait, watcher, work } from "./harness.mjs";
import { postgresHere } from "./postgres-here.mjs";

export const MCP = "/eve/v1/mcp";
export const KEYED = "/eve/v1/mcp-key";
export const CLIENT = "https://client.example/agent.json";
const WORD = "xyzzy";
const statements = readFileSync(join(agentDir, "tables.sql"), "utf8").replace(/^--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
/** The tables of this phase, and what Phase K adds for a way in, which a database from before them does not have. */
const NEW = /"lines_(api_key|keys_ended|ask_minutes|asks|asks_since|account_email|account_one_email)"|alter table "lines_account"/;

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
/** An access token as Lines' sign-in server makes one, for the made-up agent of person a. */
export function tokenFor(base, { at = MCP, azp = CLIENT, scope = "lines.ask offline_access" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const said = [{ alg: "EdDSA", kid: "k1" }, { iss: `${base}/eve/v1/lines/auth`, aud: `${base}${at}`, sub: "a", azp, scope, iat: now, exp: now + 3600 }].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".");
  return `${said}.${sign(null, Buffer.from(said), privateKey).toString("base64url")}`;
}

/** A database with an admin, a, whose agent signed in, and a member, m. With a secret, its signing key is one the app can sign with. */
export async function peopled(secret, skip = () => false) {
  const postgres = await postgresHere();
  const q = (sql, values) => postgres.db.query(sql, values);
  for (const statement of statements) if (!skip(statement)) await q(statement);
  await q(`insert into lines_user ("id", "name", "email", "emailVerified", "login", "githubId", "role") values ('a', 'Made Up', '1234@users.noreply.github.com', true, 'made-up-admin', '1234', null), ('m', 'Made Up Member', '77@users.noreply.github.com', true, 'made-up-member', '77', 'member')`);
  await q(`insert into lines_session ("id", "expiresAt", "token", "updatedAt", "userId") values ('sa', now() + interval '1 hour', 'made-up-a', now(), 'a'), ('sm', now() + interval '1 hour', 'made-up-m', now(), 'm')`);
  await q(`insert into lines_jwks ("id", "publicKey", "privateKey", "createdAt", "alg", "crv") values ('k1', $1, $2, now(), 'EdDSA', 'Ed25519')`, [JSON.stringify(publicKey.export({ format: "jwk" })), JSON.stringify(await symmetricEncrypt({ key: secret, data: JSON.stringify(privateKey.export({ format: "jwk" })) }))]);
  await q(`insert into lines_oauth_client ("id", "clientId", "name", "redirectUris", "tokenEndpointAuthMethod", "grantTypes", "scopes") values ('c', $1, 'A made-up agent', '[]', 'none', '["authorization_code", "refresh_token"]', '["lines.ask", "offline_access"]')`, [CLIENT]);
  await q(`insert into lines_oauth_consent ("id", "clientId", "userId", "scopes", "createdAt", "updatedAt") values ('y', $1, 'a', '["lines.ask"]', now(), now())`, [CLIENT]);
  return { ...postgres, q, rows: async (sql) => (await q(sql)).rows };
}

/** One answer, whole, as it comes over the wire: the status line, each header as it was sent, and the body. */
export function whole(base, method, path, { bearer, body, protocol = true } = {}) {
  const data = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((ok, fail) => {
    const { hostname, port } = new URL(base);
    const headers = { ...(data ? { "content-type": "application/json", accept: "application/json, text/event-stream", ...(protocol ? { "mcp-protocol-version": "2025-11-25" } : {}), "content-length": Buffer.byteLength(data) } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) };
    const request = http.request({ hostname, port, method, path, agent: false, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk)).on("end", () => {
        const sent = [];
        for (let i = 0; i < response.rawHeaders.length; i += 2) sent.push(`${response.rawHeaders[i]}: ${/^date$/i.test(response.rawHeaders[i]) ? "<the time>" : response.rawHeaders[i + 1]}`);
        const text = Buffer.concat(chunks).toString("utf8");
        const told = /^data: (.*)$/m.exec(text)?.[1];
        ok({ status: response.statusCode, text, told: told ? JSON.parse(told) : null, lines: [`HTTP/${response.httpVersion} ${response.statusCode} ${response.statusMessage}`, ...sent, "", ...text.split("\n")].map((line) => line.replaceAll(base, "<base>")) });
      });
    });
    request.on("error", fail);
    request.end(data);
  });
}
export const call = (method, params = {}) => ({ jsonrpc: "2.0", id: 1, method, params });
export const LIST = call("tools/list");
const HELLO = call("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "probe", version: "1" } });
export const tool = (name, args) => call("tools/call", { name, arguments: args });
const ask = (rule, title = `The app crashes, ${WORD}`) => tool("ask", { rule, title, body: `Made up, ${WORD}.` });

/**
 * Each answer at /eve/v1/mcp as the build before this phase gave it: test/mcp-as-it-was.json, written down from 350a3a1 on Dec 19,
 * but for what the ask tool says of the rules, which is the owner's own. A newer eve or Better Auth may change it on purpose: then
 * look at what changed, and write that file again.
 */
async function asItWas(base, token) {
  const was = JSON.parse(readFileSync(join(agentDir, "test", "mcp-as-it-was.json"), "utf8"));
  const WHERE = `/.well-known/oauth-protected-resource${MCP}`;
  const now = {
    "stranger: tools/list": ["POST", MCP, { body: LIST }],
    "stranger: initialize": ["POST", MCP, { body: HELLO }],
    "stranger: GET": ["GET", MCP],
    "stranger: DELETE": ["DELETE", MCP],
    "a bad token": ["POST", MCP, { bearer: "made-up", body: LIST }],
    "sign-in document: GET": ["GET", WHERE],
    "sign-in document: HEAD": ["HEAD", WHERE],
    "sign-in document: OPTIONS": ["OPTIONS", WHERE],
    "sign-in server's document": ["GET", "/.well-known/oauth-authorization-server/eve/v1/lines/auth"],
    "signed in: initialize": ["POST", MCP, { bearer: token, body: HELLO }],
    "signed in: tools/list": ["POST", MCP, { bearer: token, body: LIST }],
    "signed in: apply": ["POST", MCP, { bearer: token, body: tool("apply", { ticketId: "t", option: "bug" }) }],
    "signed in: decide_issue": ["POST", MCP, { bearer: token, body: tool("decide_issue", { subject: "made-up/repo#1", title: "x", body: "" }) }],
  };
  const differ = [];
  for (const [name, of] of Object.entries(was)) {
    if (now[name] === undefined) {
      differ.push(`${name} is not asked`);
      continue;
    }
    const got = (await whole(base, ...now[name])).lines.join("\n").replace(/"name":"ask","description":"(?:[^"\\]|\\.)*"/, '"name":"ask","description":"<ask>"');
    if (got !== of.join("\n")) differ.push(name);
  }
  return { asked: Object.keys(was).length, differ, letIn: was["signed in: tools/list"][0].includes(" 200 ") };
}

/** The very script a person is given, scripts/ask-with-a-key.mjs, with no one at it: what it says, and how it ended. */
function script(base, key, ...asked) {
  return new Promise((ok) => {
    const run = spawn(process.execPath, [join(agentDir, "scripts", "ask-with-a-key.mjs"), ...asked], { env: { ...process.env, NODE_OPTIONS: "", LINES_ADDRESS: `${base}${KEYED}`, LINES_KEY: key } });
    let said = "";
    for (const from of [run.stdout, run.stderr]) from.on("data", (chunk) => (said += chunk));
    run.on("exit", (code) => ok({ code, said }));
  });
}

export async function proveKeys(asProduction, signIn) {
  const gateway = join(work, "keys-gateway.txt");
  const mail = join(work, "keys-mail.txt");
  const ways = { LINES_GOOGLE_CLIENT_ID: "made-up-google-id", LINES_GOOGLE_CLIENT_SECRET: "made-up", RESEND_API_KEY: "made-up", LINES_EMAIL_FROM: "sign-in@made-up.example", STAND_IN_MAIL: mail };
  const settings = { ...signIn, ...ways, NODE_OPTIONS: `--import ${pathToFileURL(join(agentDir, "test", "stand-ins.mjs")).href} ${watcher}`, STAND_IN_FILE: gateway, STAND_IN: JSON.stringify({ decides: true, person: { login: "made-up-linked", id: 4242 }, google: { sub: "g-1001", email: "made-up-google@example.com", name: "Made Up" } }) };
  const modelCalls = () => tried(gateway).filter((line) => line.endsWith("/decision-model")).length;
  const cookieOf = (token) => `lines.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", signIn.BETTER_AUTH_SECRET).update(token).digest("base64")}`)}`;
  const press = async (base, who, body) => {
    const response = await fetch(`${base}/eve/v1/lines/agents`, { method: "POST", headers: { origin: base, "content-type": "application/json", cookie: cookieOf(who) }, body: JSON.stringify(body) });
    return { status: response.status, said: await response.json().catch(() => null) };
  };

  const postgres = await peopled(signIn.BETTER_AUTH_SECRET);
  await asProduction("with-a-key", { ...settings, DATABASE_URL: postgres.url }, async (base, out, _, log) => {
    const token = tokenFor(base);
    const at = (path, bearer, body) => whole(base, "POST", path, { bearer, body });
    const asks = () => postgres.rows(`select "way", "connection", "userId", "name", "rule", "outcome", "costUsd" from lines_asks order by "at"`);
    const brief = async () => JSON.stringify(await postgres.rows("select (select count(*) from lines_tickets)::int as tickets, (select count(*) from lines_calls)::int as calls, (select count(*) from lines_briefs)::int as briefs"));
    const briefBefore = await brief();

    const was = await asItWas(base, token);
    check("At /eve/v1/mcp every answer is as it was before this phase, to the byte, for a stranger and for an agent that is let in", was.letIn && was.asked === 13 && was.differ.length === 0, was.differ.join("; ") || `${was.asked} answers`);

    const name = "A script, laptop";
    const { status, said: made } = await press(base, "made-up-a", { do: "make-key", name });
    const key = made?.key ?? "";
    check("A person's press makes a key, shown in that one answer", status === 200 && /^lines_[A-Za-z]{64}$/.test(key) && made.first === key.slice(0, 10), `HTTP ${status}`);
    const kept = JSON.stringify(await postgres.rows("select * from lines_api_key"));
    check("What is kept of it is a hash and its first characters", !kept.includes(key.slice(6)) && !kept.includes(key.slice(0, 11)) && kept.includes(key.slice(0, 10)));

    const [byKey, signedIn] = [await at(KEYED, key, LIST), await at(MCP, token, LIST)];
    const toolOf = (got) => got.told?.result?.tools?.find((one) => one.name === "ask");
    check("At the address for a key, ask is the one tool listed, in the same words as at /eve/v1/mcp", byKey.told?.result?.tools?.length === 1 && JSON.stringify(toolOf(byKey)) === JSON.stringify(toolOf(signedIn)), (byKey.told?.result?.tools ?? []).map((one) => one.name).join(", "));
    const rule = /The rules signed and on: ([^,.]+)/.exec(toolOf(byKey)?.description ?? "")?.[1] ?? "";
    const answers = [await at(KEYED, key, ask(rule)), await at(MCP, token, ask(rule))];
    check("and an ask there gets the same answer, to the byte", answers[0].text === answers[1].text && answers[0].told.result.structuredContent?.status !== "not on" && modelCalls() === 2, answers[0].text.replace(/\s+/g, " ").slice(0, 160));
    const none = [await at(KEYED, key, ask(WORD)), await at(MCP, token, ask(WORD))];
    check("An ask of a rule that is not there calls no model, at either", none.every((got) => got.told.result.structuredContent?.status === "not on") && modelCalls() === 2);
    const rows = await asks();
    const row = (way, of, outcome = rows[0]?.outcome, costUsd = 0.000036) => ({ way, connection: way === "key" ? made.id : CLIENT, userId: "a", name: way === "key" ? name : "A made-up agent", rule: of, outcome, costUsd });
    check("Each of the four leaves one row, with the application's own name, its rule and its cost, and no word of what was asked", JSON.stringify(rows) === JSON.stringify([row("key", rule), row("signed-in", rule), row("key", null, "not on", 0), row("signed-in", null, "not on", 0)]) && !JSON.stringify(rows).includes(WORD), JSON.stringify(rows));
    const byScript = [await script(base, key, rule, "The app crashes", "Made up."), await script(base, key, WORD, "x")];
    check("The script a person is given asks with the key, and says what came back", byScript.every(({ code }) => code === 0) && byScript[0].said.includes(`rule: '${rule}'`) && byScript[0].said.includes("costUsd: 0.000036") && byScript[1].said.includes("status: 'not on'") && !byScript.some(({ said }) => said.includes(key)), byScript[0].said.replace(/\s+/g, " ").slice(0, 160));
    const others = [];
    for (const one of ["apply", "decide_issue"]) others.push((await at(KEYED, key, tool(one, {}))).told);
    check("The Brief's own tools are not there for a key", others.every((told) => told?.error !== undefined || told?.result?.isError === true), others.map((told) => told?.error?.message ?? told?.result?.content?.[0]?.text).join(" | "));
    const crossed = [(await at(MCP, key, LIST)).status, (await at(KEYED, token, LIST)).status, (await whole(base, "POST", `${KEYED}?key=${key}`, { body: LIST })).status, (await whole(base, "POST", `${KEYED}?api_key=${key}`, { body: LIST })).status];
    check("A real key is refused at /eve/v1/mcp, and in the address; and an agent's token at the address for a key", crossed.join() === "401,401,401,401", crossed.join(" "));

    // The guard, counted up to its edge in the database rather than by 60 asks, well clear of the minute's end.
    while (new Date().getSeconds() > 50) await wait(500);
    await postgres.q(`update lines_ask_minutes set "n" = 59, "minute" = date_trunc('minute', now())`);
    const before = { calls: modelCalls(), rows: (await asks()).length };
    const run = [];
    // The first one stopped asks for a rule that is not there, so its row shows that the caller's own words are not kept there either.
    for (const asked of [rule, WORD, rule, rule]) run.push((await at(KEYED, key, ask(asked))).told.result.structuredContent);
    const last = (await asks()).slice(before.rows).map((one) => `${one.outcome} ${one.rule}`);
    check("The 60th ask of a minute is answered; the 61st and after reach no model, are told when to ask again, and cost nothing", run[0].status !== "too many asks" && run.slice(1).every((one) => one.status === "too many asks" && /\b60\b.*second/.test(one.why) && one.costUsd === 0) && modelCalls() === before.calls + 1, run[1]?.why);
    check("and of those stopped, the first alone leaves a row, with no name that is no rule", last.length === 2 && last[1] === "stopped null", last.join(", "));
    check("An application that signed in is not stopped", (await at(MCP, token, ask(rule))).told.result.structuredContent.status !== "too many asks");

    const page = await (await fetch(`${base}/eve/v1/lines/agents`, { headers: { cookie: cookieOf("made-up-a") } })).json();
    const shown = (way) => page.applications?.find((one) => one.way === way);
    check("Applications lists both, with what each asked and spent, and when the key was stopped; and the first rule that ask answers", page.rule === rule && shown("key")?.asks === 5 && shown("signed-in")?.asks === 3 && Math.abs(shown("key").spent - 0.000108) < 1e-9 && shown("key").stopped !== null && shown("signed-in").stopped === null && shown("key").last?.rule === rule, JSON.stringify(page).slice(0, 300));

    await postgres.q(`update lines_ask_minutes set "n" = 0`);
    await postgres.q("alter table lines_asks rename to lines_asks_away");
    const unkept = (await at(KEYED, key, ask(rule))).text;
    await postgres.q("alter table lines_asks_away rename to lines_asks");
    check("An answer a model gave goes out, though its row could not be kept, and the log says so", unkept === answers[0].text && log().includes("its row could not be kept"));
    check("The Brief's own tickets, calls and posts are as they were", (await brief()) === briefBefore, briefBefore);

    // Phase K, item 15: a key and an application belong to the account, and not to the way its person came in. Each is made first;
    // then a way is added, by its person's own press, and removed, and both ask after each as they did before.
    const wayPress = (who, body) => fetch(`${base}/eve/v1/lines/ways`, { method: "POST", headers: { origin: base, "content-type": "application/json", cookie: cookieOf(who) }, body: JSON.stringify(body) });
    /** The way added, from the press to the end: by a code read from the email, or by going there and back. Null is all well. */
    const add = async (who, way) => {
      if (way === "email") {
        const email = "made-up-added@example.com";
        const began = await wayPress(who, { do: "code", email });
        if (!began.ok) return `code: HTTP ${began.status} ${await began.text()}`;
        // The email goes after the answer.
        for (let i = 0; i < 40 && tried(mail).length === 0; i += 1) await wait(250);
        const code = /\b\d{6}\b/.exec(JSON.parse(tried(mail).at(-1) ?? "{}").text ?? "")?.[0];
        const entered = await wayPress(who, { do: "enter", email, code });
        return entered.ok ? null : `enter: HTTP ${entered.status} ${await entered.text()}`;
      }
      const began = await wayPress(who, { do: "add", way });
      const to = URL.parse(began.ok ? ((await began.clone().json()).to ?? "") : "");
      if (to === null) return `add: HTTP ${began.status} ${await began.text()}`;
      const cookie = [cookieOf(who), ...began.headers.getSetCookie().map((one) => one.split(";")[0])].join("; ");
      const back = await fetch(`${base}/eve/v1/lines/auth/callback/${way}?code=made-up&state=${encodeURIComponent(to.searchParams.get("state") ?? "")}`, { redirect: "manual", headers: { cookie } });
      return back.status === 302 && back.headers.get("location")?.includes(`added=${way}`) ? null : `back: HTTP ${back.status} ${back.headers.get("location")} ${(await back.text()).slice(0, 200)}`;
    };
    /** Person a's application, signed in from another browser of theirs: its refresh token, kept as Lines keeps one, beside that session. */
    const elsewhere = async (id) => {
      const refresh = randomBytes(24).toString("base64url");
      await postgres.q(`insert into lines_session ("id", "expiresAt", "token", "updatedAt", "userId") values ($1, now() + interval '1 hour', $1, now(), 'a')`, [id]);
      await postgres.q(`insert into lines_oauth_refresh_token ("id", "token", "clientId", "sessionId", "userId", "resources", "expiresAt", "createdAt", "scopes") values ($1, $2, $3, $1, 'a', $4, now() + interval '1 day', now(), '["lines.ask", "offline_access"]')`, [id, createHash("sha256").update(refresh).digest("base64url"), CLIENT, JSON.stringify([`${base}${MCP}`])]);
      // A real Allow links the application to the one address its tokens are for.
      await postgres.q(`insert into lines_oauth_client_resource ("id", "clientId", "resourceId", "createdAt") values ('cr', $1, $2, now()) on conflict do nothing`, [CLIENT, `${base}${MCP}`]);
      return refresh;
    };
    /** A new token by a refresh: what it gave, and whether the new token asks and is answered. */
    const renew = async (refresh) => {
      const fresh = await fetch(`${base}/eve/v1/lines/auth/oauth2/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh ?? "", client_id: CLIENT, resource: `${base}${MCP}` }) });
      const given = await fresh.json().catch(() => ({}));
      const asked = given.access_token === undefined ? null : await at(MCP, given.access_token, ask(rule));
      return { next: given.refresh_token, said: asked?.text === answers[0].text ? "answered" : `HTTP ${fresh.status}, ${given.error_description ?? given.error ?? `then HTTP ${asked?.status}`}` };
    };
    /** Which session the application's one live refresh token is kept against, and whose browser that still signs in. */
    const beside = async (id) => [(await postgres.rows(`select "sessionId" from lines_oauth_refresh_token where "revoked" is null`)).map((one) => one.sessionId).join(), await named(id)];
    const has = async (id) => (await postgres.rows(`select "providerId" from lines_account where "userId" = '${id}' order by "providerId"`)).map((one) => one.providerId).join();
    const callers = async () => JSON.stringify([await postgres.rows(`select * from lines_api_key order by "id"`), await postgres.rows("select * from lines_oauth_consent")].map((all) => all.map(({ lastRequest, updatedAt, ...one }) => one)));
    const named = async (who) => (await (await fetch(`${base}/eve/v1/lines/who`, { headers: { cookie: cookieOf(who) } })).json()).handle;
    await postgres.q(`insert into lines_account ("id", "accountId", "providerId", "userId", "updatedAt") values ('ag', '1234', 'github', 'a', now())`);
    await postgres.q(`insert into lines_user ("id", "name", "email", "emailVerified", "role") values ('e', 'Made Up Code', 'made-up-code@example.com', true, 'member')`);
    await postgres.q(`insert into lines_session ("id", "expiresAt", "token", "updatedAt", "userId") values ('se', now() + interval '1 hour', 'made-up-e', now(), 'e')`);
    const codeKey = (await press(base, "made-up-e", { do: "make-key", name: "One who came by a code" })).said?.key;
    // Person a came by GitHub, and has a key and an application that signed in. Person e came by a code, and has a key.
    for (const [who, id, first, way, of, bearers] of [
      ["made-up-a", "a", "github", "google", "One who came by GitHub", [[KEYED, key], [MCP, token]]],
      ["made-up-a", "a", "github", "email", "One who came by GitHub", [[KEYED, key], [MCP, token]]],
      ["made-up-e", "e", "", "github", "One who came by a code", [[KEYED, codeKey]]],
      ["made-up-e", "e", "", "google", "One who came by a code", [[KEYED, codeKey]]],
    ]) {
      // Each is asked and answered by the model, so it is the person who is read, and not a list that anyone may see.
      const heard = async () => (await Promise.all(bearers.map(([path, bearer]) => at(path, bearer, ask(rule))))).map((got) => (got.status === 200 && got.text === answers[0].text ? "answered" : `HTTP ${got.status}`)).join();
      const [well, as, kept] = [bearers.map(() => "answered").join(), await named(who), await callers()];
      const before = await heard();
      const refresh = id === "a" ? await elsewhere(`other-${way}`) : null;
      const wrong = await add(who, way);
      // While that browser is signed in, the refresh works: so what comes after the remove is the remove's doing.
      const earlier = refresh === null ? null : await renew(refresh);
      const held = refresh === null ? null : await beside(`other-${way}`);
      const added = [await has(id), await heard(), await named(who), (await callers()) === kept];
      const gone = await wayPress(who, { do: "remove", way });
      const removed = [await has(id), await heard(), await named(who), (await callers()) === kept];
      const both = [first, way].filter(Boolean).toSorted().join();
      check(`${of}: ${bearers.length === 2 ? "a key and an application that signed in" : "a key"}, made before ${way} is added, ask after it is added, and after it is removed`, before === well && wrong === null && gone.ok && as !== null && JSON.stringify([added, removed]) === JSON.stringify([[both, well, as, true], [first, well, as, true]]), wrong ?? JSON.stringify({ before, added, remove: gone.status, removed }));
      if (refresh === null) continue;
      // Removing a way ends the person's other sessions. The application signed in by one of those goes on, by its refresh.
      const ended = await beside(`other-${way}`);
      const after = await renew(earlier.next);
      check(`and removing ${way} ends their other browser's sign-in, while the application signed in there gets a new token by its refresh, before and after, and asks`, JSON.stringify([held, ended]) === JSON.stringify([[`other-${way}`, as], ["", null]]) && earlier.said === "answered" && after.said === "answered", JSON.stringify({ before: [...held, earlier.said], after: [...ended, after.said] }));
      await postgres.q("delete from lines_oauth_refresh_token");
    }
    check("and no address or code of those ways is in the app's log", tried(mail).length === 1 && !/made-up-(added|google|code)@/.test(log()) && !log().includes(/\b\d{6}\b/.exec(tried(mail)[0] ?? "")?.[0] ?? "\0"));

    const ended = await press(base, "made-up-a", { do: "end-key", id: made.id });
    const refused = await script(base, key, rule, "x");
    check("Disconnect ends a key at its next call, and the script says where to look", ended.status === 200 && (await at(KEYED, key, LIST)).status === 401 && refused.code !== 0 && refused.said.includes("Lines refused the key. Look for it in Settings, Integrations, Applications.") && !refused.said.includes(key), `HTTP ${ended.status}`);
    const member = (await press(base, "made-up-m", { do: "make-key", name: "A member's" })).said?.key;
    const letIn = async () => (await at(KEYED, member, LIST)).status;
    const is = [await letIn()];
    await postgres.q(`update lines_user set "role" = null where "id" = 'm'`);
    is.push(await letIn());
    await postgres.q(`update lines_user set "role" = 'member' where "id" = 'm'`);
    is.push(await letIn());
    await postgres.q(`delete from lines_user where "id" = 'm'`);
    is.push(await letIn());
    check("A member's key works; set back to waiting, it is refused; let in again, it works; taken off, it is refused", is.join() === "200,401,200,401", is.join(" "));
    // Past its first ten characters, which the page shows, no part of a key may be anywhere the app writes.
    const partOf = (one) => [10, 25, 40, 55].some((i) => log().includes(one.slice(i, i + 15)));
    check("No key, nor a part of one past its first characters, is in the app's log, nor a token, nor a word of what was asked", log().length > 0 && ![key, member, codeKey].some(partOf) && !log().includes(token.slice(-40)) && !log().includes(WORD));
    check("and nothing left this machine", out().length === 0, out().join(", "));
  });
  await postgres.close();

  // A database from before this phase, whose role may make no table: the app cannot make the new ones either.
  const old = await peopled(signIn.BETTER_AUTH_SECRET, (statement) => NEW.test(statement));
  await old.q("create role app");
  await old.q("grant select, insert, update, delete on all tables in schema public to app");
  await old.q("grant usage on all sequences in schema public to app");
  await old.q("revoke create on schema public from public");
  await old.q("set role app");
  await asProduction("without-its-tables", { ...settings, DATABASE_URL: old.url }, async (base) => {
    const token = tokenFor(base);
    const was = await asItWas(base, token);
    check("On a database without the new tables, nor the ways' new column, and none may be made, /eve/v1/mcp answers as it was", was.differ.length === 0, was.differ.join("; "));
    const rule = /The rules signed and on: ([^,.]+)/.exec((await whole(base, "POST", MCP, { bearer: token, body: LIST })).text)?.[1] ?? "";
    const got = await whole(base, "POST", MCP, { bearer: token, body: ask(rule) });
    check("and a signed-in agent is still answered", got.told?.result?.structuredContent?.status !== undefined && got.told.result.isError !== true, got.text.replace(/\s+/g, " ").slice(0, 160));
    // Lines has not looked, so it may not say that the key is no good.
    const unread = await whole(base, "POST", KEYED, { bearer: `lines_${"a".repeat(64)}`, body: LIST });
    const made = await press(base, "made-up-a", { do: "make-key", name: "x" });
    const plainly = unread.status === 503 && /"code":"unread"/.test(unread.text) && unread.lines.some((line) => /^retry-after: 60$/i.test(line)) && !unread.lines.some((line) => /^www-authenticate:/i.test(line));
    check("A key cannot be checked, which is said plainly, and none can be made", plainly && made.status === 503, `${unread.status} ${made.status} ${unread.text.slice(0, 120)}`);
    check("and a person is signed in as before", (await (await fetch(`${base}/eve/v1/lines/who`, { headers: { cookie: cookieOf("made-up-a") } })).json()).handle === "made-up-admin");
  });
  await old.close();
}
