import * as race from "@eve-lines/race";
import { buildHolds, convert, giveYes, ownerChange, readRuleset, saveDraft } from "@eve-lines/rules";
import { parseLines, parseRule } from "@eve-lines/shapes";
import { githubRepo } from "@eve-lines/rules/github";
import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";
import { defineChannel, GET, POST } from "eve/channels";

import { hostedRoutes, repoDoor, type Route, type Rules } from "../../../../apps/workbench/server/hosted.ts";
import type { RaceKit } from "../../../../apps/workbench/server/race.ts";
import type { ReadKit } from "../../../../apps/workbench/server/read-routes.ts";
import { settingsVersion, withSettings } from "../../../../apps/workbench/server/settings.ts";
import { type Admin, member } from "../../../../apps/workbench/server/sign-in.ts";
import { askRules } from "../lib/ask-rules";
import { askTheAgent, chatRoutes } from "../lib/chat";
import { CHAT_INSTRUCTIONS } from "../lib/chat-instructions.generated.ts";
import { linesState, rulesAsBuilt, rulesNow } from "../lib/chat-state";
import { briefToday } from "../lib/brief-today";
import { briefLines, briefRules, ruleFiles, rulesOwner } from "../lib/brief-rules.generated.ts";
import { noSuchRoute } from "../lib/gone";
import { base, door, env, outside } from "../lib/sign-in";
import { createLink } from "../lib/slack-link";
import { thePool, theStore } from "../lib/store";
import { whyNotReal } from "../lib/where";

// The hosted workbench: its sign-in, its rules, its races, and its chat. Each route is handed the request alone: eve's own ways
// to run a tool or start a session are never passed on. Each call to the admin's GitHub goes through the one door.
// Better Auth's own calls, to GitHub's sign-in, are the one thing here that cannot: it takes no fetch of ours.
// A race reads the closed issues of its cases repo, LINES_CASES_REPO or else LINES_REPO, by GET, or many at once by number.
//
// What it reads, Phase D: a Vercel variable that is set, else what the setup page kept, sealed, in Postgres, read before each
// request. Nothing waits on a redeploy. Each route below reads the settings first, and what was made from them is made again
// when one changes.
// The sign-in itself is lib/sign-in.ts, which the MCP channel shares.

// `saveDraft` moves a rule in or out of the Brief: a label, not a word, so it stays accepted and signed.
const rules = { buildHolds, convert, giveYes, ownerChange, saveDraft, githubRepo: (place: Parameters<typeof githubRepo>[0]) => githubRepo({ ...place, send: door }) };
const { casesFor, casesOfRace, linesToSign, lineToSign, listModels, missedYesesOf, parseRaceRun, planRace, raceCases, readWords, runRace } = race;
// Every piece a race takes is named here, so one left out fails the type check, though what is handed over is cast. The owner's taps
// alone are not: the Brief gives none.
const kit = {
  casesFor, casesOfRace, linesToSign, lineToSign, missedYesesOf, raceCases, listModels, parseRaceRun, planRace, readWords, runRace, readRuleset, pool: thePool,
  // `most` is how many closed issues to read, at most: a page that needs few asks for few.
  closedIssues: (repo: string, reader: { token: string }, most?: number) => race.closedIssues(repo, { ...reader, send: door }, most),
  // The words of the issues another race used, read again by number, with the person's own sign-in: the door lets that one question through.
  issuesByNumber: (ids: readonly string[], reader: { token: string }) => race.issuesByNumber(ids, { ...reader, send: door }),
  // The rules this build holds, handed over as the list says them. The workbench compares them with the repo by the engine's
  // buildHolds, to say when Lines has finished updating after a yes.
  running: () => ({ ruleFiles, briefRules, briefLines }),
  // A race asks models in production alone, for an admin who is signed in: its cost first, then a cap, and a typed yes
  // to go over it. Every race route is made with the workbench's one guard, so a visitor starts nothing.
  ask: whyNotReal(process.env) === null ? race.gatewayAsk() : null,
} satisfies Record<Exclude<keyof RaceKit, "taps">, unknown>;

// What an application that only reads is given, Nate's Pick 2 of Dec 20: Better Auth's own token check, as the MCP channel hands it, and
// this build's rules. With no `reads` the three addresses are not there at all.
const reads: ReadKit = { verify: { verifyAccessTokenRequest, requestToResourceInput }, build: () => ({ ruleFiles, briefRules, briefLines }) };

// `slackLink` is the Slack app's link, for the setup page. `rulesOn` is the list the ask tool answers from, for Applications.
const hosted = () => hostedRoutes(rules as unknown as Rules, { ...outside, race: kit as unknown as RaceKit, base, slackLink: createLink, briefToday, reads, rulesOn: () => askRules.map((r) => r.job.id) });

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
            return rulesAsBuilt(ruleFiles.map((file) => parseRule(file)), parseLines(briefLines).lines, rulesOwner, briefRules);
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
