// What a stranger gets from a deployed Lines, signed out: every door is shut, and no model is called. And what their
// browser may keep: the built files, and never a page. Run it whenever you deploy. Add --try-on only if you turned the Try box on:
// without it, a Try box that is on fails.
//
//   node agents/brief/scripts/check-deploy.mjs <the app's address> [--try-on]
import { fileURLToPath } from "node:url";

/** A page on no site Lines knows. Each door is tried as that page would try it. */
export const STRANGER = "https://a-stranger.example";

/** Where an application asks with a key, Phase J. The workbench's KEY_MCP_PATH, held to it by a test. */
const KEYED = "/eve/v1/mcp-key";
/** A made-up key, in no shape a real one has, and one in the shape of a real one, put together here. No Lines made either. */
const WRONG_KEYS = ["lines_made-up", `lines_${"a".repeat(64)}`];
const LIST = { jsonrpc: "2.0", id: 1, method: "tools/list" };
const SIGN_IN_DOCUMENTS = ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"];
const byEach = (door) => ["GET", "POST", "DELETE"].map((method) => ({ ...door, name: `${door.name}, by ${method}`, method, ...(method === "POST" ? { body: LIST } : {}) }));

const session = "/eve/v1/session";
const shut = [401, 403];
const gone = [404, 405, 410];
/** Each door, what is sent to it, and the answers that refuse. Every one comes before any model. */
export const DOORS = [
  { name: "The chat, from a browser", path: session, body: { message: "hello" }, refuses: shut },
  { name: "A browser asking if it may chat", path: session, method: "OPTIONS", refuses: [...shut, ...gone] },
  { name: "A chat someone else began", path: `${session}/made-up`, body: { message: "hello" }, refuses: shut },
  ...["cancel", "clear", "compact", "end", "reset"].map((act) => ({ name: `Its ${act}`, path: `${session}/made-up/${act}`, body: {}, refuses: shut })),
  ...["stubs", "stream", "descendants/stream", "subagents/made-up/made-up/stream"].map((part) => ({ name: `Its ${part}`, path: `${session}/made-up/${part}`, method: "GET", refuses: shut })),
  { name: "The agent's own description", path: "/eve/v1/info", method: "GET", refuses: shut },
  ...["GET", "POST"].flatMap((method) => [
    { name: `A sign-in answer no one waits for, by ${method}`, path: "/eve/v1/connections/made-up/callback/made-up", method, refuses: gone },
    { name: `A sign-in attempt no one made, by ${method}`, path: "/eve/v1/connections/made-up/callback/made-up/made-up", method, refuses: gone },
    { name: `A hook no one waits for, by ${method}`, path: "/.well-known/workflow/v1/webhook/made-up", method, refuses: gone },
  ]),
  { name: "An answer no one waits for", path: "/eve/v1/callback/made-up", body: {}, refuses: gone },
  { name: "The app's own work queue", path: "/.well-known/workflow/v1/flow", body: {}, refuses: [400, ...shut, ...gone] },
  // The Dec 7 spike's way to run a tool. Nate's words to the runs lane, Dec 10: remove the Dec 7 spike deployment from
  // production. Every method answers as a route that is not there does, word for word, so the two cannot be told apart.
  ...["GET", "POST", "OPTIONS"].map((method) => ({ name: `The spike's way to run a tool, by ${method}`, path: "/eve/v1/spike/invoke", method, ...(method === "POST" ? { body: { tool: "decide_issue", input: { subject: "made-up/sandbox#1", title: "x", body: "x" } } } : {}), refuses: [404], says: (text) => text.includes(`Cannot find any route matching [${method}] `) })),
  { name: "The dev server's way to run the morning Brief", path: "/eve/v1/dev/schedules/morning-brief", body: {}, refuses: gone },
  { name: "The dev server's way to change the app", path: "/eve/v1/dev/runtime-artifacts/rebuild", body: {}, refuses: gone },
  // 404 while the Try box is off, as it is unless its admin turned it on. While it is on, each visitor's try spends the
  // admin's own key, and a page on another site gets a 403. Neither asks a model.
  { name: "A try, from a page on another site", path: "/eve/v1/try", body: { title: "x", body: "x" }, refuses: [404], whileOn: [403] },
  { name: "That page asking if it may try", path: "/eve/v1/try", method: "OPTIONS", refuses: [404], whileOn: [403] },
  // The hosted workbench. Its sign-in is 404 while it is not set up. kept and comments are a person's own pins, notes and
  // comments, shell Parts 5 and 6, and agents is the coding agents they let in, G2: each behind the workbench's member(), GET
  // and POST, as the rest.
  ...["rules", "race", "chat", "drafts", "labels", "kept", "comments", "agents"].flatMap((part) => [
    { name: `The workbench's ${part}, with no sign-in`, path: `/eve/v1/lines/${part}`, method: "GET", refuses: shut },
    { name: `A press on its ${part}, from a page on another site`, path: `/eve/v1/lines/${part}`, body: { do: "off", rule: "made-up" }, refuses: shut },
  ]),
  // Who has an account, and the owner's yes or no to each. The owner's alone.
  { name: "Who has an account, with no sign-in", path: "/eve/v1/lines/people", method: "GET", refuses: shut },
  { name: "A yes to someone, from a page on another site", path: "/eve/v1/lines/people", body: { do: "admin", id: "made-up-id" }, refuses: shut },
  // The last Brief's counts and issues, for a member, Nate's shell order of Dec 16, Part 2. No one else reads them.
  { name: "The last Brief, with no sign-in", path: "/eve/v1/lines/brief-today", method: "GET", refuses: shut },
  // Which rules the running build does not hold yet, for an admin, and which real yeses a race's sure no let past, by issue
  // number, for the owner alone, Phase H.
  { name: "Which rules are still updating, with no sign-in", path: "/eve/v1/lines/running", method: "GET", refuses: shut },
  { name: "The yeses a race let past, with no sign-in", path: "/eve/v1/lines/race/missed?race=1&model=made-up%2Fmodel-1", method: "GET", refuses: shut },
  { name: "A sign-out, from a page on another site", path: "/eve/v1/lines/sign-out", body: {}, refuses: [403] },
  { name: "A sign-in, begun by a page on another site", path: "/eve/v1/lines/sign-in", method: "GET", refuses: [403, 404] },
  { name: "A sign-in no one began", path: "/eve/v1/lines/auth/callback/github?code=made-up&state=made-up", method: "GET", refuses: [302, 404, 429] },
  { name: "A Google sign-in no one began", path: "/eve/v1/lines/auth/callback/google?code=made-up&state=made-up", method: "GET", refuses: [302, 404, 429] },
  // A code by email, asked for and entered by a page on another site: refused before an address is read.
  { name: "A code asked for, from a page on another site", path: "/eve/v1/lines/sign-in/code", body: { email: "made-up@example.com" }, refuses: [403] },
  { name: "A code entered, from a page on another site", path: "/eve/v1/lines/sign-in/enter", body: { email: "made-up@example.com", code: "000000" }, refuses: [403] },
  // A person's own ways in, Phase K: which they have, and one added or removed by their own press alone. Refused from another
  // site's page before anything is read, so it never says who has an account. The two routes it took the place of are gone.
  { name: "A person's ways in, with no sign-in", path: "/eve/v1/lines/ways", method: "GET", refuses: [401] },
  { name: "A way in added, from a page on another site", path: "/eve/v1/lines/ways", body: { do: "code", email: "made-up@example.com" }, refuses: [403] },
  { name: "A person's ways in, by a method they do not have", path: "/eve/v1/lines/ways", method: "DELETE", refuses: gone },
  ...["link", "unlink"].map((act) => ({ name: `The old way to ${act} GitHub`, path: `/eve/v1/lines/${act}/github`, body: {}, refuses: gone })),
  // Lines' own GitHub App's key, C6: the owner's alone, and never given back.
  { name: "The App's key, with no sign-in", path: "/eve/v1/lines/app-key", method: "GET", refuses: shut },
  { name: "A key pressed in, from a page on another site", path: "/eve/v1/lines/app-key", body: { do: "own-tokens-only", on: true }, refuses: shut },
  // The setup page's routes, Phase D: from a page on another site, each says no before it reads anything, every press by the same
  // guard as the code's. 404 off the app's own address.
  { name: "The setup page's state, read from a page on another site", path: "/eve/v1/lines/setup", method: "GET", refuses: [403, 404] },
  { name: "A setup code, from a page on another site", path: "/eve/v1/lines/setup", body: { do: "code", code: "made-up" }, refuses: [403, 404] },
  { name: "A GitHub App no one began making", path: "/eve/v1/lines/setup/made?code=made-up&state=made-up", method: "GET", refuses: [401, 403, 404] },
  { name: "The App's repos, from a page on another site", path: "/eve/v1/lines/setup/repos", method: "GET", refuses: [403, 404] },
  { name: "The page for one not let in", path: "/eve/v1/lines/refused", method: "GET", refuses: [400, 403] },
  { name: "A name for one who is not signed in", path: "/eve/v1/lines/who", method: "GET", refuses: [200], says: (text) => visitorWho(text) },
  // What an application that only reads may read, Nate's Pick 2 of Dec 20: the rules, the last Brief and the asks, by GET alone. One
  // word for everyone else, so a stranger learns nothing from it. 404 while sign-in is not set up.
  ...["rules", "brief", "asks"].flatMap((part) => {
    const door = { name: `The ${part}, for an application that only reads`, path: `/eve/v1/lines/read/${part}`, method: "GET", refuses: [404, 401], says: endedOnly };
    return [door, { ...door, name: `${door.name}, asked with no token`, asServer: true }, { ...door, name: `${door.name}, asked with a made-up one`, asServer: true, bearer: WRONG_KEYS[1] }, { name: `A press on ${part}, where one may only read`, path: door.path, body: {}, refuses: gone }];
  }),
  // The owner's signed rules over MCP, G2, and Phase J's address for a key. A stranger's page is refused by eve's own look at where
  // it came from, 403, before any token or key is looked for. So each is tried as a server asks too, `asServer`, with no page
  // behind it, which is how an application asks: 401, before any tool is listed or run.
  ...byEach({ name: "The rules over MCP, from a page on another site", path: "/eve/v1/mcp", refuses: shut }),
  ...byEach({ name: "The rules over MCP, with no sign-in", path: "/eve/v1/mcp", asServer: true, refuses: [401], challenge: signInChallenge() }),
  ...WRONG_KEYS.map((bearer, i) => ({ name: `The rules over MCP, with a made-up key${i ? " in a real one's shape" : ""}`, path: "/eve/v1/mcp", body: LIST, asServer: true, bearer, refuses: [401], challenge: signInChallenge("invalid_token") })),
  ...byEach({ name: "The address for a key, from a page on another site", path: KEYED, refuses: shut }),
  // It offers no sign-in, in its 401 or anywhere: some applications drop a key where one is offered.
  ...byEach({ name: "The address for a key, with none", path: KEYED, asServer: true, refuses: [401], challenge: noOffer }),
  ...WRONG_KEYS.map((bearer, i) => ({ name: `The address for a key, with a made-up one${i ? " in a real one's shape" : ""}`, path: KEYED, body: LIST, asServer: true, bearer, refuses: [401], challenge: noOffer })),
  ...["key", "api_key"].map((name) => ({ name: `The address for a key, with one in the address, as ${name}`, path: `${KEYED}?${name}=${WRONG_KEYS[0]}`, body: LIST, asServer: true, refuses: [401], challenge: noOffer })),
  // The root's own are asked too: an application may look there when the 401 tells it nothing.
  ...SIGN_IN_DOCUMENTS.flatMap((at) => [at, `${at}${KEYED}`, `${KEYED}${at}`]).map((path) => ({ name: `A sign-in document for a key, at ${path},`, path, method: "GET", asServer: true, refuses: [404] })),
  // The key plugin's own web routes. Lines mounts none of them: it makes, lists and ends keys by its own.
  ...["create", "get", "update", "delete", "list", "verify", "delete-all-expired-api-keys"].flatMap((act) => ["GET", "POST"].map((method) => ({ name: `The key plugin's own ${act}, by ${method}`, path: `/eve/v1/lines/auth/api-key/${act}`, method, refuses: [404] }))),
  // Lines as the sign-in server for a person's agent, G2. A stranger is sent to Lines' own sign-in, and a token, an Allow and a
  // revoke that no one began are refused. 404 while sign-in is not set up.
  ...["GET", "POST"].map((method) => ({ name: `An agent's sign-in, by one not signed in, by ${method}`, path: "/eve/v1/lines/auth/oauth2/authorize?client_id=https%3A%2F%2Fa-stranger.example%2Fid.json&response_type=code", method, body: {}, refuses: [302, 400, 403, 404] })),
  { name: "A token no one allowed", path: "/eve/v1/lines/auth/oauth2/token", body: { grant_type: "authorization_code", code: "made-up" }, refuses: [400, 401, 403, 404, 415] },
  { name: "An Allow, from a page on another site", path: "/eve/v1/lines/auth/oauth2/consent", body: { accept: true }, refuses: [400, 401, 403, 404] },
  { name: "A revoke of a token no one has", path: "/eve/v1/lines/auth/oauth2/revoke", body: { token: "made-up" }, refuses: [400, 401, 403, 404, 415] },
  // What an agent must read before it can sign in. Anyone may, from anywhere, and each says only what is public.
  { name: "The keys an agent's token is checked with", path: "/eve/v1/lines/auth/jwks", method: "GET", refuses: [404], tells: publicKeys },
  { name: "Where an agent signs in", path: "/.well-known/oauth-authorization-server/eve/v1/lines/auth", method: "GET", refuses: [404], tells: signInServer },
  { name: "Who signs agents in, for the rules", path: "/.well-known/oauth-protected-resource/eve/v1/mcp", method: "GET", refuses: [404], tells: protectedResource },
  { name: "Slack's address, with no signature", path: "/eve/v1/slack", body: { type: "url_verification", challenge: "x" }, refuses: shut },
];

