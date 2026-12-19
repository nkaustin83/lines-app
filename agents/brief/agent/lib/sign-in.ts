// Who is signed in, for the channels that need to know: the hosted workbench, agent/channels/lines.ts, and the applications a person
// connects, agent/channels/mcp.ts for one that signs in and agent/channels/mcp-key.ts for one with a key. One Better Auth between
// them, made once, so the keys that sign an agent's token are the keys that check it.
import { apiKey } from "@better-auth/api-key";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { emailOTP, jwt } from "better-auth/plugins";
import { waitUntil } from "@vercel/functions";

import { repoOf } from "../../../../apps/workbench/server/hosted.ts";
import { casesRepo } from "../../../../apps/workbench/server/race.ts";
import { settingsEnv, settingsVersion } from "../../../../apps/workbench/server/settings.ts";
import { type Auth, type SignInKit, signInOptions } from "../../../../apps/workbench/server/sign-in.ts";
import { rulesFetch } from "./outside";
import { thePool } from "./store";

// What it reads, Phase D: a Vercel variable that is set, else what the setup page kept, sealed, in Postgres, read before each
// request. Nothing waits on a redeploy.
export const base = process.env;
export const env = settingsEnv(base);
export const door = rulesFetch(() => repoOf(env), () => casesRepo(env), () => env);

// Made the first time it is asked for, and again when a setting changes. thePool() throws where there is no database, and
// each route then says so plainly. `agents` makes Lines the sign-in server for a person's coding agent, G2: the workbench's
// agent-sign-in.ts says which of its routes are there.
let made: { auth: Auth | null; version: number } | null = null;
export function auth(): Auth | null {
  if (made !== null && made.version === settingsVersion()) return made.auth;
  const kit: SignInKit<BetterAuthPlugin> = { emailOTP, waitUntil, agents: { jwt, mcp, cimd, fetchClientMetadataResource }, apiKey };
  const options = signInOptions(env, thePool(), kit);
  made = { auth: options === null ? null : (betterAuth(options) as unknown as Auth), version: settingsVersion() };
  return made.auth;
}

// `send` is the door for the App's calls, C6, and the setup page's, Phase D.
export const outside = { env, auth, send: door };
