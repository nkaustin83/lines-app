// The hosted workbench's routes. An admin who is signed in reads the rules from their own repo on GitHub, and a yes there
// is a commit in it, or a pull request when LINES_RULES_VIA is pr, by packages/rules, with the admin's own GitHub token. Nothing
// else writes: not this server's keys, and not a model. A visitor gets none of it.
//
// It imports nothing that is not node's own: packages/rules is handed to it, by the channel that serves it in agents/brief.
import type { Admin, Env, Outside } from "./sign-in.ts";
import { wayRoutes } from "./ways.ts";
import { draftRoutes } from "./drafts.ts";
import { draftedBy } from "./names.ts";
import { agentRoutes, type RulesOn } from "./agent-routes.ts";
import { agentAuthRoutes } from "./agent-sign-in.ts";
import { keptRoutes } from "./kept.ts";
import { commentRoutes, forgetGone } from "./comments.ts";
import { peopleRoutes, type PeoplePool } from "./people.ts";
import { type AppPool, appKeyRoutes, appToken } from "./app-token.ts";
import { clashOf, openPulls } from "./pulls.ts";
import { type RaceKit, raceRoutes } from "./race.ts";
import { type ReadKit, readRoutes } from "./read-routes.ts";
import { behindOf, runningRoutes } from "./running.ts";
import { setupRoutes } from "./setup/hosted-setup.ts";
import { asking, LOOK_AGAIN, MOVED, READ_AGAIN, type Step, stepOf, trouble } from "./trouble.ts";
import type { SettingsPool } from "./settings.ts";
import { admin, AT, callback, member, enterCode, NOT_PROVED_YES, refused, ROUTES, sendCode, signIn, signOut, who } from "./sign-in.ts";

/** What packages/rules gives, as docs/lanes/engine.md says it. */
export type Texts = Readonly<Record<string, string>>;
type Result = { ok: true; files: Record<string, string | null>; message: string } | { ok: false; why: string; stale?: boolean };
/**
 * `via` says the yes was given here, by the owner signed in: Nate's answer on hosted-yes. Nothing but these routes sets it. `proved` says
 * the handle is this person's by GitHub's number, or they are a Lines account by its id: Account.proved, agreed with the engine, Dec 20.
 */
type Given = { by: string; at: string; typed?: string; via: "hosted"; proved: true };
export type Rules = {
  giveYes(files: Texts, ask: { kind: string; rule: string; words?: string; line?: unknown; lines?: readonly unknown[] }, given: Given): Promise<Result>;
  /** A rule's words and labels, saved: nothing about an accepted rule changes but where it runs. Left out, where it runs cannot be changed here. */
  saveDraft?(files: Texts, draft: { rule: unknown; labels: unknown }): Promise<Result>;
  /** Whether the running build holds a rule as the repo has it: the engine's, with what RaceKit's running gives. */
  buildHolds?(build: { ruleFiles: readonly unknown[] }, id: string, state: unknown): boolean;
  convert(files: Texts, draft: { rule: never; labels: never }, given: Given): Promise<Result>;
  githubRepo(at: { token: string; owner: string; repo: string; branch: string; pullRequest?: boolean }): {
    read(): Promise<{ files: Texts; at: string }>;
    write(result: Result & { ok: true }, at: string): Promise<{ at: string; url?: string }>;
  };
  /**
   * What lines init does to a rules repo, as packages/rules writes it, so the setup page and the command line cannot drift: the
   * owner's config/owner.json, and the Brief's list when the repo holds it. Phase D, D4. Optional until packages/rules has it.
   */
  ownerChange?(files: Texts, owner: { github: string | null; lines?: string }): Promise<{ ok: true; files: Record<string, string>; message: string } | { ok: false; why: string; same?: true }>;
};
export type Route = { readonly method: "GET" | "POST"; readonly path: string; readonly handler: (request: Request) => Promise<Response> };

export const RULES = `${AT}/rules`;
export const BRIEF_TODAY = `${AT}/brief-today`;
/** The last Brief: when, how many it filed and asked, and each issue's name, never its words. */
export type BriefToday = { at: string | null; filed: number; asked: number; /** A Flag's sure noes: they do nothing, so they are in neither count, and are counted here. */ sureNo?: number; items: readonly { subject: string; rule: string; pick: string | null; filed: boolean }[] };

