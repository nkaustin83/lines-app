// The owner's signed rules, asked over eve's MCP channel by an application a person connected: one that signed in, at
// /eve/v1/mcp, or one with a key, at /eve/v1/mcp-key. One tool, ask, with no model turn. Nate's G2 redo order, Dec 18: the agent signs in through Lines, the person's role is read again on every
// call, and the tool is made from the one list every yes writes, so it can never fall out of step.
//
// Who is calling is the workbench's to say, by one function for each way in. callerAt checks an access token, keyCallerAt a key,
// and both that the person has not pressed Disconnect, and that they are still let in. This file holds what comes after: the caller as eve takes one, what a
// rule answers, and what the tool says of itself.
import { decide, formOf, optionList, type CallLogEntry, type FlagLines, type Job, type Line, type Store } from "@eve-lines/lane";
import type { Experimental_DecisionModel as DecisionModel } from "ai";
import { HttpError } from "eve/channels/auth";

import type { Connection, Outcome } from "../../../../apps/workbench/server/asks.ts";
import { aboutACall, type Prices } from "./prices";
import { StoreError } from "./store";

/** What marks a call that came over MCP, so a tool can tell it from the Brief's own. */
export const AGENT_AUTHENTICATOR = "lines-agent";

/** A signed-in person's agent, as the workbench's callerAt gives it. */
export interface AgentCaller {
  readonly userId: string;
  readonly handle: string;
  readonly role: string;
  readonly clientId: string;
}

/** A key's own person, as the workbench's keyCallerAt gives it. The key itself is never in it. */
export interface KeyCaller {
  readonly userId: string;
  readonly handle: string;
  readonly role: string;
  readonly keyId: string;
  /** What the person named it. */
  readonly name: string;
}

/** What a check says where it lets no one in. "ended" and "waits": Lines looked, and the answer is no. "unread": it could not look. */
export type NotIn = "ended" | "waits" | "unread";

/** What an application is told where Lines could not look: true of a silent database and of a fault of Lines' own. */
export const COULD_NOT_CHECK = "This Lines could not check who is asking. Nothing was asked. Ask again in a minute.";
/**
 * How long a check may take in all. Each question to a silent database has its own limit, but a check asks several, one after another, and the
 * first in a copy waits out the sign-in library's own start as well: 24 seconds, measured on Dec 24. A key's check is 14 without that.
 */
const CHECK_MS = 15_000;
const couldNotCheck = () => new HttpError(503, { code: "unread", message: COULD_NOT_CHECK, headers: { "retry-after": "60" } });

/**
 * eve's AuthFn for a channel, around one of the workbench's checks. Only a caller is let in, never a word and never a throw, and eve
 * answers before any tool is listed or run. The orchestrator's rule of Dec 24:
 * - 401, by null, only where Lines looked and the answer is no. An application may then throw its key away, or start a new sign-in.
 * - 503, and no offer of a sign-in, for everything else that goes wrong, a fault of Lines' own among it: the key may be as good as ever.
 * - A Lines with no database, or one that may not reach it, is a 401. No one can hold a key to it, and a minute would not help.
 *
 * eve does not tell a tool which channel it was called on, so the way in, and which application it is, go with the caller.
 */
function letIn<Caller extends { readonly userId: string; readonly role: string }>(what: string, check: (request: Request) => Promise<Caller | NotIn>, of: (who: Caller) => Readonly<Record<string, string>>) {
  return async (request: Request) => {
    let who: Caller | NotIn | "late";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // It only reads, so one that is late is left to end by itself, and lets no one in.
      who = await Promise.race([check(request), new Promise<"late">((late) => void (timer = setTimeout(late, CHECK_MS, "late")))]);
    } catch (error) {
      // The name alone: a message could quote a token, a key or a query.
      console.error(`${what} could not be checked: ${error instanceof Error ? error.name : "unknown"}`);
      if (error instanceof StoreError) return null;
      throw couldNotCheck();
    } finally {
      clearTimeout(timer);
    }
    if (who === "unread" || who === "late") {
      console.error(`${what} could not be checked${who === "late" ? ` in ${CHECK_MS / 1000} seconds` : ""}.`);
      throw couldNotCheck();
    }
    if (typeof who === "string") return null;
    return { authenticator: AGENT_AUTHENTICATOR, principalId: who.userId, principalType: "user", attributes: { role: who.role, ...of(who) } };
  };
}
export const agentAuth = (check: (request: Request) => Promise<AgentCaller | NotIn>) => letIn("An agent's sign-in", check, (who) => ({ way: "signed-in", id: who.clientId }));
export const keyAuth = (check: (request: Request) => Promise<KeyCaller | NotIn>) => letIn("A key", check, (who) => ({ way: "key", id: who.keyId, name: who.name }));

/**
 * The check, with where a stranger's agent is sent to sign in: eve tells it, in a 401 and at /.well-known/oauth-protected-resource.
 * eve's oauthResource throws on an address that is not https, or not this machine's own, and it is called as Lines loads, where
 * a throw would stop Slack and the workbench too. So with no address, or one it will not have, the check stands alone: every
 * agent gets a plain 401, and the rest of Lines is as it was.
 */
