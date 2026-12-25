// What a route says when something it asked for did not come, and the one line it leaves in the log: a read of the rules, a yes, a race's
// press, a rule's options, labeling, and which rules run. GitHub is named only where GitHub was asked and did not do it, the database only
// where it gave no answer, and anything else is Lines' own. packages/rules and packages/race are the real ones. GitHub, the database and the
// model are made up, so nothing leaves this machine.
import assert from "node:assert/strict";
import { after, before, beforeEach, test, type TestContext } from "node:test";

import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { wordsFingerprint } from "@eve-lines/shapes";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { hostedRoutes, RULES } from "./hosted.ts";
import { madeUpDatabase } from "../review/made-up-database.ts";
import { TOKEN } from "./made-up-auth.mjs";
import { LABELS, MISSED, RACE } from "./race.ts";
import { RUNNING } from "./running.ts";
import type { Auth, Env } from "./sign-in.ts";
import { asking } from "./trouble.ts";
import { type Browser, GITHUB, realLibrary } from "../test/real-library.ts";

const race = (await import(new URL("../../../packages/race/src/index.ts", import.meta.url).href)) as Record<string, (...a: any[]) => any>;

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: "ana:7", LINES_RULES_REPO: "ana/lines", LINES_RULES_BRANCH: "main", LINES_REPO: "ana/shop" };
const AT = "2026-12-10T10:00:00-08:00";
const MODEL = "made-up/sure";
const RULE = { kind: "lines-rule", version: 1, id: "kind-of", question: "Pick what this issue is.", options: [{ id: "bug", sentence: "Something is broken." }, { id: "idea", sentence: "Something new." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "a test", acceptedBy: "ana", acceptedAt: AT };
const ISSUES = [1, 2, 3, 4].map((number) => ({ number, title: "a bug", body: "made up", labels: [{ name: number % 2 ? "bug" : "idea" }] }));
const UUID = "00000000-0000-4000-8000-000000000000";

/** What an error of a driver, or of fetch, may hold in its words, and no answer or log line ever may. */
const SECRET = `${TOKEN} at db.made-up.example, asked select "sealed"`;
const holdsNone = (text: string) => assert.doesNotMatch(text, /gh[a-z]_|made-up\.example|sealed/, text);
const cut = (code = "ECONNRESET") => Object.assign(new Error(SECRET), { code });
/** As fetch says that a line was cut: the code is on its cause. */
const fetchCut = () => new TypeError(`fetch failed: ${SECRET}`, { cause: cut() });
const bug = () => new TypeError(`cannot read ${SECRET}`);

let library: Awaited<ReturnType<typeof realLibrary>>;
let signedIn: Browser;
before(async () => {
  library = await realLibrary({ ...GITHUB, ...ENV });
  signedIn = library.browser();
  await signedIn.comes({ env: { ...GITHUB, ...ENV }, auth: () => library.auth });
});
after(() => library.end());

let gitHub: StandIn;
beforeEach(async () => {
  gitHub = standInGitHub(
    {
      "config/owner.json": JSON.stringify({ github: "ana" }),
      "rules/lists.json": JSON.stringify({ kind: "lines-lists", version: 1, about: "", projects: ["shop"], workflows: ["issues"], types: ["label"] }),
      "rules/kind-of/rule.json": JSON.stringify(RULE),
      "rules/kind-of/labels.json": JSON.stringify({ kind: "lines-rule-labels", version: 1, project: "shop", workflow: "issues", type: "label", tags: [] }),
      "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [{ kind: "accept", rule: "kind-of", by: "ana", at: AT, words: await wordsFingerprint(RULE as never) }] }),
    },
    { token: TOKEN, owner: "ana", repo: "lines" },
  );
});

type Send = (input: string, init?: RequestInit) => Promise<Response>;
type How = {
  /** GitHub, where the rules are asked for or written, and where the cases are read. */ rules?: Send; issues?: Send;
  /** What the database throws at one question, or nothing. Its races are here to change. */ db?: (sql: string, tables: { races: unknown[] }) => unknown;
  /** Signed in through the real sign-in library, by this browser. */ signedIn?: Browser;
  /** Asked for the token of Lines' own App, for one with no GitHub. */ appToken?: () => Promise<string | null>;
  kit?: object; over?: object;
};
const setUp = (t: TestContext, how: How = {}) => {
  const lines: string[] = [];
  t.mock.method(console, "error", (...said: unknown[]) => void lines.push(said.join(" ")));
  const user = how.appToken ? { id: "Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu", name: "Bo", role: "admin" } : { login: "ana", githubId: "7" };
  const auth = {
    handler: async () => new Response(null),
    api: { getSession: async () => ({ session: { id: "s" }, user }), listUserAccounts: async () => [{ id: "a", providerId: "github" }], getAccessToken: async () => ({ accessToken: TOKEN }) },
  } as unknown as Auth;
  const asked: string[] = [];
  // It answers as Postgres does, and throws at a question it does not know: server/race.test.ts asks both the same ones.
  const tables = { races: [], labels: [{ rule: "kind-of", subject: "ana/shop#4", label: "idea", by: "ana", at: AT }] };
  const db = madeUpDatabase(tables);
  const pool = () => ({
    async query(sql: string, values?: unknown[]) {
      asked.push(sql);
      const e = how.db?.(sql, tables);
      if (e) throw e;
      return db.query(sql, values);
    },
  });
  const issues: Send = how.issues ?? (async (url) => Response.json(url.endsWith("/repos/ana/shop") ? { private: true } : url.includes("/issues?") ? ISSUES : {}));
  const ran: unknown[] = [];
  const kit = {
    ...race,
    listModels: async () => [{ id: MODEL, usdPerInputToken: 1e-8, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" }],
    closedIssues: (repo: string, { token }: { token: string }, most?: number) => race["closedIssues"]!(repo, { token, send: issues }, most),
    runRace: async (...a: unknown[]) => (ran.push(a), { run: { models: [], rows: [] } }),
    readRuleset, pool, ask: () => undefined, running: () => ({ ruleFiles: [], briefRules: [], briefLines: { lines: [] } }),
    ...how.kit,
  };
  const rules = { convert, giveYes, buildHolds: () => true, githubRepo: (o: object) => githubRepo({ ...o, send: how.rules ?? gitHub.send } as never), ...how.over };
  const routes = hostedRoutes(rules as never, { env: ENV, owner: "ana", auth: () => (how.signedIn ? library.auth : auth), now: () => Date.now(), race: kit as never, ...(how.appToken ? { appToken: how.appToken } : {}) });
  const ask = async (path: string, body?: unknown) => {
    const url = new URL(path, ADDRESS);
    const route = routes.find((r) => r.path === url.pathname && r.method === (body === undefined ? "GET" : "POST")) ?? assert.fail(`no ${path}`);
    const res = await route.handler(how.signedIn ? how.signedIn.ask(path, body as object | undefined) : new Request(url, body === undefined ? {} : { method: "POST", headers: { origin: ADDRESS }, body: JSON.stringify(body) }));
    const text = await res.text();
    holdsNone(text);
    for (const line of lines) holdsNone(line);
    return { status: res.status, why: (JSON.parse(text) as { why?: string }).why, body: JSON.parse(text) as Record<string, any> };
  };
  return { ask, lines, asked, ran };
};

const WANT = { rule: "kind-of", models: [MODEL], from: "issues", most: 4 };
/** The six, each as a page asks it. */
const SIX = {
  read: [RULES],
  yes: [RULES, { do: "off", rule: "kind-of" }],
  race: [RACE, { do: "plan", ...WANT }],
  options: [LABELS, { do: "label", rule: "kind-of", case: "ana/shop#1", option: "bug" }],
  labeling: [`${LABELS}?rule=kind-of`],
  running: [`${RUNNING}?at=x`],
} as const satisfies Record<string, readonly [string, unknown?]>;
type Six = keyof typeof SIX;
const each = Object.keys(SIX) as Six[];
const go = (s: ReturnType<typeof setUp>, which: Six) => s.ask(SIX[which][0], SIX[which][1]);
const PATH: Record<Six, string> = { read: `GET ${RULES}`, yes: `POST ${RULES}`, race: `POST ${RACE}`, options: `POST ${LABELS}`, labeling: `GET ${LABELS}`, running: `GET ${RUNNING}` };
/** What a person is told to do next: a read, again; a cost, again, since nothing was called; a press, to look first. */
const READ = "Read again in a minute.";
const LOOK = "Look again before you press again.";
const NEXT: Record<Six, string> = { read: READ, yes: LOOK, race: "Nothing was called. Try again in a minute.", options: LOOK, labeling: READ, running: READ };

test("with nothing wrong each of the six answers, and leaves nothing in the log", async (t) => {
  for (const which of each) {
    const s = setUp(t);
    const got = await go(s, which);
    assert.deepEqual([got.status, s.lines], [200, []], `${which}: ${got.why}`);
  }
});

test("GitHub gives no answer: each says so, in packages/rules' or packages/race's own words", async (t) => {
  const silent: Send = async () => { throw fetchCut(); };
  for (const which of each) {
    const s = setUp(t, which === "labeling" ? { issues: silent } : { rules: silent });
    const got = await go(s, which);
    assert.deepEqual([got.status, got.why], [502, which === "labeling" ? "GitHub could not be reached." : "GitHub could not be reached: the branch main."], which);
    assert.deepEqual(s.lines, [], which);
    // One with no GitHub writes through Lines' own App, whose token is asked of GitHub first. Its silence is no word on the owner's key.
    const app = setUp(t, { appToken: () => asking("GitHub", () => Promise.reject(fetchCut())) });
    const none = await go(app, which);
    assert.deepEqual([none.status, none.why, app.lines], [502, `GitHub did not answer. ${NEXT[which]}`, [`${PATH[which]} failed at token, asking GitHub: TypeError ECONNRESET`]], which);
  }
});

test("GitHub says 403: each says so, in packages/rules' or packages/race's own words", async (t) => {
  const no: Send = async () => Response.json({ message: SECRET }, { status: 403 });
  for (const which of each) {
    const got = await go(setUp(t, which === "labeling" ? { issues: no } : { rules: no }), which);
    assert.equal(got.status, 502, which);
    assert.match(got.why!, which === "labeling" ? /^GitHub said it has been asked too much for now, or this sign-in may not read it\.$/ : /^GitHub said no: this sign-in may not do that here, or it has asked too much for now\.$/, which);
  }
});

test("GitHub's answer is cut off, with the very code a silent database has: it is GitHub's, never the database's, and one line says so", async (t) => {
  const half: Send = async () => new Response(new ReadableStream({ pull: (c) => c.error(cut()) }));
  for (const which of each) {
    // packages/race says it in words of its own. So here its reader is one that lets the error through.
    const s = setUp(t, which === "labeling" ? { kit: { closedIssues: () => Promise.reject(fetchCut()) } } : { rules: half });
    const got = await go(s, which);
    assert.deepEqual([got.status, got.why], [502, `GitHub did not answer. ${NEXT[which]}`], which);
    assert.deepEqual(s.lines, [`${PATH[which]} failed at ${which === "labeling" ? "issues" : "read"}, asking GitHub: ${which === "labeling" ? "TypeError" : "Error"} ECONNRESET`], which);
  }
  // One that came whole, and is not one Lines reads.
  const page: Send = async () => new Response("<html>");
  const s = setUp(t, { rules: page });
  assert.deepEqual([(await go(s, "read")).why, s.lines], [`Lines asked GitHub, and could not use what came back. ${READ}`, [`GET ${RULES} failed at read, asking GitHub: SyntaxError`]]);
});

test("the database gives no answer: each says that, and no one is told that their sign-in ended or to look at their GitHub App", async (t) => {
  // A person's token is in the database, so each of the six asks it, by six questions of the sign-in library's, after three for who they are.
  for (const which of each) {
    for (let from = 4; from <= 9; from++) {
      library.silent({ from, as: cut("ECONNREFUSED") });
      const s = setUp(t, { signedIn });
      const got = await go(s, which);
      assert.deepEqual([got.status, got.why, got.body["again"], library.s.lost > 0], [503, `This Lines could not reach its database. ${NEXT[which]}`, undefined, true], `${which}, question ${from}`);
      assert.deepEqual(s.lines, [`${PATH[which]} failed at token, asking the database: Error ECONNREFUSED`], which);
    }
    library.silent();
    const well = setUp(t, { signedIn });
    assert.deepEqual([(await go(well, which)).status, well.lines], [200, []], which);
    // And that of Lines' own App, for one with no GitHub.
    const s = setUp(t, { appToken: async () => { throw cut("ECONNREFUSED"); } });
    const got = await go(s, which);
    assert.deepEqual([got.status, got.why, got.body["again"]], [503, `This Lines could not reach its database. ${NEXT[which]}`, undefined], which);
    assert.deepEqual(s.lines, [`${PATH[which]} failed at token, asking the database: Error ECONNREFUSED`], which);
  }
  // And where the two that race ask it for more.
  for (const [which, body] of [["race", { do: "plan", ...WANT, from: "labels" }], ["labeling", undefined]] as const) {
    const s = setUp(t, { db: (sql) => (sql.includes("lines_labels") ? cut("57P01") : null) });
    const got = await s.ask(SIX[which][0], body);
    assert.deepEqual([got.status, got.why, s.lines], [503, `This Lines could not reach its database. ${NEXT[which]}`, [`${PATH[which]} failed at labels, asking the database: Error 57P01`]], which);
  }
});

test("a fault of Lines' own: each says that Lines could not do it, and names no one", async (t) => {
  const throws = () => { throw bug(); };
  const none = { githubRepo: () => ({ read: async () => ({ at: "x" }), write: async () => ({ at: "y" }) }) };
  const OURS: Record<Six, [How, string]> = {
    read: [{ over: none }, "read"],
    yes: [{ over: { giveYes: throws } }, "accept"],
    race: [{ kit: { planRace: throws } }, "models"],
    options: [{ over: none }, "read"],
    labeling: [{ kit: { closedIssues: async () => ({}) } }, "issues"],
    running: [{ kit: { readRuleset: throws } }, "read"],
  };
  for (const which of each) {
    const s = setUp(t, OURS[which][0]);
    const got = await go(s, which);
    assert.deepEqual([got.status, got.why], [500, `Lines could not do that. ${NEXT[which]}`], which);
    assert.deepEqual(s.lines, [`${PATH[which]} failed at ${OURS[which][1]}: TypeError`], which);
  }
});

test("a database that answered with an error of its own is not told as one that did not answer", async (t) => {
  const s = setUp(t, { db: (sql) => (sql.includes("lines_labels") ? cut("42P01") : null) });
  const got = await go(s, "labeling");
  assert.deepEqual([got.status, got.why, s.lines], [500, `Lines could not do that. ${READ}`, [`GET ${LABELS} failed at labels, asking the database: Error 42P01`]]);
});

test("a commit whose answer is lost may be there: it is never told as nothing changed, and says to look again", async (t) => {
  const lost: (how: "cut" | "half") => Send = (how) => async (input, init) => {
    const res = await gitHub.send(input, init);
    if (init?.method !== "PATCH") return res;
    if (how === "cut") throw fetchCut();
    return new Response(new ReadableStream({ pull: (c) => c.error(cut()) }));
  };
  for (const [how, why] of [["cut", "GitHub could not be reached: the branch main."], ["half", `GitHub did not answer. ${LOOK}`]] as const) {
    const before = gitHub.messages().length;
    const s = setUp(t, { rules: lost(how) });
    const got = await go(s, "yes");
    assert.equal(gitHub.messages().length, before + 1, "the commit is there");
    assert.deepEqual([got.status, got.why], [502, why]);
    assert.doesNotMatch(got.why!, /nothing|not (been )?(saved|written|changed)/i);
    assert.deepEqual(s.lines, how === "cut" ? [] : [`POST ${RULES} failed at commit, asking GitHub: Error ECONNRESET`]);
    assert.equal((await setUp(t).ask(RULES, { do: "on", rule: "kind-of" })).status, 200);
  }
});

const run = async (s: ReturnType<typeof setUp>) => {
  const plan = await go(s, "race");
  assert.equal(plan.status, 200, plan.why);
  return s.ask(RACE, { do: "run", ...WANT, estimateUsd: plan.body["estimateUsd"], capUsd: 0.05, plan: plan.body["plan"] });
};
test("a race that did not begin says that nothing was called, and one that was run is given, kept or not", async (t) => {
  const none = setUp(t, { db: (sql) => (sql.startsWith("insert into lines_races") ? cut("ECONNREFUSED") : null) });
  let got = await run(none);
  assert.deepEqual([got.status, got.why, none.ran.length], [503, "This Lines could not reach its database. Nothing was called. Try again in a minute.", 0]);
  assert.deepEqual(none.lines, [`POST ${RACE} failed at race, asking the database: Error ECONNREFUSED`]);

  const SOON = { ms: 40, every: 20, pause: 5 };
  const lost = setUp(t, { db: (sql) => (sql.includes("returning id, rule") ? cut("ECONNREFUSED") : null), kit: { waits: { begin: SOON, save: SOON } } });
  got = await run(lost);
  assert.deepEqual([got.status, got.why, lost.ran.length], [200, null, 1]);
  assert.deepEqual(lost.lines, [`POST ${RACE} failed at result, asking the database: Error ECONNREFUSED`]);

  // Its row is gone, and the database answered. It is paid for, so what it found is given.
  const gone = setUp(t, { db: (sql, { races }) => void (sql.includes("returning id, rule") && races.splice(0)) });
  got = await run(gone);
  assert.deepEqual([got.status, got.why, gone.ran.length, gone.lines.length], [200, null, 1, 1]);

  const two = setUp(t, { db: (sql) => (sql.startsWith("insert into lines_races") ? cut("23505") : null) });
  assert.deepEqual([(await run(two)).status, two.lines], [409, []], "a race that is running is no fault");
});

test("the Gateway's list of models that cannot be read is no fault of GitHub's, nor of the database's, whatever its code", async (t) => {
  const s = setUp(t, { kit: { listModels: () => Promise.reject(cut()) } });
  const got = await go(s, "race");
  assert.deepEqual([got.status, got.why, s.lines], [500, `Lines could not do that. ${NEXT.race}`, [`POST ${RACE} failed at models: Error ECONNRESET`]]);
});

test("the races, the issues behind a count, and a label: a silent database is named, and any other fault is not told as its silence", async (t) => {
  const three = [[RACE, undefined, READ, "races", /from lines_races order/], [`${MISSED}?race=${UUID}&model=m`, undefined, READ, "race", /^select run/], [LABELS, SIX.options[1], LOOK, "label", /^insert into "lines_labels"/]] as const;
  for (const [path, body, next, doing, at] of three) {
    for (const [code, status, what] of [["ECONNREFUSED", 503, "This Lines could not reach its database."], ["42P01", 500, "Lines could not do that."]] as const) {
      const s = setUp(t, { db: (sql) => (at.test(sql) ? cut(code) : null) });
      const got = await s.ask(path, body);
      assert.deepEqual([got.status, got.why], [status, `${what} ${next}`], path);
      assert.deepEqual(s.lines, [`${body ? "POST" : "GET"} ${path.split("?")[0]} failed at ${doing}, asking the database: Error ${code}`]);
    }
  }
});

test("a name or a code that is not one is left out of the log, since either may hold anything", async (t) => {
  for (const [more, says] of [[{ name: TOKEN, code: TOKEN }, "unnamed"], [{ name: "select 1; --", code: "a b" }, "unnamed"], [{ name: "PoolError", code: 57 }, "PoolError"]] as const) {
    const s = setUp(t, { over: { giveYes: () => { throw Object.assign(new Error(SECRET), more); } } });
    assert.equal((await go(s, "yes")).status, 500);
    assert.deepEqual(s.lines, [`POST ${RULES} failed at accept: ${says}`]);
  }
  // Nor need what was thrown be an error at all.
  const s = setUp(t, { over: { giveYes: () => Promise.reject(SECRET) } });
  assert.equal((await go(s, "yes")).status, 500);
  assert.deepEqual(s.lines, [`POST ${RULES} failed at accept: unnamed`]);
});
