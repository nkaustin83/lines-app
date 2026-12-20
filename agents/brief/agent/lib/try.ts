// A visitor's try: an issue they type, asked of each signed rule, and what the dial would do with each answer.
// It decides and never applies. Nothing it can reach posts to Slack, writes to GitHub, runs a tool, or undoes one:
// test/try.test.ts holds every file this one leads to. Nothing a visitor types is kept, logged, or sent back.
import { decide, doesNothing, type CallLogEntry, type Store } from "@eve-lines/lane";
import { createGateway, type Experimental_DecisionModel as DecisionModel } from "ai";
import { z } from "zod";

import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { askingFor, signedRules, type Asking } from "./lane";
import { refusalOf, watching } from "./refused";
import { theStore, theTries } from "./store";
import { hourOf, TRIES_AN_HOUR, visitorOf } from "./tries";
import type { Env } from "./where";

const Typed = z.strictObject({ title: z.string().trim().min(1).max(200), body: z.string().max(2000).default("") });

/** Well past 2,200 characters with every one escaped. */
const MOST_READ = 20_000;

const DIAL = { sure: "file", likely: "suggest", unsure: "ask" } as const;

export interface Tried {
  readonly rule: string;
  /** Null when no model answered. */
  readonly pick: string | null;
  readonly score: number | null;
  /** What the dial does with it, or nothing, for a Flag's sure no. A try does none of them. */
  readonly does: (typeof DIAL)[keyof typeof DIAL] | "nothing";
}

function say(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

async function typedIn(request: Request): Promise<z.infer<typeof Typed> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MOST_READ) return null;
  const text = await request.text();
  if (text.length > MOST_READ) return null;
  try {
    return Typed.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The other sites whose pages may call this: LINES_TRY_SITES, each an origin such as https://www.example.com. */
function sites(env: Env): ReadonlySet<string> {
  return new Set((env.LINES_TRY_SITES ?? "").split(",").map((site) => site.trim()).filter((site) => site !== "" && URL.parse(site)?.origin === site));
}

/** The one listed site a request came from, or null. */
function siteOf(request: Request, env: Env): string | null {
  const origin = request.headers.get("origin");
  return origin !== null && sites(env).has(origin) ? origin : null;
}

/** True when a page on another site sent this, and that site is not listed. */
function fromElsewhere(request: Request, env: Env): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return request.headers.get("sec-fetch-site") === "cross-site";
  if (sites(env).has(origin)) return false;
  return URL.parse(origin)?.host !== (request.headers.get("host") ?? new URL(request.url).host);
}

/** The answer, as the one listed site it came from may read it. No other site is named, and none is let in by a star. */
function forSite(response: Response, request: Request, env: Env, preflight = false): Response {
  const headers = new Headers(response.headers);
  headers.append("vary", "Origin");
  const site = siteOf(request, env);
  if (site !== null) {
    headers.set("access-control-allow-origin", site);
    headers.set("access-control-expose-headers", "Retry-After");
    if (preflight) {
      headers.set("access-control-allow-methods", "POST");
      headers.set("access-control-allow-headers", "Content-Type");
      headers.set("access-control-max-age", "600");
    }
  }
  return new Response(response.body, { status: response.status, headers });
}

/**
 * How a visitor's try asks a rule: of the model its signed line names, paid for by LINES_TRY_KEY alone, the Gateway
 * key that carries the monthly budget. With no such key there is no try: it never falls back to the Brief's own
 * sign-in, which that budget does not cover.
 *
 * This is the second guard on the owner's money, behind canPay, by the orchestrator's order of Dec 19, and it holds alone: with no
 * key it gives no model, since a gateway made with none, or a model given by its name, would pay with the owner's own.
 */
export async function tryAsking(rule: Parameters<typeof askingFor>[0], env: Env): Promise<Asking> {
  const asking = await askingFor(rule, new Set());
  if (asking.line === null) return asking;
  // A spike's mock is a model in this process. Any model by its name is not.
  if (env.LINES_SPIKE === "1") return typeof asking.model === "string" ? { model: null, line: null } : asking;
  const apiKey = settingOf(env, "LINES_TRY_KEY");
  if (apiKey === undefined) return { model: null, line: null };
  return { model: createGateway({ apiKey }).decisionModel(asking.line.model), line: asking.line };
}