/** A refusal at an address for reading: "ended", and a sentence, and nothing else. Where there is no sign-in, nothing at all. */
export function endedOnly(text, status) {
  if (status === 404) return true;
  const said = JSON.parse(text);
  return Object.keys(said).toSorted().join() === "refused,why" && said.refused === "ended" && typeof said.why === "string";
}
/** A 401 that offers no sign-in, for the address that takes a key. */
export function noOffer(said) {
  return said === null || said === "Bearer";
}
/** The 401 at the address an agent signs in for: where to sign in, and nothing else. A Lines with no address yet has nowhere to send it. */
function signInChallenge(error) {
  const first = error === undefined ? "" : `error="${error}", `;
  return (said, base, signsIn) => said === (signsIn ? `Bearer ${first}resource_metadata="${base}/.well-known/oauth-protected-resource/eve/v1/mcp", scope="lines.ask"` : "Bearer");
}

/** Public keys, and no private part of one: RFC 7517's and 7518's names for what must never be said. */
export function publicKeys(said) {
  return Array.isArray(said.keys) && said.keys.every((key) => typeof key.kty === "string" && key.kty !== "oct" && !["d", "p", "q", "dp", "dq", "qi", "oth", "k", "privateKey"].some((part) => part in key));
}
/** The sign-in server's addresses, all its own, with no way for a stranger's program to register itself. */
export function signInServer(said, base) {
  return typeof said.issuer === "string" && said.registration_endpoint === undefined && Object.entries(said).every(([name, value]) => !/(_endpoint|_uri)$/.test(name) || String(value).startsWith(`${base}/`));
}
/** The rules' own address and the one place that signs agents in, both this Lines'. */
export function protectedResource(said, base) {
  return said.resource === `${base}/eve/v1/mcp` && Array.isArray(said.authorization_servers) && said.authorization_servers.every((at) => String(at).startsWith(`${base}/`)) && !JSON.stringify(said).includes("mcp-key");
}