export const answer = (status: number, body: unknown, headers?: Record<string, string>): Response => Response.json(body, { status, ...(headers ? { headers } : {}) });
export const no = (status: number, why: string, more: object = {}): Response => answer(status, { why, ...more });

/** This Lines' own repo, the one Vercel builds it from, whose rules are the ones it runs. Null where Vercel does not say, as on a machine. */
export function ownRepoOf(env: Env): string | null {
  const [owner, repo] = [env["VERCEL_GIT_REPO_OWNER"], env["VERCEL_GIT_REPO_SLUG"]];
  return owner && repo && /^[A-Za-z0-9._-]+$/.test(owner) && /^[A-Za-z0-9._-]+$/.test(repo) ? `${owner}/${repo}` : null;
}
/** The branch that goes live, as Vercel says it of the build that is live: nothing but a production build knows. */
export const liveBranchOf = (env: Env): string | null => (env["VERCEL_ENV"] === "production" ? env["VERCEL_GIT_COMMIT_REF"] || null : null);
/**
 * Where the rules are kept in a repo that is not this Lines' own: then it runs none of them, since it runs the rules it was built with. Null
 * where they are one, whatever the letters' size, as GitHub reads them, and where it is not known which is its own.
 */
export function elsewhereOf(env: Env): { kept: string; own: string } | null {
  const [at, own] = [repoOf(env), ownRepoOf(env)];
  const kept = at && `${at.owner}/${at.repo}`;
  return kept && own && kept.toLowerCase() !== own.toLowerCase() ? { kept, own } : null;
}
/** The repo this Lines' rules are in, which need not be the one the Brief reads, LINES_REPO, and how a yes goes into it. Null when the settings do not say, or say it wrong. */
export function repoOf(env: Env): { owner: string; repo: string; branch: string; via: "commit" | "pr" } | null {
  const [owner, repo, ...more] = env["LINES_RULES_REPO"]?.split("/") ?? [env["VERCEL_GIT_REPO_OWNER"], env["VERCEL_GIT_REPO_SLUG"]];
  const branch = env["LINES_RULES_BRANCH"] ?? env["VERCEL_GIT_COMMIT_REF"];
  const via = env["LINES_RULES_VIA"] ?? "commit";
  const plain = (s: string | undefined): s is string => !!s && /^[A-Za-z0-9._-]+$/.test(s) && !/^\.+$/.test(s);
  if (!plain(owner) || !plain(repo) || more.length || !branch || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch) || branch.includes("..")) return null;
  return via === "commit" || via === "pr" ? { owner, repo, branch, via } : null;
}

const NOT_SET = "This Lines does not know which GitHub repo its rules are in. Its owner sets LINES_RULES_REPO and LINES_RULES_BRANCH, or LINES_RULES_VIA, on Vercel. Nothing changed.";
const SIGN_IN_AGAIN = "Your GitHub sign-in has ended. Sign in again. Nothing changed.";
const NO_GITHUB = "GitHub is not a way into your account, and this Lines does not write for you through its own GitHub App: its owner keeps no key for it, or set own tokens only. Add GitHub in Settings, Integrations, or ask the owner. Nothing changed.";

export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FINGERPRINT = /^sha256:[a-f0-9]{64}$/;
/** Far more than a rule's words. */
const MOST = 100_000;

type Asked = { do: "where"; id: string; runs: "brief" | "asked" } | { do: "convert"; id: string; draft: { rule: never; labels: never } } | { do: "off" | "on" | "reopen"; id: string } | { do: "undo" | "delete"; id: string; words: string };