/** True when there is a way to pay for a try: its own key, or a spike's mock. */
function canPay(env: Env): boolean {
  return env.LINES_SPIKE === "1" ? ["mock", "off"].includes(env.LINES_DECISION_MODEL ?? "") : settingOf(env, "LINES_TRY_KEY") !== undefined;
}

/** What a try may do with the store: log what a call cost, marked as a visitor's. It keeps no ticket. */
function logOnly(store: Store): Store {
  const only: Pick<Store, "put" | "logCall"> = {
    put() {},
    async logCall(entry: CallLogEntry) {
      try {
        await store.logCall({ ...entry, visitor: true });
      } catch (error) {
        // The answer is already paid for. Losing its line in the log is no reason to lose it.
        console.error(`A try's cost was not logged: ${error instanceof Error ? error.name : "unknown"}`);
      }
    },
  };
  return only as Store;
}

export interface TryOptions {
  readonly env?: Env;
  readonly now?: Date;
  /** For a test: the model every rule is asked of. */
  readonly model?: DecisionModel | null;
}

/** A browser asking, before it sends a try from another site, whether it may. */
export function answerPreflight(request: Request, env: Env = process.env): Response {
  if (env.LINES_TRY !== "1") return new Response("Not found", { status: 404 });
  return forSite(new Response(null, { status: siteOf(request, env) === null ? 403 : 204 }), request, env, true);
}

export async function answerTry(request: Request, options: TryOptions = {}): Promise<Response> {
  const env = options.env ?? process.env;
  return forSite(await answer(request, env, options), request, env);
}

async function answer(request: Request, env: Env, options: TryOptions): Promise<Response> {
  const now = options.now ?? new Date();
  if (env.LINES_TRY !== "1") return new Response("Not found", { status: 404 });
  if (fromElsewhere(request, env)) return say(403, { error: "A page on another site cannot use this." });
  // A page elsewhere can send a plain form without asking first. It cannot send JSON.
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return say(415, { error: "Send JSON." });
  const typed = await typedIn(request);
  if (typed === null) return say(400, { error: "Send a title of 1 to 200 characters, and a body of at most 2,000." });
  const salt = settingOf(env, "LINES_TRY_SALT");
  if (salt === undefined || (options.model === undefined && !canPay(env))) return say(503, { error: "Trying it is not set up yet." });

  try {
    // Counted before any model is called.
    const hour = hourOf(now);
    const tries = await (await theTries()).count(visitorOf(request.headers, salt, hour), hour);
    if (tries > TRIES_AN_HOUR) {
      const wait = 3600 - (now.getUTCMinutes() * 60 + now.getUTCSeconds());
      return say(429, { error: `That is ${TRIES_AN_HOUR} tries this hour. Try again when the hour is up.` }, { "retry-after": String(wait) });
    }
    // Each call's outcome is seen, so a call the Gateway refused is said in words a visitor can act on.
    const calls: CallLogEntry[] = [];
    const store = watching(logOnly(await theStore()), (entry) => calls.push(entry));
    const state = { title: typed.title, body: typed.body };
    const rules = await Promise.all(
      signedRules().map(async (rule): Promise<Tried> => {
        const asking = await tryAsking(rule, env);
        const model = options.model === undefined ? asking.model : options.model;
        // Zero retention whatever the line says: a signed exception covers the owner's cases, and never a visitor's words.
        const { reading, result } = await decide({ job: rule, subject: "a visitor's try", state, model, line: asking.line, store, zeroDataRetention: true });
        const sureNo = result.band === "sure" && reading.pick !== null && doesNothing({ form: rule.form, pick: reading.pick });
        return { rule: rule.id, pick: reading.pick, score: reading.probability, does: sureNo ? "nothing" : DIAL[result.band] };
      }),
    );
    const refused = refusalOf(calls);
    if (refused !== null) return say(502, { error: refused });
    return say(200, { rules });
  } catch (error) {
    // The error's name alone. A message could quote what was typed.
    console.error(`A try failed: ${error instanceof Error ? error.name : "unknown"}`);
    return say(503, { error: "That did not work. Try again in a minute." });
  }
}
