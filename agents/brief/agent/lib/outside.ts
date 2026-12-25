// The one door out of this app. Every Slack call and every GitHub write passes here, and it fails closed.
// No eve import, so a test can hold it.
//
// Real Slack and the real repo open only in the production deployment, and never in a spike. A preview, eve dev, a
// test, and a spike reach a stand-in on this machine or nothing, whatever an env file holds.

import { AsyncLocalStorage } from "node:async_hooks";

import { installationToken } from "../../../../apps/workbench/server/app-token.ts";
import { gaveNoAnswer } from "../../../../apps/workbench/server/no-answer.ts";
import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { loadSettings, saveSetting, settingsEnv } from "../../../../apps/workbench/server/settings.ts";
import { isChannelId, type KeepName } from "./slack-in.ts";
import { justSilent, noted, thePool } from "./store.ts";
import { whyNotReal, type Env } from "./where.ts";

export { whyNotReal, type Env } from "./where.ts";

/**
 * What this copy reads, Phase D: a Vercel variable that is set, else what the setup page kept sealed in Postgres, as last read.
 * What starts outside a route, the morning and Slack's own route, reads them again first, by settingsNow.
 */
export const linesEnv = (): Env => settingsEnv(process.env);

/**
 * The same, read again first when it is more than 30 seconds old, and whether that could be done. Where it could not, the settings are as
 * they were last read, or Vercel's variables alone. With no database here those are all there is, and they are read.
 *
 * Slack's route reads them several times for one press, and each would wait out a silent database again. So it names the one it is after:
 * where that one is known and the database was silent a moment ago, it is not asked again. Where it is known and the database is slow, the
 * press goes on with it after READ_MS, and the reading goes on by itself. The morning names none, and always asks and waits.
 */
export async function settingsNow(after?: Slacks): Promise<{ readonly env: Env; readonly read: boolean }> {
  let pool: ReturnType<typeof thePool>;
  try {
    pool = thePool();
  } catch {
    return { env: linesEnv(), read: true };
  }
  const known = after !== undefined && Boolean(linesEnv()[after]);
  if (known && (justSilent() || behind !== null || cannotWait.getStore())) return { env: linesEnv(), read: false };
  const reading = noted(loadSettings(pool, process.env)).then(() => true, () => false);
  const read = known ? await inReadTime(reading) : await reading;
  return { env: linesEnv(), read };
}

/** Reading the settings is several questions, one after another, and it comes before Lines knows that a press is one. */
const READ_MS = 5_000;
/** A reading that took longer, and goes on. */
let behind: Promise<boolean> | null = null;
async function inReadTime(reading: Promise<boolean>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((soon) => {
    timer = setTimeout(() => {
      behind = reading;
      void reading.then(() => void (behind === reading && (behind = null)));
      soon(false);
    }, READ_MS);
  });
  return await Promise.race([reading, late]).finally(() => clearTimeout(timer));
}

const cannotWait = new AsyncLocalStorage<true>();
/** For what a person waits on: Slack's token is the one last read, for the signature or since, where one is known, and none is asked for. */
export const withLastRead = <T>(say: () => Promise<T>): Promise<T> => cannotWait.run(true, say);

/** What Slack's route reads again before it goes on. */
type Slacks = "LINES_OWNER" | "SLACK_BOT_TOKEN" | "SLACK_SIGNING_SECRET";

/** The settings alone, for what goes on with what it has where they could not be read. */
export const linesEnvFresh = async (after: Slacks): Promise<Env> => (await settingsNow(after)).env;

/** Why the morning Brief does not run, or null where it does. It is off only where that was read: a variable set on Vercel always is. */
export function whyNoMorning({ env, read }: { readonly env: Env; readonly read: boolean }, base: Env = process.env): string | null {
  if (env.LINES_SPIKE === "1" || env.LINES_MORNING === "1") return null;
  if (read || settingOf(base, "LINES_MORNING") !== undefined) return "The morning Brief is off. Set LINES_MORNING to 1 to turn it on.";
  return "Lines could not read its settings, so it does not know whether the morning Brief is on. No Brief was made.";
}

/**
 * Keeps what a mention in Slack settles, sealed, as the setup page keeps its settings: the owner, the claim's tries, and the
 * Brief's channel when the claim picked it.
 */
export async function keepSetting(name: KeepName, value: string): Promise<void> {
  await saveSetting(thePool(), process.env, name, value);
}