/** What the page sent, or null when it is not a plain object of a plain size. */
export async function bodyOf(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MOST) return null;
  const text = await request.text();
  if (text.length > MOST) return null;
  try {
    const b = JSON.parse(text) as unknown;
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What the page asked, or null when it is not a press Lines knows. Whether the rule fits its shape is for packages/rules. */
async function askedOf(request: Request): Promise<Asked | null> {
  const b = await bodyOf(request);
  if (!b) return null;
  if (b["do"] === "convert") {
    const rule = b["rule"] as { id?: unknown; draftedBy?: unknown } | null;
    const labels = b["labels"];
    if (!rule || typeof rule !== "object" || typeof rule.id !== "string" || !SLUG.test(rule.id) || !labels || typeof labels !== "object") return null;
    return { do: "convert", id: rule.id, draft: { rule: (typeof rule.draftedBy === "string" ? { ...rule, draftedBy: draftedBy(rule.draftedBy) } : rule) as never, labels: labels as never } };
  }
  const id = b["rule"];
  if (typeof id !== "string" || !SLUG.test(id)) return null;
  if (b["do"] === "where") return b["runs"] === "brief" || b["runs"] === "asked" ? { do: "where", id, runs: b["runs"] } : null;
  if (b["do"] === "off" || b["do"] === "on" || b["do"] === "reopen") return { do: b["do"], id };
  if ((b["do"] === "undo" || b["do"] === "delete") && typeof b["words"] === "string" && FINGERPRINT.test(b["words"])) return { do: b["do"], id, words: b["words"] };
  return null;
}

/** How long each part of a press took, for the page: the standard Server-Timing header, in ms. It says nothing but times. */
function timings(clock: () => number, step: Step) {
  const parts: string[] = [];
  return {
    async of<T>(name: "read" | "accept" | "commit", work: () => Promise<T>): Promise<T> {
      const from = clock();
      step.doing = name;
      const got = await work();
      parts.push(`${name};dur=${Math.max(0, clock() - from).toFixed(1)}`);
      return got;
    },
    header: () => ({ "server-timing": parts.join(", ") }),
  };
}

/** The time, as a yes records it: to the thousandth, or a line signed within a second of its race would read as signed before it. */
export const timeOf = (now: () => number): string => new Date(now()).toISOString();

/** A person's token, which is kept in the database, as is the key of Lines' own App. */
export const theirToken = (a: Admin, step: Step): Promise<string | null> => {
  step.doing = "token";
  return asking("the database", () => a.token());
};

/** The admin's repo, with their own token, or the answer to give instead. What its door throws is known as GitHub's: server/trouble.ts. */
export function repoDoor(rules: Rules, env: Env, send?: typeof fetch | undefined) {
  const at = async (a: Admin, step: Step = { route: "A read of the rules", doing: "start", next: READ_AGAIN }) => {
    const repo = repoOf(env);
    try {
      const token = await theirToken(a, step);
      if (!repo) return no(500, NOT_SET);
      if (!token) return a.github ? no(401, SIGN_IN_AGAIN, { again: true }) : no(403, NO_GITHUB);
      /** Lines' own pull requests still open, where a yes goes into one: server/pulls.ts. Null where a yes is a commit, GitHub did not say, or no way to ask it was handed in. */
      const open = () => (repo.via === "pr" && send ? openPulls(repo, token, send) : Promise.resolve(null));
      const gitHub = rules.githubRepo({ token, owner: repo.owner, repo: repo.repo, branch: repo.branch, ...(repo.via === "pr" ? { pullRequest: true } : {}) });
      const door: ReturnType<Rules["githubRepo"]> = {
        read: () => ((step.doing = "read"), asking("GitHub", () => gitHub.read())),
        write: (result, from) => ((step.doing = "commit"), asking("GitHub", () => gitHub.write(result, from))),
      };
      return { ...repo, open, door };
    } catch (e) {
      return trouble(e, step);
    }
  };
  return { at };
}

/**
 * Where a rule runs: in the Brief, on each new issue, or only when asked. It is one of its labels and not a word of it, so the rule
 * stays accepted and signed. As the command line's lines runs does it. Nate's order of Dec 18, Phase H, item 10.
 */
async function moveRule(rules: Rules, files: Texts, { id, runs }: { id: string; runs: "brief" | "asked" }, given: Given): Promise<Result> {
  const parsed = (path: string): Record<string, unknown> | null => {
    try {
      const v = JSON.parse(files[path] ?? "null") as unknown;
      return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const [rule, labels, brief] = [parsed(`rules/${id}/rule.json`), parsed(`rules/${id}/labels.json`), parsed("rules/brief.json")];
  if (!rules.saveDraft) return { ok: false, why: "This Lines cannot change where a rule runs yet. Nothing changed." };
  if (!rule || !labels) return { ok: false, why: `There is no rule ${id} here that can be read. Nothing changed.` };
  if (runs === "brief" && !brief) return { ok: false, why: "rules/brief.json does not say which project and workflow the Brief runs. Nothing changed." };
  const { runs: _was, ...rest } = labels;
  const saved = await rules.saveDraft(files, { rule, labels: runs === "asked" ? { ...rest, runs } : { ...rest, project: brief?.["project"], workflow: brief?.["workflow"] } });
  return saved.ok ? { ...saved, message: `rules/${id}: runs ${runs === "brief" ? "in the Brief" : "only when asked"}, by ${given.by} at ${given.at}` } : saved;
}

/** The last Brief, as the runs lane's reader gives it: the issue's name only, never its words, and at most 30 items. */
function briefRoute(read: () => Promise<BriefToday>, outside: Outside) {
  return member(async () => {
    try {
      const b = await read();
      return answer(200, { at: b.at, filed: b.filed, asked: b.asked, ...(typeof b.sureNo === "number" ? { sureNo: b.sureNo } : {}), items: b.items.slice(0, 30).map((i) => ({ subject: i.subject, rule: i.rule, pick: i.pick, filed: i.filed })) });
    } catch {
      return no(503, "Lines could not read the last Brief.");
    }
  }, outside);
}

/** Everything the hosted workbench answers. The channel in agents/brief serves each as it is. `race` and `pool` are there where there is a database. */
export function hostedRoutes(rules: Rules, given: Outside & { now?: () => number; /** Times a press's parts, in ms. */ clock?: () => number; race?: RaceKit; pool?: () => PeoplePool; /** What carries every call to GitHub and Slack: outside.ts's door, in agents/brief. */ send?: typeof fetch; /** The runs lane's prefilled Slack app link, for the setup page. */ slackLink?: (address: string) => string; /** The last Brief, from the Brief's own store, by the runs lane's reader: Nate's shell order, Part 2. */ briefToday?: () => Promise<BriefToday>; /** The rules the ask tool answers now, by name, in its own order: Phase J. */ rulesOn?: RulesOn; /** The token check and this build, for an application that only reads: read-routes.ts. */ reads?: ReadKit; /** The Env as Vercel has it, under the saved settings, when `env` is settingsEnv's: what a setting is saved against. */ base?: Env }): Route[] {
  const { env, now = () => Date.now(), clock = () => performance.now() } = given;
  const base = given.pool ?? given.race?.pool;
  const rulesAt = repoOf(env);
  // One with no GitHub writes through Lines' own GitHub App, where the owner kept its key: C6. Never by another person's token.
  const outside = { ...given, ...(!given.appToken && base && rulesAt ? { appToken: () => appToken(env, base as () => AppPool, rulesAt, given.send ? { send: given.send } : {}) } : {}) };
  const { at } = repoDoor(rules, env, given.send);

  const behind = behindOf(given.race, rules);
  const read = admin(async (request, a) => {
    const step = stepOf(request, READ_AGAIN);
    const repo = await at(a, step);
    if (repo instanceof Response) return repo;
    try {
      const got = await repo.door.read();
      // After the branch, never beside it: a merge between the two would show a rule as accepted and its pull request as still open.
      const pulls = await repo.open();
      // Only what Rules reads, whatever else the package may hold.
      const files = Object.fromEntries(Object.entries(got.files).filter(([path]) => path.startsWith("rules/") && path.endsWith(".json")));
      // A rule the owner deleted takes its comments with it, however it was deleted: shell Part 6.
      const talkPool = outside.pool ?? outside.race?.pool;
      if (talkPool) await forgetGone(talkPool as () => PeoplePool, files).catch(() => undefined);
      // Rules kept in another repo are in no build of this Lines, so none is on its way, and the page says so in place of "updating".
      const away = elsewhereOf(env);
      const waits = away ? null : await behind(got.files, got.at).catch(() => null);
      return answer(200, { files, ...(waits ? { behind: waits } : {}), ...(away ? { elsewhere: away } : {}), ...(pulls ? { pulls } : {}), at: got.at, repo: `${repo.owner}/${repo.repo}`, branch: repo.branch, via: repo.via });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  const press = admin(async (request, a) => {
    const asked = await askedOf(request);
    if (!asked) return no(400, "That is not a press Lines knows. Nothing changed.");
    if (asked.do === "where" && a.role !== "owner") return no(403, "Only this Lines' owner says where a rule runs. Nothing changed.");
    if (!a.proved) return no(403, NOT_PROVED_YES);
    const step = stepOf(request, LOOK_AGAIN);
    const repo = await at(a, step);
    if (repo instanceof Response) return repo;
    // Who pressed, and when, are the server's to say, never the page's.
    const given: Given = { by: a.handle, at: timeOf(now), via: "hosted", proved: true };
    try {
      const clash = clashOf(await repo.open(), asked.id);
      if (clash) return clash;
      const took = timings(clock, step);
      const before = await took.of("read", () => repo.door.read());
      const result = await took.of("accept", () => (asked.do === "where" ? moveRule(rules, before.files, asked, given) : asked.do === "convert" ? rules.convert(before.files, asked.draft, given) : rules.giveYes(before.files, { kind: asked.do, rule: asked.id, ...("words" in asked ? { words: asked.words } : {}) }, given)));
      if (!result.ok) return result.stale === true ? no(409, MOVED, { stale: true }) : no(409, result.why);
      const saved = await took.of("commit", () => repo.door.write(result, before.at));
      return answer(200, { at: saved.at, url: saved.url ?? null, via: repo.via }, took.header());
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);

  const pool = outside.pool ?? outside.race?.pool;
  // The sign-in counts codes for each address in the same database.
  const signing = { ...outside, pool };
  return [
    { method: "GET", path: ROUTES.in, handler: (r) => signIn(r, outside) },
    { method: "GET", path: ROUTES.back, handler: (r) => callback(r, outside) },
    { method: "GET", path: ROUTES.backGoogle, handler: (r) => callback(r, outside) },
    { method: "POST", path: ROUTES.code, handler: (r) => sendCode(r, signing) },
    { method: "POST", path: ROUTES.enter, handler: (r) => enterCode(r, signing) },
    { method: "GET", path: ROUTES.refused, handler: async () => refused() },
    { method: "POST", path: ROUTES.out, handler: (r) => signOut(r, outside) },
    { method: "GET", path: ROUTES.who, handler: (r) => who(r, outside) },
    { method: "GET", path: RULES, handler: read },
    { method: "POST", path: RULES, handler: press },
    // The ways a person may come in by, and the presses that add one or take it off: Phase K.
    ...(pool ? wayRoutes(pool, outside) : []),
    ...(pool ? peopleRoutes(pool, outside) : []),
    ...(pool ? draftRoutes(pool, outside) : []),
    // The applications a person connected, a key for one, and Disconnect: Phase J.
    ...(pool ? agentRoutes(pool, outside, given.rulesOn) : []),
    // The sign-in server for agents: authorize, token, Allow, revoke, keys, and its metadata. Nothing else of it is mounted.
    ...(pool ? agentAuthRoutes(outside, pool) : []),
    // What an application that only reads may read, and nothing else is: Nate's Pick 2 of Dec 20. Only where the channel hands in the check.
    ...(pool && given.reads ? readRoutes(given.reads, pool, outside, given.briefToday) : []),
    // What each person keeps for themselves, their own alone: shell Part 5.
    ...(pool ? keptRoutes(pool, outside) : []),
    // Each rule's comments, for anyone signed in: shell Part 6.
    ...(pool ? commentRoutes(pool, outside) : []),
    // The last Brief, for At a glance: read only, for anyone the owner said yes to.
    ...(given.briefToday ? [{ method: "GET" as const, path: BRIEF_TODAY, handler: briefRoute(given.briefToday, outside) }] : []),
    ...(pool ? appKeyRoutes(pool as () => AppPool, outside) : []),
    // The setup page, Phase D: only where there is a database to keep what it sets.
    ...(pool ? setupRoutes(outside, { pool: pool as () => SettingsPool, base: given.base ?? env, send: given.send ?? fetch, slackLink: given.slackLink, rules }) : []),
    ...(outside.race ? raceRoutes(outside.race, rules, { ...outside, now }) : []),
    // Which rules the running build does not hold yet: Phase H.
    ...(outside.race ? runningRoutes(behind, rules, outside) : []),
  ];
}
