// The walk's stand-ins: a GitHub, a database, and a Gateway, all in the page, and this Lines' own server over them. The server is the
// real one, server/hosted.ts and server/race.ts, so what a press does here is what it does on the web. Nothing here is asked of
// the web, and no model is called.
import "node:crypto";

import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { wordsFingerprint } from "@eve-lines/shapes";

import { standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { hostedRoutes } from "../server/hosted.ts";
import type { RaceKit } from "../server/race.ts";
import type { Auth } from "../server/sign-in.ts";
import { owner } from "../src/page.ts";
import { rulesetFiles } from "../src/rules/rule-files.ts";

const ADDRESS = "https://lines.example";
const TOKEN = "made-up-token";
const REPO = { owner, repo: "lines" };

/** What the walk keeps between its screens, for this tab. */
type Kept = { who: string | null; files: Record<string, string> | null; messages: string[]; races: Record<string, unknown>[]; running: string; last: string };
const KEY = "lines-walk";
const kept: Kept = (() => {
  const fresh = { who: null, files: null, messages: [], races: [], running: "the-first", last: "the-first" };
  try {
    return { ...fresh, ...(JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Partial<Kept>) };
  } catch {
    return fresh;
  }
})();
const keep = () => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // A browser that keeps nothing still walks, one screen at a time.
  }
};
export const startOver = () => {
  for (const k of Object.keys(sessionStorage)) if (k.startsWith("lines-walk")) sessionStorage.removeItem(k);
};

// The rules as they are in this repo, with the one a person's owner file says is theirs.
const gitHub = standInGitHub(kept.files ?? { ...rulesetFiles, "config/owner.json": JSON.stringify({ github: owner }) }, { token: TOKEN, ...REPO });

const auth: Auth = {
  async handler() {
    // The only thing asked of Better Auth here is to sign out.
    kept.who = null;
    keep();
    return new Response("{}", { status: 200 });
  },
  api: {
    getSession: async () => (kept.who ? { session: { id: "made-up" }, user: { login: kept.who, githubId: "1" } } : null),
    listUserAccounts: async () => [{ id: "made-up", providerId: "github" }],
    getAccessToken: async () => ({ accessToken: TOKEN }),
  },
};

const MODELS = [
  { id: "made-up/quick-1", usdPerInputToken: 2e-8, usdPerCall: 0, zeroDataRetention: "all" as const },
  { id: "made-up/careful-2", usdPerInputToken: 1.5e-7, usdPerCall: 0, zeroDataRetention: "all" as const },
  { id: "made-up/keeps-3", usdPerInputToken: 4e-8, usdPerCall: 0, zeroDataRetention: "none" as const },
];
const CASES = 150;
type Rule = { id: string; options: { id: string }[]; undo: boolean; outsideEffect: boolean };
const raced = (id: string, right: number, call: number, file: number | null, words: string, rule: string, spentUsd: number) => ({
  id,
  zeroDataRetention: true,
  asked: CASES,
  failed: 0,
  right,
  rightRate: right / CASES,
  lowestRate: right / CASES - 0.06,
  spentUsd,
  why: null,
  line: { rule, model: id, call, file, zeroDataRetention: true, evidence: { model: id, questionFingerprint: words, cases: CASES, rightRate: Number((right / CASES).toFixed(4)), aboveCall: { cases: 128, right: 121 }, aboveFile: file === null ? null : { cases: 104, right: 103 }, askedWith: [], report: "The walk. Made up.", measuredAt: new Date().toISOString() } },
});
const kit = {
  listModels: async () => MODELS,
  closedIssues: async () => ({ from: "private", cases: [] }),
  casesFor: () => [],
  planRace: ({ rule, models }: { rule: Rule; models: typeof MODELS }) => {
    const share = Math.floor(CASES / rule.options.length);
    const priced = models.map((m) => ({ ...m, calls: CASES, usd: m.usdPerInputToken * 900 * CASES }));
    return { plan: { rule, cases: Array.from({ length: CASES }, (_, i) => ({ id: String(i) })), byOption: Object.fromEntries(rule.options.map((o, i) => [o.id, i ? share : CASES - share * (rule.options.length - 1)])), models: priced, calls: CASES * models.length, estimateUsd: priced.reduce((sum, m) => sum + m.usd, 0) } };
  },
  runRace: async ({ rule, models }: { rule: Rule; models: { id: string; usd: number }[] }, { capUsd }: { capUsd: number }) => {
    await new Promise((r) => setTimeout(r, 2500));
    const words = await wordsFingerprint(rule as never);
    const mayFile = rule.undo && !rule.outsideEffect;
    return { run: { models: models.map((m) => (m.id.endsWith("quick-1") ? raced(m.id, 129, 0.71, null, words, rule.id, m.usd * 0.9) : raced(m.id, 142, 0.62, mayFile ? 0.93 : null, words, rule.id, m.usd * 0.9))), spentUsd: models.reduce((sum, m) => sum + m.usd * 0.9, 0), capUsd, stopped: null, cases: {}, rows: [] } };
  },
  lineToSign: (run: { models: { id: string; line: unknown }[] }, model: string) => {
    const line = run.models.find((m) => m.id === model)?.line;
    return line ? { line } : { why: "That race proposes no lines for it." };
  },
  parseRaceRun: (v: unknown) => v,
  readRuleset,
  taps: async () => ({ from: "private", cases: [] }),
  ask: {},
  // The database: a list of races.
  pool: () => ({
    async query(sql: string, values: unknown[] = []) {
      const [id, b, c, d] = values;
      if (sql.startsWith("insert")) kept.races.unshift({ id, rule: b, by: c, cap_usd: d, started_at: new Date().toISOString(), ended_at: null, why: null, run: null });
      if (sql.startsWith("update lines_races set progress")) {
        Object.assign(kept.races.find((r) => r["id"] === id && r["ended_at"] === null) ?? {}, { progress: JSON.parse(String(b)) });
        keep();
      }
      if (sql.startsWith("update lines_races set ended_at = now(), why = $2")) {
        const row = kept.races.find((r) => r["id"] === id);
        Object.assign(row ?? {}, { ended_at: new Date().toISOString(), why: b, run: c ? JSON.parse(String(c)) : null, ...(d ? { progress: JSON.parse(String(d)) } : {}) });
        keep();
        return { rows: row ? [row] : [] };
      }
      if (sql.startsWith("select * from lines_races where id")) return { rows: kept.races.filter((r) => r["id"] === id) };
      return { rows: sql.startsWith("select") ? kept.races : [] };
    },
  }),
} as unknown as RaceKit;