/** The one Slack channel Lines may read or post in: LINES_BRIEF_CHANNEL, by its id. Null until it is set. */
export function briefChannel(env: Env = linesEnv()): string | null {
  const id = env.LINES_BRIEF_CHANNEL ?? "";
  return isChannelId(id) ? id : null;
}

/** The one repo Lines may read or write to: LINES_REPO, as owner/name. Null until it is set. */
export function briefRepo(env: Env = linesEnv()): string | null {
  const name = env.LINES_REPO ?? "";
  return /^[\w.-]+\/[\w.-]+$/.test(name) && !name.includes("..") ? name : null;
}

const NO_CHANNEL = "LINES_BRIEF_CHANNEL is not set to a channel's id, so Lines may post nowhere.";
const NO_REPO = "LINES_REPO is not set to a repo, as owner/name, so Lines may reach none.";

export class OutsideRefusedError extends Error {
  override readonly name = "OutsideRefusedError";
}

/** The status and what was being done: none of GitHub's own words, which could quote an issue. */
export class GitHubError extends Error {
  override readonly name = "GitHubError";
}

function refuse(why: string): never {
  throw new OutsideRefusedError(`Lines refused to reach outside: ${why}`);
}

/** The stand-in Slack a spike names, on this machine only, or null. */
function standIn(env: Env): URL | null {
  return localOnly(env.SLACK_API_BASE_URL);
}

function localOnly(address: string | undefined): URL | null {
  const url = address ? URL.parse(address) : null;
  if (url === null || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return null;
  return url;
}

/** Slack's methods the Brief uses, and which field of each names the channel. Any other method is refused. */
const CHANNEL_FIELD: Readonly<Record<string, string>> = {
  "chat.postMessage": "channel",
  "chat.update": "channel",
  "chat.postEphemeral": "channel",
  "chat.getPermalink": "channel",
  "conversations.info": "channel",
  "conversations.replies": "channel",
  "assistant.threads.setStatus": "channel_id",
  // eve 1.16 marks a turn active or done with it, in the thread it answers (its src/channels/slack/session-status.ts:65).
  // A Slack app that is not an agent app is told no by Slack, and eve logs that at debug alone.
  "agents.sessions.setStatus": "channel_id",
};

async function fieldsOf(request: Request): Promise<Record<string, unknown>> {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const text = await request.clone().text();
  if (text === "") return query;
  const json = (request.headers.get("content-type") ?? "").includes("json");
  return { ...query, ...(json ? (JSON.parse(text) as Record<string, unknown>) : Object.fromEntries(new URLSearchParams(text))) };
}

/**
 * The fetch every Slack call goes through. eve hands it all of its Slack traffic when it is given no base address, so
 * the stand-in's address is never passed to eve: this sends the call there itself.
 *
 * `answering` is the channel of the mention being answered, for the owner's claim alone, C12 break 5. While no channel is
 * kept, the door lets one thing through: chat.postEphemeral, shown to one person, in that channel. Once one is kept, it is
 * as before, and `answering` counts for nothing.
 */
export function slackFetch(env: () => Env = linesEnv, send: typeof fetch = fetch, answering?: string): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const method = url.origin === "https://slack.com" && url.pathname.startsWith("/api/") ? url.pathname.slice("/api/".length) : null;
    if (method === null) refuse(`${url.host} is not Slack's Web API.`);

    const why = whyNotReal(env());
    if (why !== null) {
      const base = standIn(env());
      if (base === null) refuse(`${why} It may call only a stand-in Slack on this machine.`);
      const to = new URL(method + url.search, base.href.endsWith("/") ? base.href : `${base.href}/`);
      const body = request.body === null ? undefined : await request.arrayBuffer();
      return send(to, { method: request.method, headers: request.headers, body });
    }

    if (env().SLACK_API_BASE_URL) refuse("SLACK_API_BASE_URL names a stand-in, and this is production.");
    if (method !== "auth.test") {
      const kept = briefChannel(env());
      if (kept === null) {
        const answer = method === "chat.postEphemeral" && answering !== undefined && isChannelId(answering);
        if (!answer || (await fieldsOf(request))["channel"] !== answering) refuse(NO_CHANNEL);
        return send(request);
      }
      const channel = kept;
      const field = Object.hasOwn(CHANNEL_FIELD, method) ? CHANNEL_FIELD[method] : undefined;
      if (field === undefined) refuse(`the Brief never calls Slack's ${method}.`);
      if ((await fieldsOf(request))[field] !== channel) refuse(`${method} names a channel that is not the Brief's.`);
    }
    return send(request);
  };
}