export function whereToSignIn<A>(check: A, at: { readonly issuer: string; readonly resource: string; readonly scopes: readonly string[] } | null, oauthResource: (check: A, at: { issuer: string; resource: string; scopes: string[] }) => A): A {
  if (at === null) return check;
  try {
    return oauthResource(check, { issuer: at.issuer, resource: at.resource, scopes: [...at.scopes] });
  } catch {
    console.error("This Lines' address cannot be used for an agent's sign-in, so no coding agent can connect. It must be an https address.");
    return check;
  }
}

/** A tool's context, as far as it says who is calling. */
type Calling = { readonly session?: { readonly auth?: { readonly current?: { readonly authenticator?: string; readonly principalId?: string; readonly attributes?: Readonly<Record<string, unknown>> } | null } } } | undefined;

/** True when an application a person connected is calling, over MCP, by either way in. */
export function byAgent(ctx: Calling): boolean {
  return ctx?.session?.auth?.current?.authenticator === AGENT_AUTHENTICATOR;
}

/** Which application it is, or null when no connected one is calling. */
export function askerOf(ctx: Calling): Connection | null {
  const who = byAgent(ctx) ? ctx?.session?.auth?.current : null;
  const { way, id, name } = who?.attributes ?? {};
  if (typeof who?.principalId !== "string" || typeof id !== "string" || (way !== "key" && way !== "signed-in")) return null;
  return { way, id, userId: who.principalId, ...(typeof name === "string" ? { name } : {}) };
}

/** Why the Brief's own tools refuse an agent: they keep tickets, spend on the Brief's day, or file labels. eve lists every tool or none. */
export const NOT_OVER_MCP = "This tool is the Brief's own. Over MCP, use ask.";

/** The ask tool is for a connected application alone, so the Brief's own chat never spends on it. */
export const ONLY_OVER_MCP = "ask answers only over MCP, to an application a person connected.";

/** What every answer says beside the answer itself. */
interface Told {
  readonly rule: string;
  readonly status: "answered";
  readonly band: "sure" | "likely";
  readonly model: string;
  readonly costUsd: number | null;
}

export type RuleAnswer =
  /** A Sort: the option it picked, and its score. */
  | (Told & { readonly pick: string; readonly score: number })
  /** A Flag: yes or no, and how likely yes is, whichever it answered. */
  | (Told & { readonly answer: "yes" | "no"; readonly likelyYes: number })
  /** A Rate: the level, its place counted from 1, the lowest, among how many, and its score. */
  | (Told & { readonly level: string; readonly place: number; readonly of: number; readonly score: number })
  | { readonly rule: string; readonly status: "approval required" | "not on" | "too many asks"; readonly why: string; readonly costUsd: number | null };

/** How an ask ended, for its row: the model asked, if one was, and what it cost. A null cost was not reported, and is never 0. */
export interface CallEnded {
  readonly model: string | null;
  readonly outcome: Outcome;
  readonly costUsd: number | null;
}

/**
 * Why an ask is left to a person, in one of two sentences, by the `floor` of band()'s result. Planning's answers of Dec 20, B27.
 *
 * COULD_NOT_ANSWER, at the floor: no model on, no line open, no score, or another model than the one signed for. Each is found
 * before a side is looked at, so it says nothing of the issue, and it says so: an agent must not read it as a close call.
 *
 * NOT_SETTLED, where the rule looked: a score under the line, or a Flag's side with no line. They say the same words, since one of
 * them told which side a Flag had answered, and an agent that hears the lean can act on it.
 *
 * What no words can hide is that a Flag left to a person was not settled by the line of the side it answered. A side answers only
 * from 0.5 up, so one whose call line is at 0.5 or under is never left. From that an application can work out the other side:
 * - one side signed, at 0.5 or under: every time;
 * - one side signed, above 0.5: often;
 * - both signed, one at 0.5 or under and the other above it: every time;
 * - both signed, both above 0.5 and not at the same line: sometimes, the side with the higher line. The farther apart the two
 *   lines are, the surer the guess.
 * The Rules page tells the owner.
 */
export const COULD_NOT_ANSWER = "This rule could not answer, so a person decides. That says nothing about the issue.";
export const NOT_SETTLED = "No signed line settles this one, so a person decides.";

const NONE = "No rule is signed and on in this Lines yet.";
const named = (ids: readonly string[]) => (ids.length === 0 ? NONE : `The rules signed and on: ${ids.join(", ")}.`);

/** A name that is no signed rule, or one that is off. Nothing is called, and the name is not said back past 64 characters. */
export const notOn = (name: string, ids: readonly string[]): RuleAnswer => ({ rule: name.slice(0, 64), status: "not on", why: `No rule of that name is signed and on. ${named(ids)}`, costUsd: 0 });

