// What an application that only reads may do, shown on the built app, for scripts/prove-deploy.mjs: Nate's Pick 2 of Dec 20. "The
// terminal app may read my hosted Lines by an Allow in the browser, with a grant that only reads. It cannot ask a rule, give a yes, or
// change anything." It is asked through eve itself, at every address an application may use, beside one that may ask and was connected
// before there was a second kind. Everyone and every value is made up, the AI Gateway is a stand-in, and no model is called.
//
// Lines' own app in the terminal goes the whole way here, from its first request to its Allow, its code and its token, as a browser would
// send each. The Allow of every other application is its row in the database. The page itself is pressed by the workbench's prove:owner.
import { createHash, createHmac, randomBytes } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { ReadAsksSchema, ReadBriefSchema, ReadRulesSchema } from "@eve-lines/shapes";

import { briefLines, briefRules, ruleFiles } from "../agent/lib/brief-rules.generated.ts";
import { agentDir, check, tried, wait, watcher, work } from "./harness.mjs";
import { CLIENT, KEYED, LIST, MCP, peopled, tokenFor, tool, whole } from "./prove-keys.mjs";

const READ = "/eve/v1/lines/read";
const READER = "https://reader.example/app.json";
/** Lines' own app in the terminal, by the name every Lines knows it by: the workbench's kinds.ts. */
const TERMINAL = "lines-terminal";
const EACH = [`${READ}/rules`, `${READ}/brief`, `${READ}/asks?from=2026-01-01T00:00:00Z`];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function proveReads(asProduction, signIn) {
  const gateway = join(work, "reads-gateway.txt");
  const settings = { ...signIn, NODE_OPTIONS: `--import ${pathToFileURL(join(agentDir, "test", "stand-ins.mjs")).href} ${watcher}`, STAND_IN_FILE: gateway, STAND_IN: JSON.stringify({ decides: true }) };
  const modelCalls = () => tried(gateway).filter((line) => line.endsWith("/decision-model")).length;
  const postgres = await peopled(signIn.BETTER_AUTH_SECRET);
  const { q, rows } = postgres;

  await asProduction("with-a-reader", { ...settings, DATABASE_URL: postgres.url }, async (base, out, _, log) => {
    const at = (path) => `${base}${path}`;
    const ASKS = ["lines.ask", "offline_access"];
    const READS = ["lines.read", "offline_access"];
    /** A refresh token as Lines keeps one, for an application of person a's, and the one address a real Allow links it to. */
    const refreshFor = async (clientId, path, scopes) => {
      const refresh = randomBytes(24).toString("base64url");
      const id = randomBytes(8).toString("hex");
      await q(`insert into lines_oauth_refresh_token ("id", "token", "clientId", "sessionId", "userId", "resources", "expiresAt", "createdAt", "scopes") values ($1, $2, $3, 'sa', 'a', $4, now() + interval '1 day', now(), $5)`, [id, createHash("sha256").update(refresh).digest("base64url"), clientId, JSON.stringify([at(path)]), JSON.stringify(scopes)]);
      await q(`insert into lines_oauth_client_resource ("id", "clientId", "resourceId", "createdAt") values ($1, $2, $3, now()) on conflict do nothing`, [id, clientId, at(path)]);
      return refresh;
    };
    /** Lines' own token route, asked to trade a refresh token for a new one at an address. */
    const renew = async (clientId, refresh, path, scope) => {
      const got = await fetch(at("/eve/v1/lines/auth/oauth2/token"), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId, resource: at(path), ...(scope ? { scope } : {}) }) });
      return { status: got.status, ...(await got.json().catch(() => ({}))) };
    };
    /** Person a's own press, on the page that lists what they connected. */
    const signedIn = `lines.session_token=${encodeURIComponent(`made-up-a.${createHmac("sha256", signIn.BETTER_AUTH_SECRET).update("made-up-a").digest("base64")}`)}`;
    const press = (body) => fetch(at("/eve/v1/lines/agents"), { method: "POST", headers: { origin: base, "content-type": "application/json", cookie: signedIn }, body: JSON.stringify(body) });
    const lists = async () => Object.fromEntries((await rows(`select "identifier", "allowedScopes" from lines_oauth_resource`)).map((one) => [one.identifier.slice(base.length), one.allowedScopes]));
    const ask = (path, bearer, rule) => whole(base, "POST", path, { bearer, body: tool("ask", { rule, title: "The app crashes", body: "Made up." }) });
    const read = (bearer) => Promise.all(EACH.map((path) => whole(base, "GET", path, { bearer })));
    const shut = (got) => got.every((one) => one.status === 401 && JSON.parse(one.text).refused === "ended");
    const said = (got) => got.map((one) => one.status).join(" ");

    // As a Lines from before this kept it: its one address, with no list of what may be asked there, and an application that a person
    // allowed then, with the refresh token it holds. No Allow is pressed for it below, and its row is never written again.
    await q(`insert into lines_oauth_resource ("id", "identifier", "name", "createdAt", "updatedAt") values ('r', $1, $1, now(), now())`, [at(MCP)]);
    const held = await refreshFor(CLIENT, MCP, ASKS);
    const itsAllow = async () => await rows(`select * from lines_oauth_consent where "clientId" = '${CLIENT}'`);
    const [allowBefore, listBefore] = [await itsAllow(), await lists()];
    const old = tokenFor(base);
    const rule = /The rules signed and on: ([^,.]+)/.exec((await whole(base, "POST", MCP, { bearer: old, body: LIST })).text)?.[1] ?? "";
    const first = await ask(MCP, old, rule);
    const asked = await renew(CLIENT, held, MCP);
    const then = await ask(MCP, asked.access_token, rule);
    const answered = (got) => got.status === 200 && got.told?.result?.structuredContent?.status !== undefined && got.told.result.structuredContent.status !== "not on" && got.told.result.isError !== true;
    check("An application connected before one could only read goes on: its token asks, it gets a new one by its refresh, and that asks, with no new Allow", answered(first) && asked.status === 200 && answered(then) && same(await itsAllow(), allowBefore), `HTTP ${asked.status} ${asked.error_description ?? asked.error ?? ""} ${then.text.replace(/\s+/g, " ").slice(0, 160)}`);
    check("and each address now has its own list of what may be asked there", same(listBefore, { [MCP]: null }) && same(await lists(), { [MCP]: ASKS, [READ]: READS }), JSON.stringify(await lists()));

    // One that only reads: allowed by the same person, and its token made by Lines' own token route.
    await q(`insert into lines_oauth_client ("id", "clientId", "name", "redirectUris", "tokenEndpointAuthMethod", "grantTypes", "scopes") values ('rc', $1, 'A made-up reader', '[]', 'none', '["authorization_code", "refresh_token"]', $2)`, [READER, JSON.stringify(READS)]);
    await q(`insert into lines_oauth_consent ("id", "clientId", "userId", "scopes", "createdAt", "updatedAt") values ('ry', $1, 'a', '["lines.read"]', now(), now())`, [READER]);
    const given = await renew(READER, await refreshFor(READER, READ, READS), READ);
    const reader = given.access_token;
    await q(`insert into lines_briefs (body) values ('{"at":"2026-12-20T14:00:00.000Z","cards":[]}')`);
    // A row is held back for two seconds, so none that lands late is passed over.
    await wait(2500);
    const before = JSON.stringify(await rows("select * from lines_asks order by \"at\""));
    const got = await read(reader);
    check("One that may only read gets its token from Lines, and reads the rules, the last Brief and the asks", given.status === 200 && said(got) === "200 200 200", `HTTP ${given.status} ${given.error_description ?? given.error ?? ""}, ${said(got)}`);
    const [rules, brief, asks] = got.map((one) => (one.status === 200 ? JSON.parse(one.text) : {}));
    const whole3 = [[ReadRulesSchema, rules], [ReadBriefSchema, brief], [ReadAsksSchema, asks]].map(([shape, one]) => { const r = shape.safeParse(one); return r.success && same(Object.keys(r.data).toSorted(), Object.keys(one).toSorted()); });
    check("and each answer is as its shape has it", whole3.every(Boolean), whole3.join(" "));
    check("The rules are this build's own, each with where it runs and its signed lines", rules.rules?.length === ruleFiles.length && rules.rules.every((one, i) => one.rule.id === ruleFiles[i].id && one.runs === (briefRules.includes(one.rule.id) ? "brief" : "asked") && one.lines.length === briefLines.lines.filter((line) => line.rule === one.rule.id).length), (rules.rules ?? []).map((one) => `${one.rule.id} ${one.runs} ${one.lines.length}`).join(", "));
    check("The Brief is the last one posted, and the asks are the two above, by the application's name, with nothing of what was asked and no id of anyone", brief.at === "2026-12-20T14:00:00.000Z" && asks.asks?.length === 2 && asks.asks.every((one) => one.application === "A made-up agent" && one.rule === rule && one.costUsd === 0.000036) && !/crashes|Made up\.|client\.example|"a"/.test(got[2].text), got[2].text.slice(0, 260));

    // The other kind's address, each way round, through eve's own channel and Better Auth's own check.
    const calls = modelCalls();
    const key = await (await press({ do: "make-key", name: "A script" })).json();
    const atTools = [];
    for (const path of [MCP, KEYED]) atTools.push((await whole(base, "POST", path, { bearer: reader, body: LIST })).status, (await ask(path, reader, rule)).status);
    check("One that may only read is refused at both addresses for asking: it lists no tool, and asks no rule", atTools.join() === "401,401,401,401" && modelCalls() === calls, atTools.join(" "));
    const byAsk = [await read(asked.access_token), await read(old), await read(key.key)];
    check("One that may ask is refused at all three addresses for reading, and so is a key, though each still asks", typeof key.key === "string" && byAsk.every(shut) && answered(await ask(MCP, asked.access_token, rule)) && answered(await ask(KEYED, key.key, rule)), byAsk.map(said).join(", "));
    // A token that says more than its Allow does, signed by this Lines' own key: no route here makes one, and the Allow is read again.
    const more = [await ask(MCP, tokenFor(base, { azp: READER }), rule), ...(await read(tokenFor(base, { at: READ, scope: "lines.read offline_access" })))];
    check("A token for the other kind is refused by the Allow alone, though its signature, its address and its scope are good", more.every((one) => one.status === 401), said(more));
    // Lines' own app in the terminal, which this Lines never heard of until now: no file of it is fetched, and no row of it was written.
    const AUTH = "/eve/v1/lines/auth/oauth2";
    const back = "http://localhost:49152/callback";
    const verifier = randomBytes(32).toString("base64url");
    const asksFor = (scope, path, client = TERMINAL) => new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: back, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", state: "s", ...(scope ? { scope } : {}), resource: at(path) });
    const begin = (q) => fetch(at(`${AUTH}/authorize?${q}`), { redirect: "manual", headers: { cookie: signedIn } });
    const unknown = (await rows(`select 1 from lines_oauth_client where "clientId" = '${TERMINAL}'`)).length === 0;
    /** The whole way to a token, as a browser and then the application send it: the page a person is shown, the Allow, and the code traded. */
    const goThrough = async (client, scope, path) => {
      const page = URL.parse((await begin(asksFor(scope, path, client))).headers.get("location") ?? "", base);
      const allowed = await fetch(at(`${AUTH}/consent`), { method: "POST", headers: { origin: base, "content-type": "application/json", cookie: signedIn }, body: JSON.stringify({ accept: true, oauth_query: page?.search.slice(1) ?? "" }) });
      const sentTo = URL.parse((await allowed.json().catch(() => ({}))).url ?? "");
      const traded = await fetch(at(`${AUTH}/token`), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: sentTo?.searchParams.get("code") ?? "", redirect_uri: back, client_id: client, code_verifier: verifier, resource: at(path) }) });
      const token = await traded.json().catch(() => ({}));
      return { ...token, page: page?.pathname, shown: page?.searchParams.get("scope"), back: sentTo && sentTo.origin + sentTo.pathname, how: `${page?.pathname}, HTTP ${allowed.status}, HTTP ${traded.status} ${token.error_description ?? token.error ?? ""}` };
    };
    const terminal = await goThrough(TERMINAL, "lines.read offline_access", READ);
    const itReads = await read(terminal.access_token);
    check("Lines' own app in the terminal, never heard of here, is allowed by its person, gets its token, and reads all three", unknown && terminal.page === "/admin.html" && terminal.back === back && said(itReads) === "200 200 200", `${terminal.how}, ${said(itReads)}`);
    const itAsks = [await ask(MCP, terminal.access_token, rule), await ask(KEYED, terminal.access_token, rule)];
    const begun = await begin(asksFor("lines.ask offline_access", MCP));
    // Even with its Allow changed to one for asking, and a token to match it that this Lines' own key signed. The same token in the
    // name of the application above is answered, so it is the name that is refused.
    await q(`update lines_oauth_consent set "scopes" = '["lines.ask"]' where "clientId" = $1`, [TERMINAL]);
    const changed = await ask(MCP, tokenFor(base, { azp: TERMINAL }), rule);
    const control = await ask(MCP, tokenFor(base), rule);
    check("and it can ask no rule: not with its token, not by asking for more, and not with its Allow changed to one for asking", itAsks.every((one) => one.status === 401) && begun.status === 409 && changed.status === 401 && answered(control), `${said(itAsks)}, HTTP ${begun.status}, HTTP ${changed.status}, and another's HTTP ${control.status}`);
    // An agent that names no scope wants to ask, as it did before there was a second kind. None is kept with it either: 1.7.30 takes the
    // ones that are, and with none, every scope there is, reading too.
    await q(`insert into lines_oauth_client ("id", "clientId", "name", "redirectUris", "tokenEndpointAuthMethod", "grantTypes", "responseTypes", "requirePKCE") values ('nc', 'made-up-agent', 'One that names no scope', $1, 'none', '["authorization_code", "refresh_token"]', '["code"]', true)`, [JSON.stringify([back])]);
    await q(`insert into lines_oauth_client_resource ("id", "clientId", "resourceId", "createdAt") values ('nr', 'made-up-agent', $1, now())`, [at(MCP)]);
    const plain = await goThrough("made-up-agent", null, MCP);
    const [plainAsks, plainReads] = [await ask(MCP, plain.access_token, rule), await read(plain.access_token)];
    check("An agent that names no scope is shown the page, is allowed to ask, and reads nothing", plain.page === "/admin.html" && plain.shown === ASKS.join(" ") && plain.back === back && answered(plainAsks) && shut(plainReads), `${plain.shown}, ${plain.how}, HTTP ${plainAsks.status}, ${said(plainReads)}`);
    // Nor by a refresh, at the other address, or with the other's scope.
    const grown = [];
    for (const [client, own, scopes, to, scope] of [[READER, READ, READS, MCP], [READER, READ, READS, READ, "lines.ask"], [CLIENT, MCP, ASKS, READ], [CLIENT, MCP, ASKS, MCP, "lines.read"]]) grown.push(await renew(client, await refreshFor(client, own, scopes), to, scope));
    check("and neither kind grows into the other by its refresh", grown.every((one) => one.status >= 400 && one.status < 500 && one.access_token === undefined), grown.map((one) => `${one.status} ${one.error}`).join(", "));
    const presses = await Promise.all(EACH.map((path) => whole(base, "POST", path, { bearer: reader, body: { do: "off", rule } })));
    check("There is nothing to press where one only reads", presses.every((one) => [404, 405].includes(one.status)), said(presses));
    const others = [];
    for (const part of ["rules", "people", "agents", "race", "drafts", "comments", "chat", "kept", "app-key", "ways"]) others.push((await whole(base, "GET", `/eve/v1/lines/${part}`, { bearer: reader })).status, (await whole(base, "POST", `/eve/v1/lines/${part}`, { bearer: reader, body: { do: "off", rule } })).status);
    check("and its token opens nothing of the workbench's", others.every((status) => [401, 403, 404, 405].includes(status)), others.join(" "));
    check("What it read left no row, and it changed none", JSON.stringify((await rows("select * from lines_asks order by \"at\"")).slice(0, 2)) === before && (await rows("select * from lines_asks")).every((one) => ![READER, TERMINAL].includes(one.connection)));

    const off = await press({ do: "disconnect", clientId: READER });
    const after = await read(reader);
    check("Disconnect ends it at its next read, and the other application still asks", off.status === 200 && shut(after) && answered(await ask(MCP, asked.access_token, rule)), `HTTP ${off.status}, ${said(after)}`);
    check("No token is in the app's log", log().length > 0 && ![reader, asked.access_token, old, key.key, terminal.access_token, terminal.refresh_token].some((one) => one === undefined || log().includes(one.slice(-40))));
    check("and nothing left this machine", out().length === 0, out().join(", "));
  });
  await postgres.close();
}
