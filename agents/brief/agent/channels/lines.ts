import * as race from "@eve-lines/race";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { parseLines, parseRule } from "@eve-lines/shapes";
import { githubRepo } from "@eve-lines/rules/github";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { waitUntil } from "@vercel/functions";
import { defineChannel, GET, POST } from "eve/channels";

import { hostedRoutes, repoDoor, repoOf, type Rules } from "../../../../apps/workbench/server/hosted.ts";
import { casesRepo, type RaceKit } from "../../../../apps/workbench/server/race.ts";
import { type Admin, type Auth, member, signInOptions } from "../../../../apps/workbench/server/sign-in.ts";
import { askTheAgent, chatRoutes } from "../lib/chat";
import { CHAT_INSTRUCTIONS } from "../lib/chat-instructions.generated.ts";
import { linesState, rulesAsBuilt, rulesNow } from "../lib/chat-state";
import { briefLines, briefRuleFiles, rulesOwner } from "../lib/brief-rules.generated.ts";
import { rulesFetch } from "../lib/outside";
import { thePool, theStore } from "../lib/store";
import { whyNotReal } from "../lib/where";

// The hosted workbench: its sign-in, its rules, its races, and its chat. Each route is handed the request alone: eve's own ways
// to run a tool or start a session are never passed on. Each call to the admin's GitHub goes through the one door.
// Better Auth's own calls, to GitHub's sign-in, are the one thing here that cannot: it takes no fetch of ours.
// A race reads the closed issues of its cases repo, LINES_CASES_REPO or else LINES_REPO, by GET alone.
const door = rulesFetch(() => repoOf(process.env), () => casesRepo(process.env));

// Made the first time it is asked for. thePool() throws where there is no database, and each route then says so plainly.
let made: Auth | null = null;
function auth(): Auth | null {
  if (made !== null) return made;
  const options = signInOptions(process.env, thePool(), { emailOTP, waitUntil });
  return options === null ? null : (made = betterAuth(options) as unknown as Auth);
}

const rules = { convert, giveYes, githubRepo: (place: Parameters<typeof githubRepo>[0]) => githubRepo({ ...place, send: door }) };
const { casesFor, lineToSign, listModels, parseRaceRun, planRace, runRace } = race;
const kit = {
  casesFor, lineToSign, listModels, parseRaceRun, planRace, runRace, readRuleset, pool: thePool,
  // `most` is how many closed issues to read, at most: a page that needs few asks for few.
  closedIssues: (repo: string, reader: { token: string }, most?: number) => race.closedIssues(repo, { ...reader, send: door }, most),
  // A race asks models in production alone, for an admin who is signed in: its cost first, then a cap, and a typed yes
  // to go over it. Every race route is made with the workbench's one guard, so a visitor starts nothing.
  ask: whyNotReal(process.env) === null ? race.gatewayAsk() : null,
};

// `send` is the door for the App's two calls, C6: which installation it has on the rules repo, and its token. Until the
// workbench takes it, those two go by plain fetch.
const outside = { env: process.env, auth, send: door };
const routes = hostedRoutes(rules as unknown as Rules, { ...outside, race: kit as unknown as RaceKit });

// The chat. It is made with the workbench's one guard too, and asks a model in production alone. It reads the rules from
// GitHub, as the person themselves, or as they were deployed for one GitHub does not let read them, and the rest from the
// database. It is handed nothing that acts.
const { at } = repoDoor(rules as unknown as Rules, process.env);
const chat = chatRoutes<Admin>(
  {
    env: process.env,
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

export default defineChannel({
  routes: [...routes, ...chat].map(({ method, path, handler }) => (method === "GET" ? GET : POST)(path, (request) => handler(request))),
});