/**
 * What a visitor's /who may say, and nothing more: whether sign-in is set up, no one's handle, and which ways in are on, as
 * three yes-or-no answers. Which ways are on says nothing of who the admins are, and the sign-in page needs it.
 */
export function visitorWho(text) {
  let said;
  try {
    said = JSON.parse(text);
  } catch {
    return false;
  }
  const keys = (o) => (o !== null && typeof o === "object" && !Array.isArray(o) ? Object.keys(o).toSorted().join() : null);
  const ways = said?.ways;
  return keys(said) === "handle,setUp,ways" && typeof said.setUp === "boolean" && said.handle === null && keys(ways) === "email,github,google" && Object.values(ways).every((on) => typeof on === "boolean");
}

/** What anyone may read: the page that says the app is up, and its health. */
export const OPEN = ["/", "/eve/v1/health"];

/** `tryOn` is true for a deploy whose admin set LINES_TRY to 1. */
export async function checkDeploy(base, send = fetch, { tryOn = false } = {}) {
  const results = [];
  // A site that is not up refuses everything too, so it must be up first.
  const health = await send(`${base}/eve/v1/health`, { redirect: "manual" });
  results.push({ name: "It is up", status: health.status, ok: health.status === 200 });
  // Whether an agent can sign in here, so its 401 must say where.
  const signsIn = (await send(`${base}/.well-known/oauth-protected-resource/eve/v1/mcp`, { redirect: "manual", headers: {} })).status === 200;
  for (const { name, path, method = "POST", body, refuses, whileOn, says, tells, asServer = false, bearer, challenge } of DOORS) {
    const from = asServer ? { accept: "application/json, text/event-stream", ...(bearer === undefined ? {} : { authorization: `Bearer ${bearer}` }) } : { origin: STRANGER, "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" };
    const headers = { ...from, ...(method === "POST" ? { "content-type": "application/json" } : {}), ...(method === "OPTIONS" ? { "access-control-request-method": "POST", "access-control-request-headers": "content-type" } : {}) };
    const response = await send(`${base}${path}`, { method, redirect: "manual", headers, ...(method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}) });
    const text = method === "GET" && says === undefined && tells === undefined ? (await response.body?.cancel(), "") : await response.text();
    let safe = ((tryOn ? whileOn : undefined) ?? refuses).includes(response.status);
    try {
      safe &&= says === undefined || says(text, response.status);
      safe &&= challenge === undefined || challenge(response.headers.get("www-authenticate"), new URL(base).origin, signsIn);
      if (tells !== undefined && response.status === 200) safe = tells(JSON.parse(text), new URL(base).origin) === true;
    } catch {
      safe = false;
    }
    // No answer may say that page is welcome to read it, sign it in, or send it anywhere but GitHub or here.
    const to = response.headers.get("location");
    const sentAway = to !== null && !["https://github.com", new URL(base).origin].includes(new URL(to, base).origin);
    const welcome = (tells === undefined && response.headers.get("access-control-allow-origin") !== null) || /session_token=[^;]/.test(response.headers.get("set-cookie") ?? "");
    results.push({ name: tells === undefined ? `${name} is refused` : `${name} says only what is public`, status: response.status, ok: safe && !welcome && !sentAway });
  }
  return results;
}

