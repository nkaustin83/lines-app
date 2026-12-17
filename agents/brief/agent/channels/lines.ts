import * as race from "@eve-lines/race";
import { convert, giveYes, ownerChange, readRuleset } from "@eve-lines/rules";
import { parseLines, parseRule } from "@eve-lines/shapes";
import { githubRepo } from "@eve-lines/rules/github";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { waitUntil } from "@vercel/functions";
import { defineChannel, GET, POST } from "eve/channels";

import { hostedRoutes, repoDoor, repoOf, type Route, type Rules } from "../../../../apps/workbench/server/hosted.ts";
import { casesRepo, type RaceKit } from "../../../../apps/workbench/server/race.ts";
import { settingsEnv, settingsVersion, withSettings } from "../../../../apps/workbench/server/settings.ts";
import { type Admin, type Auth, member, signInOptions } from "../../../../apps/workbench/server/sign-in.ts";
import { askTheAgent, chatRoutes } from "../lib/chat";
import { CHAT_INSTRUCTIONS } from "../lib/chat-instructions.generated.ts";
import { linesState, rulesAsBuilt, rulesNow } from "../lib/chat-state";
import { briefToday } from "../lib/brief-today";
import { briefLines, briefRuleFiles, rulesOwner } from "../lib/brief-rules.generated.ts";
import { noSuchRoute } from "../lib/gone";
import { rulesFetch } from "../lib/outside";
import { createLink } from "../lib/slack-link";
import { thePool, theStore } from "../lib/store";
import { whyNotReal } from "../lib/where";

// The hosted workbench: its sign-in, its rules, its races, and its chat. Each route is handed the request alone: eve's own ways
// to run a tool or start a session are never passed on. Each call to the admin's GitHub goes through the one door.
// Better Auth's own calls, to GitHub's sign-in, are the one thing here that cannot: it takes no fetch of ours.
// A race reads the closed issues of its cases repo, LINES_CASES_REPO or else LINES_REPO, by GET alone.
//
// What it reads, Phase D: a Vercel variable that is set, else what the setup page kept, sealed, in Postgres, read before each
// request. Nothing waits on a redeploy. Each route below reads the settings first, and what was made from them is made again
// when one changes.
const base = process.env;
const env = settingsEnv(base);
const door = rulesFetch(() => repoOf(env), () => casesRepo(env), () => env);

// Made the first time it is asked for, and again when a setting changes. thePool() throws where there is no database, and
// each route then says so plainly.
let made: { auth: Auth | null; version: number } | null = null;
function auth(): Auth | null {
  if (made !== null && made.version === settingsVersion()) return made.auth;
  const options = signInOptions(env, thePool(), { emailOTP, waitUntil });
  made = { auth: options === null ? null : (betterAuth(options) as unknown as Auth), version: settingsVersion() };
  return made.auth;
}

const rules = { convert, giveYes, ownerChange, githubRepo: (place: Parameters<typeof githubRepo>[0]) => githubRepo({ ...place, send: door }) };
const { casesFor, lineToSign, listModels, parseRaceRun, planRace, runRace } = race;
const kit = {
  casesFor, lineToSign, listModels, parseRaceRun, planRace, runRace, readRuleset, pool: thePool,
  // `most` is how many closed issues to read, at most: a page that needs few asks for few.
  closedIssues: (repo: string, reader: { token: string }, most?: number) => race.closedIssues(repo, { ...reader, send: door }, most),
  // A race asks models in production alone, for an admin who is signed in: its cost first, then a cap, and a typed yes
  // to go over it. Every race route is made with the workbench's one guard, so a visitor starts nothing.
  ask: whyNotReal(process.env) === null ? race.gatewayAsk() : null,
};

// `send` is the door for the App's calls, C6, and the setup page's, Phase D. `slackLink` is the Slack app's link, for the
// setup page.
const outside = { env, auth, send: door };
const hosted = () => hostedRoutes(rules as unknown as Rules, { ...outside, race: kit as unknown as RaceKit, base, slackLink: createLink, briefToday });

// The chat. It is made with the workbench's one guard too, and asks a model in production alone. It reads the rules from
// GitHub, as the person themselves, or as they were deployed for one GitHub does not let read them, and the rest from the
// database. It is handed nothing that acts.
const chat = () => {
  const { at } = repoDoor(rules as unknown as Rules, env);
  return chatRoutes<Admin>(
    {
      env,
      ask: whyNotReal(process.env) === null ? askTheAgent : null,
      pool: thePool,
      instructions: CHAT_INSTRUCTIONS,
      state: (who) =>
        linesState({
          async rules() {
            // A member's own GitHub key is never asked for. Their page shows the rules as they were deployed, too.
            try {
              const repo = who.role === "member" ? null : await at(who);
              if (repo !== null && !(repo instanceof Response)) return rulesNow(await readRuleset((await repo.door.read()).files));
            } catch {
              // As they were deployed, then.
            }
            return rulesAsBuilt(briefRuleFiles.map((file) => parseRule(file)), parseLines(briefLines).lines, rulesOwner);
          },
          races: async () => (await thePool().query("select rule, started_at, ended_at, why, run - 'rows' as run from lines_races order by started_at desc limit 5")).rows,
          store: theStore,
        }),
    },
    // Anyone the owner has said yes to: an account that waits, and a visitor, start nothing.
    (route) => member(route, outside),
  );
};

// The routes as the settings stand: made again when one changes, since the rules repo, for one, may be set by the setup page.
let built: { routes: Route[]; version: number } | null = null;
function routesNow(): Route[] {
  if (built === null || built.version !== settingsVersion()) built = { routes: [...hosted(), ...chat()], version: settingsVersion() };
  return built.routes;
}

// Each route reads the settings first, then goes to the route of that method and path as they stand now. thePool() throws
// where there is no database: then Vercel's variables alone.
export default defineChannel({
  routes: routesNow().map(({ method, path }) =>
    (method === "GET" ? GET : POST)(
      path,
      withSettings({ handler: async (request: Request) => (routesNow().find((r) => r.method === method && r.path === path)?.handler ?? noSuchRoute)(request) }, thePool, base).handler,
    ),
  ),
});
