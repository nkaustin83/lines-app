// What Rules offers a person, held to what the server refuses from them: each press's own request is made of the server's own routes, as this
// Lines' owner, one of its admins, and one of its members. A press the server refuses from one of them for who they are is one the page does
// not draw for them, and the other way round. GitHub and the database are made up, so nothing leaves this machine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { wordsFingerprint } from "@eve-lines/shapes";

import { standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { mayOf, type Press, type Standing } from "../src/ruleset/may.ts";
import { DRAFTS } from "./drafts.ts";
import { hostedRoutes, RULES } from "./hosted.ts";
import { poolOver, TOKEN } from "./made-up-auth.mjs";
import { LABELS, MISSED, RACE, type RaceKit } from "./race.ts";
import type { Auth, Env } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const AT = "2026-12-11T06:00:00.000Z";
const RACED = "00000000-0000-4000-8000-000000000001";
const RULE = { kind: "lines-rule", version: 1, id: "kind-of", question: "Pick what this issue is.", options: [{ id: "bug", sentence: "Something is broken." }, { id: "idea", sentence: "Something new." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "a test", acceptedBy: "ana", acceptedAt: AT };
const LABELED = { kind: "lines-rule-labels", version: 1, project: "shop", workflow: "issues", type: "label", tags: [] };
const PEOPLE: Record<Exclude<Standing, "visitor">, { login: string; githubId: string; role?: string }> = { owner: { login: "ana", githubId: "7" }, admin: { login: "bo", githubId: "8" }, member: { login: "cy", githubId: "9", role: "member" } };
const env: Env = { BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: "ana:7,bo:8", LINES_RULES_REPO: "ana/lines", LINES_RULES_BRANCH: "main", LINES_CASES_REPO: "ana/shop" };

let db: PGlite;
before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
  await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, ended_at, run) values ($1, 'kind-of', 'ana', 1, $2, $2, '{}')", [RACED, AT]);
});
after(() => db.close());

/** The server's answer to one request, of a repo made for it alone, so no press rests on another. */
const asks = async (who: keyof typeof PEOPLE, method: "GET" | "POST", path: string, body?: object) => {
  const gitHub = standInGitHub(
    {
      "config/owner.json": JSON.stringify({ github: "ana" }),
      "rules/lists.json": JSON.stringify({ kind: "lines-lists", version: 1, about: "", projects: ["shop"], workflows: ["issues"], types: ["label"] }),
      "rules/kind-of/rule.json": JSON.stringify(RULE),
      "rules/kind-of/labels.json": JSON.stringify(LABELED),
      "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [{ kind: "accept", rule: "kind-of", by: "ana", at: AT, words: await wordsFingerprint(RULE as never) }] }),
    },
    { token: TOKEN, owner: "ana", repo: "lines" },
  );
  const auth: Auth = { handler: async () => new Response(null), api: { getSession: async () => ({ session: { id: "s" }, user: PEOPLE[who] }), listUserAccounts: async () => [{ id: "a", providerId: "github" }], getAccessToken: async () => ({ accessToken: TOKEN }) } };
  const kit = { readRuleset, listModels: async () => [], closedIssues: async () => ({ cases: [] }), parseRaceRun: (r: unknown) => r, lineToSign: () => ({ line: { model: "made-up/one", answer: "bug", call: "strict", file: 0.9 } }), missedYesesOf: () => [], ask: null, pool: () => poolOver(db) } as unknown as RaceKit;
  const routes = hostedRoutes({ convert: convert as never, giveYes: giveYes as never, githubRepo: (at) => githubRepo({ ...at, send: gitHub.send }) }, { env, owner: "ana", auth: () => auth, race: kit });
  const url = new URL(path, ADDRESS);
  const route = routes.find((r) => r.method === method && r.path === url.pathname) ?? assert.fail(`no route ${method} ${path}`);
  const got = await route.handler(new Request(url, { method, headers: { origin: ADDRESS, "sec-fetch-site": "same-origin", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  return { status: got.status, why: String(((await got.json()) as { why?: unknown }).why ?? "") };
};

const WORDS = await wordsFingerprint(RULE as never);
/** Each press of Rules that asks the server, as the page asks it. New, Keep writing and Copy ask it nothing. */
const REQUESTS: [Press, "GET" | "POST", string, object?][] = [
  ["race", "GET", `${RACE}?rule=kind-of`],
  ["run", "POST", RACE, { do: "plan", rule: "kind-of", models: ["made-up/one"], from: "issues", most: 50 }],
  ["run", "POST", RACE, { do: "run", rule: "kind-of", models: ["made-up/one"], from: "issues", most: 50, estimateUsd: 0.01, capUsd: 0.02, typed: "" }],
  ["sign", "POST", RACE, { do: "sign", race: RACED, model: "made-up/one", typed: "kind-of" }],
  ["missed", "GET", `${MISSED}?race=${RACED}&model=made-up/one`],
  ["label", "GET", `${LABELS}?rule=kind-of`],
  ["label", "POST", LABELS, { do: "label", rule: "kind-of", case: "ana/shop#1", option: "bug" }],
  ["send", "POST", DRAFTS, { do: "send", key: "a-draft", rule: { ...RULE, acceptedBy: null, acceptedAt: null }, labels: LABELED }],
  ["convert", "POST", RULES, { do: "convert", rule: { ...RULE, id: "one-more", acceptedBy: null, acceptedAt: null }, labels: LABELED }],
  ["where", "POST", RULES, { do: "where", rule: "kind-of", runs: "brief" }],
  ...(["off", "on", "reopen"] as const).map((c): [Press, "POST", string, object] => [c, "POST", RULES, { do: c, rule: "kind-of" }]),
  ...(["undo", "delete"] as const).map((c): [Press, "POST", string, object] => [c, "POST", RULES, { do: c, rule: "kind-of", words: WORDS }]),
];
/** Refused for who they are, and not for what they asked: the guards' words, and the ones a yes is refused in. */
const forWho = ({ status, why }: { status: number; why: string }) => status === 401 || status === 403 || /^Only ana gives a yes here/.test(why);

test("Rules offers each person every press the server takes from them, and none that it refuses for who they are", async () => {
  const item = (press: Press) => (press === "convert" || press === "send" ? { key: "a-draft", state: "draft" as const, rule: RULE as never } : { key: "rule:kind-of", state: "accepted" as const, rule: RULE as never });
  const wrong: string[] = [];
  const refused = { owner: 0, admin: 0, member: 0 };
  for (const who of ["owner", "admin", "member"] as const) {
    const may = mayOf({ standing: who, can: { label: true, race: true, where: who === "owner", send: who !== "owner" }, raced: (r) => r === "kind-of" });
    for (const [press, method, path, body] of REQUESTS) {
      // The server would take a draft the owner sends to themselves. They convert it, so no page offers it.
      if (press === "send" && who === "owner") continue;
      const got = await asks(who, method, path, body);
      assert.ok(got.status !== 400, `${press} is asked as the page asks it: ${got.why}`);
      if (forWho(got)) refused[who]++;
      if (may(press, item(press)) === forWho(got)) wrong.push(`${who}, ${press}: the page ${may(press, item(press)) ? "offers" : "hides"} it, and the server says ${got.status} ${got.why}`);
    }
  }
  assert.deepEqual(wrong, []);
  // So that this is known to have met a refusal: of the 15 requests, an admin is refused the 9 that are a yes or read of one, and a member all
  // but the race to read and the draft to send.
  assert.deepEqual(refused, { owner: 0, admin: 9, member: 13 });
});