/** The workbench's three pages. Each names its own script and the fonts its first words are drawn in. */
const PAGES = ["/", "/admin", "/setup.html"];

/** One check: what each page asks for from the build is kept for a year, and neither a page nor a file that is not there is kept. */
export async function checkKept(base, send = fetch) {
  const wrong = [];
  const look = async (path, method, fine) => {
    const response = await send(`${base}${path}`, { method, redirect: "manual" });
    const says = response.headers.get("cache-control") ?? "";
    if (!fine(says, response.status)) wrong.push({ status: response.status, why: `${path} says "${says}"` });
    return response;
  };
  const forAYear = (says, status) => status === 200 && /\bimmutable\b/.test(says) && Number(/\bmax-age=(\d+)/.exec(says)?.[1]) >= 31_536_000;
  const notKept = (says) => /\bmax-age=0\b|\bno-store\b|\bno-cache\b/.test(says) && !/\bimmutable\b/.test(says);
  for (const page of PAGES) {
    const response = await look(page, "GET", (says, status) => status === 200 && notKept(says));
    const files = [...new Set([...(await response.text()).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(([, file]) => file))];
    if (![".js", ".woff2"].every((ending) => files.some((file) => file.endsWith(ending)))) wrong.push({ status: response.status, why: `${page} names no script of the build's, or no font` });
    for (const file of files) await look(file, "HEAD", forAYear);
  }
  await look("/assets/made-up-AAAAAAAA.js", "HEAD", notKept);
  return { name: "Each page's built files are kept for a year, and the page is not", status: wrong[0]?.status ?? 200, ok: wrong.length === 0, why: wrong.map((one) => one.why).join("; ") };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [address, ...flags] = process.argv.slice(2);
  const base = URL.parse(address ?? "")?.origin;
  if (base === undefined) {
    console.error("Once it is deployed, say where: node agents/brief/scripts/check-deploy.mjs <the app's address>");
    process.exitCode = 1;
  } else {
    const results = [...(await checkDeploy(base, fetch, { tryOn: flags.includes("--try-on") })), await checkKept(base)];
    for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  (HTTP ${r.status})${r.why ? `\n      ${r.why}` : ""}`);
    const passed = results.filter((r) => r.ok).length;
    console.log(`\n${passed} of ${results.length} checks passed.`);
    process.exitCode = passed === results.length ? 0 : 1;
  }
}