/**
 * The answer to the owner's claim in Slack, shown to the one who typed it alone, in the channel of their mention: right,
 * wrong, or ended. C12 break 5: with no channel kept yet, eve's own Slack calls go through a door that lets none of them
 * out, so this answer takes its own door, which lets this one call through, and only to `channelId`.
 */
export function answerTo(channelId: string, env: () => Env = linesEnv, send: typeof fetch = fetch): (body: Readonly<Record<string, string | undefined>>) => Promise<void> {
  const door = slackFetch(env, send, channelId);
  return async (body) => {
    const token = env().SLACK_BOT_TOKEN;
    if (!token) throw new Error("SLACK_BOT_TOKEN is not set in Vercel, and the setup page has kept none.");
    const r = await door("https://slack.com/api/chat.postEphemeral", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ ...body, channel: channelId }),
    });
    const said = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (said.ok !== true) throw new Error(`Slack did not post the claim's answer: ${said.error ?? r.status}.`);
  };
}

/** The stand-in GitHub a proof names, on this machine only, or null. */
function standInGitHub(env: Env): URL | null {
  return localOnly(env.GITHUB_API_BASE_URL);
}

/** True when GitHub may be called at all from here: the real one in production, or a stand-in on this machine. */
export function gitHubIsOpen(env: Env = linesEnv()): boolean {
  return whyNotReal(env) === null || standInGitHub(env) !== null;
}

/** The issue a GitHub write may touch: one in the Brief's repo, in production, or one on a stand-in. Anything else throws. */
export function issueAt(subject: string, env: Env = linesEnv()): { readonly repo: string; readonly number: number } {
  const match = /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/.exec(subject);
  if (match === null) refuse("that is not an issue.");
  const [, repo, number] = match as unknown as [string, string, string];
  const why = whyNotReal(env);
  if (why === null && repo !== (briefRepo(env) ?? refuse(NO_REPO))) refuse(`${repo} is not the Brief's repo.`);
  if (why !== null && standInGitHub(env) === null) refuse(why);
  return { repo, number: Number(number) };
}

/** What the Brief does on GitHub: read its repo's issues, add a label, and take one back. Nothing else is let through. */
const GITHUB_MAY: readonly (readonly [method: string, path: RegExp])[] = [
  ["GET", /^\/repos\/([\w.-]+\/[\w.-]+)\/issues\?[\w=&]+$/],
  ["GET", /^\/repos\/([\w.-]+\/[\w.-]+)\/issues\/\d+$/],
  ["POST", /^\/repos\/([\w.-]+\/[\w.-]+)\/issues\/\d+\/labels$/],
  ["DELETE", /^\/repos\/([\w.-]+\/[\w.-]+)\/issues\/\d+\/labels\/[a-z0-9-]+$/],
];

