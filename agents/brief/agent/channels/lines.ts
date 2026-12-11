import * as race from "@eve-lines/race";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { betterAuth } from "better-auth";
import { defineChannel, GET, POST } from "eve/channels";

import { hostedRoutes, repoOf, type Rules } from "../../../../apps/workbench/server/hosted.ts";
import type { RaceKit } from "../../../../apps/workbench/server/race.ts";
import { type Auth, signInOptions } from "../../../../apps/workbench/server/sign-in.ts";
import { briefRepo, rulesFetch } from "../lib/outside";
import { thePool } from "../lib/store";
import { whyNotReal } from "../lib/where";

// The hosted workbench: its sign-in, its rules, and its races. Each route is handed the request alone: eve's own ways
// to run a tool or start a session are never passed on. Each call to the admin's GitHub goes through the one door.
// Better Auth's own calls, to GitHub's sign-in, are the one thing here that cannot: it takes no fetch of ours.
const door = rulesFetch(() => repoOf(process.env), () => briefRepo());

// Made the first time it is asked for. thePool() throws where there is no database, and each route then says so plainly.
let made: Auth | null = null;
function auth(): Auth | null {
  if (made !== null) return made;
  const options = signInOptions(process.env, thePool());
  return options === null ? null : (made = betterAuth(options) as unknown as Auth);
}

const rules = { convert, giveYes, githubRepo: (place: Parameters<typeof githubRepo>[0]) => githubRepo({ ...place, send: door }) };
const { casesFor, lineToSign, listModels, parseRaceRun, planRace, runRace } = race;
const kit = {
  casesFor, lineToSign, listModels, parseRaceRun, planRace, runRace, readRuleset, pool: thePool,
  closedIssues: (repo: string, reader: { token: string }) => race.closedIssues(repo, { ...reader, send: door }),
  // A race asks models in production alone, for an admin who is signed in: its cost first, then a cap, and a typed yes
  // to go over it. Every race route is made with the workbench's one guard, so a visitor starts nothing.
  ask: whyNotReal(process.env) === null ? race.gatewayAsk() : null,
};

const routes = hostedRoutes(rules as unknown as Rules, { env: process.env, auth, race: kit as unknown as RaceKit });

export default defineChannel({
  routes: routes.map(({ method, path, handler }) => (method === "GET" ? GET : POST)(path, (request) => handler(request))),
});