const env: Record<string, string | undefined> = { BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: `${owner}:1`, LINES_RULES_REPO: `${REPO.owner}/${REPO.repo}`, LINES_RULES_BRANCH: "main", LINES_REPO: `${owner}/shop` };
const routes = hostedRoutes({ convert: convert as never, giveYes: giveYes as never, githubRepo: (at) => githubRepo({ ...at, send: gitHub.send }) }, { env, auth: () => auth, race: kit });

/** This Lines' own server, in place of fetch. A browser will not let a page say what it is asking from, so it is said here. */
export const ask = (async (path: string, init: RequestInit = {}) => {
  const method = init.method ?? "GET";
  const route = routes.find((r) => r.path === path.split("?")[0] && r.method === method);
  if (!route) return new Response("{}", { status: 404 });
  env["VERCEL_GIT_COMMIT_SHA"] = kept.running;
  const headers = new Headers(init.headers);
  headers.set("origin", ADDRESS);
  const got = await route.handler({ method, url: ADDRESS + path, headers, text: async () => String(init.body ?? "") } as unknown as Request);
  if (method === "POST" && got.ok) {
    const { at } = ((await got.clone().json().catch(() => ({}))) ?? {}) as { at?: string };
    kept.files = { ...gitHub.files() };
    if (at && /^[a-f0-9]{40}$/.test(at)) {
      kept.messages.unshift(gitHub.messages()[0] ?? "");
      kept.last = at;
      // The deploy that follows, in a few seconds where Vercel takes a minute.
      setTimeout(() => {
        kept.running = at;
        keep();
      }, 5000);
    }
    keep();
  }
  return got;
}) as typeof fetch;

/** Who the stand-in GitHub says is signing in. Only the owner is on the list, as LINES_ADMINS has it. */
export function signInAs(login: string): "in" | "refused" {
  if (login !== owner) return "refused";
  kept.who = login;
  keep();
  return "in";
}

export type Now = { who: string | null; accepted: boolean; raced: boolean; signed: boolean; live: boolean; commits: { message: string }[] };
/** How far the walk has come, for one rule. */
export function now(rule: string): Now {
  const yeses = (() => {
    try {
      return (JSON.parse(gitHub.files()["rules/yeses.json"] ?? "{}") as { yeses?: { kind: string; rule: string }[] }).yeses ?? [];
    } catch {
      return [];
    }
  })();
  const has = (kind: string) => yeses.some((y) => y.rule === rule && y.kind === kind);
  return { who: kept.who, accepted: has("accept"), raced: kept.races.some((r) => r["rule"] === rule && r["run"]), signed: has("sign"), live: kept.last !== "the-first" && kept.running === kept.last, commits: kept.messages.map((message) => ({ message })) };
}