/** The one way to GitHub. The token is read here and nowhere else, and a stand-in never gets it. */
export async function callGitHub(method: string, path: string, body?: unknown, env: Env = linesEnv(), send: typeof fetch = fetch): Promise<Response> {
  const repo = GITHUB_MAY.map(([m, shape]) => (m === method ? shape.exec(path)?.[1] : undefined)).find((r) => r !== undefined);
  if (repo === undefined || path.includes("..")) refuse(`the Brief never asks GitHub for ${method} ${path.split("?")[0]}.`);

  const why = whyNotReal(env);
  const base = standInGitHub(env);
  if (why !== null && base === null) refuse(`${why} It may call only a stand-in GitHub on this machine.`);
  if (why === null) {
    if (env.GITHUB_API_BASE_URL) refuse("GITHUB_API_BASE_URL names a stand-in, and this is production.");
    if (repo !== (briefRepo(env) ?? refuse(NO_REPO))) refuse(`${repo} is not the Brief's repo.`);
  }
  const key = why === null ? await gitHubKey(repo, env, send) : "stand-in";
  const origin = why === null ? "https://api.github.com" : (base as URL).origin;
  const answer = send(`${origin}${path}`, {
    method,
    redirect: "error",
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "lines",
      authorization: `Bearer ${key}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  // Without the cause: its code is one that a silent database gives too, and a person would be told that it was the database.
  return answer.catch(() => {
    throw new GitHubError("GitHub could not be reached.");
  });
}

/**
 * The Brief's own key to its repo: GITHUB_SANDBOX_TOKEN, else, where the setup page made Lines' GitHub App and installed it
 * there, that installation's token for that one repo, Phase D. Neither: refused.
 */
async function gitHubKey(repo: string, env: Env, send: typeof fetch): Promise<string> {
  if (env.GITHUB_SANDBOX_TOKEN) return env.GITHUB_SANDBOX_TOKEN;
  const [owner = "", name = ""] = repo.split("/");
  try {
    return await installationToken(env, () => thePool(), { owner, repo: name }, { send: briefAppFetch(repo, send) });
  } catch (error) {
    // The App's key is in the database. One that gave no answer has not said that there is none.
    if (gaveNoAnswer(error)) throw error;
    refuse(`GITHUB_SANDBOX_TOKEN is not set, and ${error instanceof Error && error.message.startsWith("Lines' GitHub App") ? error.message : "there is no database to keep Lines' GitHub App's key."}`);
  }
}

/** The App's two calls for the Brief's repo: which installation it has there, and that installation's token. Nothing else. */
function briefAppFetch(repo: string, send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const { method, url } = new Request(input, init);
    const mine = (method === "GET" && url === `https://api.github.com/repos/${repo}/installation`) || (method === "POST" && APP_CALLS[0]![1].test(url));
    if (!mine) refuse(`the Brief never asks GitHub for ${method} ${url.split("?")[0]}.`);
    return send(input, init);
  };
}

/** The repo an admin's rules are in, and the branch a yes goes to. */
export interface RulesPlace {
  readonly owner: string;
  readonly repo: string;
  readonly branch: string;
}

/** What reading the rules and giving a yes does, in the one repo: its files, one commit, and that branch or a pull request. */
const RULES_MAY = ({ branch }: RulesPlace): readonly (readonly [method: string, path: string | RegExp])[] => [
  ["GET", `/git/ref/heads/${branch}`],
  ["GET", /^\/git\/commits\/[a-f0-9]{40}$/],
  ["GET", /^\/git\/trees\/[a-f0-9]{40}\?recursive=1$/],
  ["GET", /^\/git\/blobs\/[a-f0-9]{40}$/],
  ["POST", "/git/trees"],
  ["POST", "/git/commits"],
  ["PATCH", `/git/refs/heads/${branch}`],
  ["POST", "/git/refs"],
  ["POST", "/pulls"],
  // Which pull requests are open, so a second yes waits for the first to be merged: two of Lines' own always change the same files.
  ["GET", "/pulls?state=open&per_page=100"],
  // Lines' own GitHub App on the rules repo, for one with no GitHub, by Nate's order of Dec 16, C6: which installation it is.
  ["GET", "/installation"],
];

/**
 * The App's own calls, each with the App's key, before a rules repo may be set: an installation's token, by its number, C6;
 * and the setup page's, Phase D: making the App from its manifest, finding its installation, the repos it was given, and
 * checking a Slack bot token. No list of Slack's channels: the owner's claim picks the Brief's, C12. No other path, method, or host.
 */
const APP_CALLS: readonly (readonly [method: string, url: RegExp])[] = [
  ["POST", /^https:\/\/api\.github\.com\/app\/installations\/\d+\/access_tokens$/],
  ["POST", /^https:\/\/api\.github\.com\/app-manifests\/[A-Za-z0-9_-]{1,100}\/conversions$/],
  ["GET", /^https:\/\/api\.github\.com\/app\/installations(?:\?per_page=\d{1,3})?$/],
  ["GET", /^https:\/\/api\.github\.com\/installation\/repositories(?:\?per_page=\d{1,3}(?:&page=\d{1,4})?)?$/],
  ["POST", /^https:\/\/slack\.com\/api\/auth\.test$/],
];

/** The most issues one question may name: GitHub answers 100 at once, and packages/race asks no more. */
const MOST_AT_ONCE = 100;
const WORDS_OF = (numbers: readonly string[]) => `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name, followRenames: false) { isPrivate ${numbers.map((n) => `i${n}: issue(number: ${n}) { number title body }`).join(" ")} } }`;

/**
 * The one question Lines asks GitHub's GraphQL, Phase H: the words of up to 100 issues of the cases repo, by number, for a race
 * on the cases another race used. GraphQL takes a read and a write at one address, so what is asked is checked whole: the query
 * is built again here from its numbers, and must be the very same. What goes out is what was checked, written again, with the
 * person's own sign-in. Null for anything else: another query, a mutation, another repo, or no sign-in.
 */
async function wordsAsked(request: Request, repo: string | null): Promise<string | null> {
  if (repo === null || request.method !== "POST" || request.url !== "https://api.github.com/graphql" || !/^Bearer \S+$/.test(request.headers.get("authorization") ?? "")) return null;
  let body: unknown;
  try {
    body = JSON.parse(await request.clone().text());
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null || Object.keys(body).sort().join() !== "query,variables") return null;
  const { query, variables } = body as { query: unknown; variables: unknown };
  if (typeof query !== "string" || typeof variables !== "object" || variables === null || Object.keys(variables).sort().join() !== "name,owner") return null;
  const { owner, name } = variables as { owner: unknown; name: unknown };
  if (typeof owner !== "string" || typeof name !== "string" || `${owner}/${name}` !== repo) return null;
  const numbers = [...query.matchAll(/\bissue\(number: ([1-9]\d{0,9})\)/g)].map((m) => m[1]!);
  if (numbers.length === 0 || numbers.length > MOST_AT_ONCE || query !== WORDS_OF(numbers)) return null;
  return JSON.stringify({ query, variables: { owner, name } });
}

/** GitHub's own place in a list, as it gives it: base64, with what a query may not hold written as its code. */
const CURSOR = /^(?:[A-Za-z0-9_-]|%2B|%2F|%3D){1,200}$/;

/**
 * The two questions asked for one with no GitHub, who races on a public repo that Lines' App is not on: the cases repo's closed
 * issues, newest first, by GitHub's search, whose ten pages hold the newest thousand; and, past those, the list by GitHub's own
 * cursor. Phase K, item 24. Search takes any words at one address, so the whole of it is built again here from the repo's name,
 * and must be the very same: no other repo and no other word goes out by it. Neither carries a sign-in, since one who has one
 * reads the list by its pages. So a key is never sent by these, and they show only what anyone may read.
 */
function asksUnsigned({ method, url, headers }: Request, repo: string | null): boolean {
  if (repo === null || !/^[\w.-]+\/[\w.-]+$/.test(repo) || method !== "GET" || headers.has("authorization")) return false;
  const search = `https://api.github.com/search/issues?q=${encodeURIComponent(`repo:${repo} is:issue is:closed`)}&sort=created&order=desc&per_page=100&page=`;
  if (url.startsWith(search)) return /^(?:[1-9]|10)$/.test(url.slice(search.length));
  const after = `https://api.github.com/repos/${repo}/issues?state=closed&per_page=100&after=`;
  return url.startsWith(after) && CURSOR.test(url.slice(after.length));
}

/**
 * The fetch the workbench's rules and races go through. Each call carries a signed-in admin's own GitHub key, so it may
 * reach the one repo the rules are in, and read the issues of the cases repo, by GET or by wordsAsked, in production, and nothing else.
 * One with no GitHub sends no key, and reads that repo's issues by asksUnsigned.
 * For one with no GitHub, Lines' own App asks which installation it has on that repo, and for that installation's token.
 * The setup page makes the App, finds the repos it was given, and checks Slack's bot token, by APP_CALLS alone.
 */
export function rulesFetch(place: () => RulesPlace | null, issues: () => string | null, env: () => Env = linesEnv, send: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const why = whyNotReal(env());
    if (why !== null) refuse(`${why} No one signs in from here.`);
    const request = new Request(input, init);
    const { method, url } = request;
    const words = await wordsAsked(request, issues());
    // The asker's own stop goes with it, so a question they have given up on does not stay open. Never the stop of the Request made
    // here: nothing holds on to that one, so it can be cleared from memory while the question waits, and then it stops nothing.
    const signal = (init?.signal === undefined && input instanceof Request ? input.signal : init?.signal) ?? null;
    if (words !== null) return send(url, { method, redirect: "error", headers: request.headers, body: words, signal });
    // Never on to where GitHub may send it: a repo that moved is not the one that was named.
    if (asksUnsigned(request, issues())) return send(url, { method, redirect: "error", headers: request.headers, signal });
    const read = `https://api.github.com/repos/${issues()}`;
    const appCall = APP_CALLS.some(([m, may]) => m === method && may.test(url));
    if (!appCall && (issues() === null || method !== "GET" || !(url === read || (url.startsWith(`${read}/issues?`) && /\/issues\?state=closed&per_page=100&page=\d+$/.test(url))))) {
      const at = place() ?? refuse("the repo the rules are in is not set.");
      const base = `https://api.github.com/repos/${at.owner}/${at.repo}`;
      const path = url.startsWith(`${base}/`) ? url.slice(base.length) : null;
      if (path === null || !RULES_MAY(at).some(([m, may]) => m === method && (typeof may === "string" ? may === path : may.test(path)))) refuse(`the workbench never asks for ${method} ${url.split("?")[0]}.`);
    }
    return send(input, init);
  };
}