/**
 * Ask one rule about one issue, at its signed lines. Nothing is kept: no ticket, and no line in the Brief's call log, so a
 * call here never counts toward the Brief's day. One log line says the rule, the model, the cost and how it ended, never
 * who asked or a word of the issue. `ended` is told the same, for the ask's own row, whether this answers or throws.
 */
export async function askRule(job: Job, state: { readonly title: string; readonly body: string }, asking: { readonly model: DecisionModel | null; readonly line: Line | FlagLines | null }, abortSignal?: AbortSignal, ended: (how: CallEnded) => void = () => {}): Promise<RuleAnswer> {
  if (asking.model === null || asking.line === null) {
    console.log(`MCP: ${job.id}, no model called, approval required.`);
    ended({ model: null, outcome: "approval required", costUsd: 0 });
    return { rule: job.id, status: "approval required", why: COULD_NOT_ANSWER, costUsd: 0 };
  }
  const calls: CallLogEntry[] = [];
  const store: Pick<Store, "put" | "logCall"> = { put() {}, logCall: (entry) => void calls.push(entry) };
  // From here a model may have been paid, whatever is thrown.
  const asked = typeof asking.model === "string" ? asking.model : asking.model.modelId;
  ended({ model: asked, outcome: "failed", costUsd: null });
  const { reading, result } = await decide({ job, subject: "a call over MCP", state, model: asking.model, line: asking.line, store, abortSignal });
  const call = calls[0];
  const costUsd = call?.costUsd ?? null;
  const asks = result.band === "unsure" || reading.pick === null || reading.probability === null;
  console.log(`MCP: ${job.id}, ${call?.requestedModel ?? "no model"}, ${costUsd === null ? "cost not reported" : `$${costUsd.toFixed(6)}`}, ${call?.outcome === "answered" ? (asks ? "approval required" : result.band) : (call?.outcome ?? "no call")}.`);
  ended({ model: call?.answeredModel ?? asked, outcome: call?.outcome === "error" ? "failed" : asks ? "approval required" : result.band === "sure" ? "sure" : "likely", costUsd });
  if (call?.outcome === "error") throw new Error(`The model call failed (${call.error ?? "no label"}). Nothing was decided.`);
  if (asks) return { rule: job.id, status: "approval required", why: result.floor ? COULD_NOT_ANSWER : NOT_SETTLED, costUsd };
  const told = { band: result.band === "sure" ? ("sure" as const) : ("likely" as const), model: call?.answeredModel ?? call?.requestedModel ?? asking.line.model, costUsd };
  const [pick, score] = [reading.pick!, reading.probability!];
  if (job.form === "flag") return { rule: job.id, status: "answered", answer: pick === "yes" ? "yes" : "no", likelyYes: reading.probabilities["yes"] ?? (pick === "yes" ? score : 1 - score), ...told };
  if (job.form === "rate") {
    const levels = optionList(job).map((level) => level.id);
    return { rule: job.id, status: "answered", level: pick, place: levels.indexOf(pick) + 1, of: levels.length, score, ...told };
  }
  return { rule: job.id, status: "answered", pick, score, ...told };
}

/** A signed rule that is on, with the model its line names. */
export interface SignedRule {
  readonly job: Job;
  readonly model: string;
}

/** What each type of rule answers, said once, and only for the types there are. */
const ANSWERS = {
  sort: "A Sort answers one option and its score.",
  flag: "A Flag answers yes or no, and likelyYes, how likely yes is.",
  rate: "A Rate answers one level, its place counted from 1, the lowest, and its score.",
} as const;

/** A rule's type, and its words: a Sort's options, a Flag's two answers, or a Rate's levels in order. */
function wordsOf(job: Job): string {
  const form = formOf(job);
  const options = optionList(job).map(({ id, sentence }) => `${id}: ${sentence}`).join(" ");
  const named = { sort: ["a Sort", "Options."], flag: ["a Flag", "Answers."], rate: ["a Rate", "Levels, lowest first."] }[form];
  return `${job.id}, ${named[0]}. ${job.instructions} ${named[1]} ${options}`;
}

/**
 * What the ask tool says it is, for the caller's model. The rules' names and how to ask come first, since a client may cut a
 * long description: Claude Code cuts at 4,096 characters. Then each rule: its type, its question, its options, and about what a
 * call costs.
 */
export function askDescription(rules: readonly SignedRule[], prices: Prices): string {
  const here = new Set(rules.map(({ job }) => formOf(job)));
  const types = (["sort", "flag", "rate"] as const).filter((form) => here.has(form)).map((form) => ANSWERS[form]).join(" ");
  const head = `Ask one of this Lines' signed rules about one issue. ${named(rules.map((r) => r.job.id))} Send the rule's name, and the issue's title and body as they were written. It answers with its band, sure or likely, or "approval required" when a person decides.${types === "" ? "" : ` ${types}`} No generative model runs. Each call is paid from the owner's AI Gateway, and each answer says what it cost.`;
  const each = rules.map(({ job, model }) => [wordsOf(job), aboutACall(job, model, prices)].filter(Boolean).join(" "));
  return [head, ...each].join("\n\n");
}
