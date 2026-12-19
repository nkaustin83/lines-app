// A yes that goes into a pull request, LINES_RULES_VIA=pr, from the press to the merge, through the server's own routes, packages/rules
// and the page's own Rules, over a stand-in GitHub. Two faults found on Dec 18, read and then tried: two open at once clash and cannot
// both be merged, and the page counted an update from the press and not from the merge.
import assert from "node:assert/strict";
import { test } from "node:test";

import { buildHolds, convert, giveYes, readRuleset, saveDraft } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";

import { standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { emptyRule } from "../src/drafts/rule-draft.ts";
import { hostedPlace } from "../src/hosted/hosted-place.ts";
import { readRuleset as readForPage } from "../src/ruleset/read.ts";
import { rulesDoor } from "../src/ruleset/rules-door.ts";
import { withPulls } from "../test/stand-in-pulls.ts";
import { hostedRoutes } from "./hosted.ts";
import { clashOf, openPulls } from "./pulls.ts";
import type { Auth } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const TOKEN = ["ghu", "madeUpTokenNobodyShouldEverSee"].join("_");
const PLACE = { owner: "ana", repo: "lines", branch: "main" };
const draft = (id: string) => ({ rule: { ...emptyRule("A test"), id, question: `Pick whether this issue is ${id}.`, options: [{ id: "one", sentence: "The first." }, { id: "two", sentence: "The second." }] }, labels: { project: "shop", workflow: "new-issues", type: "label", tags: [], runs: "asked" as const } });
const pull = (title: string, how: { ref?: string; base?: string; repo?: string | null; url?: string } = {}) => ({ title, html_url: how.url ?? "https://github.com/ana/lines/pull/9", base: { ref: how.base ?? "main" }, head: { ref: how.ref ?? "lines/a-accepted-1234567", repo: how.repo === null ? null : { full_name: how.repo ?? "ana/lines" } } });
const listed = (list: unknown, status = 200) => openPulls(PLACE, TOKEN, (async () => Response.json(list, { status })) as unknown as typeof fetch);

test("only Lines' own open pull requests to this branch count, and never a fork's, whatever it names its branch", async () => {
  assert.deepEqual(await listed([pull("rules/is-bug: accepted, by ana at 2026"), pull("rules/a: turned off, by ana"), pull("ana owns this copy")]), [
    { rule: "is-bug", kind: "accepted", url: "https://github.com/ana/lines/pull/9" },
    { rule: "a", kind: "turned", url: "https://github.com/ana/lines/pull/9" },
    { rule: null, kind: null, url: "https://github.com/ana/lines/pull/9" },
  ]);
  const t = "rules/is-bug: accepted, by someone";
  assert.deepEqual(await listed([pull(t, { repo: "stranger/lines" }), pull(t, { repo: null }), pull(t, { base: "next" }), pull(t, { ref: "fix-a-typo" }), pull(t, { url: "https://evil.example/pull/1" })]), []);
});

test("where GitHub does not say, it is not known, and never none: a refusal, no answer, or a full page with none of ours", async () => {
  assert.equal(await listed({ message: "no" }, 403), null);
  assert.equal(await listed({ message: "odd" }), null);
  assert.equal(await openPulls(PLACE, TOKEN, (async () => Promise.reject(new Error("down"))) as unknown as typeof fetch), null);
  const full = Array.from({ length: 100 }, () => pull("Fix a typo", { ref: "typo" }));
  assert.equal(await listed(full), null);
  assert.equal((await listed([pull("rules/a: accepted"), ...full.slice(1)]))?.length, 1);
  for (const none of [null, []]) assert.equal(clashOf(none, "a"), null);
});

const setUp = async (via: "pr" | "commit" = "pr") => {
  const files = { "config/owner.json": JSON.stringify({ github: "ana" }), "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses: [] }), "rules/lists.json": JSON.stringify({ kind: "lines-lists", version: 1, about: "", projects: ["shop"], workflows: ["new-issues"], types: ["label"] }) };
  const gitHub = standInGitHub(files, { token: TOKEN, owner: "ana", repo: "lines" });
  const pulls = withPulls(gitHub, { token: TOKEN, owner: "ana", repo: "lines" });
  const auth: Auth = { handler: async () => new Response(null), api: { getSession: async () => ({ session: { id: "s" }, user: { login: "ana", githubId: "7" } }), listUserAccounts: async () => [{ id: "a", providerId: "github" }], getAccessToken: async () => ({ accessToken: TOKEN }) } };
  // What the running build holds. A deploy makes it again from the branch.
  let build = { ruleFiles: [] as unknown[], briefRules: [] as string[], briefLines: { lines: [] as unknown[] } };
  const deploy = async () => {
    const on = (await readRuleset(gitHub.files())).rules.filter((r) => r.state !== "draft" && !r.off);
    build = { ruleFiles: on.map((r) => r.rule), briefRules: on.filter((r) => r.inBrief).map((r) => r.id), briefLines: { lines: on.flatMap((r) => r.lines) } };
  };
  const env = { BETTER_AUTH_URL: ADDRESS, LINES_ADMINS: "ana", LINES_RULES_REPO: "ana/lines", LINES_RULES_BRANCH: "main", LINES_RULES_VIA: via };
  const raced: unknown[] = [];
  const race = { readRuleset, running: () => build, pool: () => ({ query: async () => ({ rows: [] }) }), listModels: async () => [], ask: null };
  const get = (async (path: string, init: RequestInit = {}) => {
    const url = new URL(path, ADDRESS);
    if (url.pathname.endsWith("/race") && init.method === "POST") return raced.push(JSON.parse(String(init.body))), Response.json({ id: "r", rule: "a", run: null });
    // A new server each time, as a deploy is: what one knows of its build never changes.
    const routes = hostedRoutes({ convert, giveYes, saveDraft, buildHolds, githubRepo: (at: object) => githubRepo({ ...at, send: pulls.send } as never) } as never, { env, owner: "ana", auth: () => auth, send: pulls.send, race: race as never });
    const route = routes.find((r) => r.path === url.pathname && r.method === (init.method ?? "GET"));
    return route ? route.handler(new Request(url, { ...init, headers: { ...(init.headers as object), origin: ADDRESS, "sec-fetch-site": "same-origin" } })) : Response.json({}, { status: 404 });
  }) as typeof fetch;
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  /** The page, opened: again, for a reload. */
  const open = async () => {
    const host = hostedPlace({ handle: "ana", fetch: get, go: () => {}, races: true, wait: () => new Promise(() => {}) });
    const door = rulesDoor({ built: await readForPage({}, null, "ana"), me: { kind: "person", id: "ana", name: "Ana" }, owner: "ana", store: store as never, host, drafter: "A test", wait: () => new Promise(() => {}) });
    await door.refresh();
    return { door, row: (id: string) => door.now().items.find((i) => i.rule.id === id), start: (id: string) => door.start(draft(id).rule as never, draft(id).labels as never) };
  };
  return { gitHub, pulls, open, deploy, raced, kept };
};

test("an accept waits on its row, with its pull request, after a reload too; and no second press clashes with it, for this rule or another", async () => {
  const { gitHub, pulls, open } = await setUp();
  const page = await open();
  const [a, b] = [page.start("a"), page.start("b")];
  const got = await page.door.convert(a);
  assert.equal(got.outcome, "done", JSON.stringify(got));
  const url = "https://github.com/ana/lines/pull/1";
  assert.deepEqual([page.row("a")?.state, page.row("a")?.pull], ["draft", { rule: "a", kind: "accepted", url }]);
  assert.equal(page.row("b")?.pull, undefined);

  assert.deepEqual(await page.door.convert(b), { outcome: "refused", why: `a's pull request is still open, and a second one would clash with it. Merge that one first, or close it: ${url} . Nothing changed.` });
  assert.deepEqual(await page.door.convert(a), { outcome: "refused", why: `A pull request for a is open already. Merge it, or close it, before you press again: ${url} . Nothing changed.` });
  assert.equal(gitHub.pulls.length, 1);

  const again = await open();
  assert.equal(again.row("a")?.pull?.url, url, "after a reload");

  await pulls.merge(1);
  await again.door.refresh();
  // Once, and not beside the draft it came from.
  assert.deepEqual(again.door.now().items.filter((i) => i.rule.id === "a").map((i) => [i.state, i.pull]), [["accepted", undefined]]);
  assert.equal((await again.door.convert(b)).outcome, "done", "the next one starts from what was merged");
  await pulls.merge(2);
});

test("a merge that lands while the page reads is never shown as both accepted and open", async () => {
  const { gitHub, pulls, open } = await setUp();
  const { door, row, start } = await open();
  await door.convert(start("a"));
  // Merged as the first question of the next read arrives, whichever question that is.
  const send = gitHub.send;
  let merged = false;
  (gitHub as { send: typeof fetch }).send = async (input, init) => {
    if (!merged) {
      merged = true;
      await pulls.merge(1);
    }
    return send(input, init);
  };
  await door.refresh();
  assert.deepEqual([row("a")?.state, row("a")?.pull], ["accepted", undefined]);
});

test("one that is closed and never merged is gone from its row, and the rule is a draft to press again", async () => {
  const { pulls, open } = await setUp();
  const { door, row, start } = await open();
  const a = start("a");
  await door.convert(a);
  pulls.close(1);
  await door.refresh();
  assert.deepEqual([row("a")?.state, row("a")?.pull], ["draft", undefined]);
  assert.equal((await door.convert(a)).outcome, "done");
});

test("a draft written on after its press stays when the pull request is merged, so no word is lost", async () => {
  const { pulls, open } = await setUp();
  const { door, start } = await open();
  const a = start("a");
  await door.convert(a);
  const { rule, labels } = draft("a");
  door.save(a, { ...rule, question: "Pick anew." } as never, labels as never);
  await pulls.merge(1);
  await door.refresh();
  assert.deepEqual(door.now().items.filter((i) => i.rule.id === "a").map((i) => i.state).sort(), ["accepted", "draft"]);
});

test("where GitHub will not list them, nothing is shown, nothing waits, and a press works as it did", async () => {
  const { gitHub, pulls, open } = await setUp();
  const { door, row, start } = await open();
  pulls.refuses = 403;
  assert.equal((await door.convert(start("a"))).outcome, "done");
  assert.equal(row("a")?.pull, undefined);
  assert.equal((await door.convert(start("b"))).outcome, "done");
  assert.equal(gitHub.pulls.length, 2);
  // What the hold is for: the second cannot be merged once the first is.
  await pulls.merge(1);
  await assert.rejects(pulls.merge(2), /conflicts/);
});

test("with commits, no pull request is asked about, and a press starts at once", async () => {
  const { gitHub, open } = await setUp("commit");
  const { door, row, start } = await open();
  for (const id of ["a", "b"]) assert.equal((await door.convert(start(id))).outcome, "done");
  assert.deepEqual([row("a")?.state, row("b")?.state, door.now().merges], ["accepted", "accepted", false]);
  assert.ok(!gitHub.calls.some((c) => c.endsWith("/pulls")));
});

test("a race that would start into a deploy does not start: the branch is read once more first, for a merge this page has not seen", async () => {
  const { pulls, open, deploy, raced } = await setUp();
  const { door, start } = await open();
  await door.convert(start("a"));
  const want = { rule: "x", models: ["m"], from: "issues" as const, most: 1 };
  const go = { estimateUsd: 1, capUsd: 1, typed: "" };
  // Open, and not merged: nothing is on its way.
  await door.race!.run(want, go);
  assert.equal(raced.length, 1);
  await pulls.merge(1);
  assert.deepEqual(await door.race!.run(want, go), { why: "The race did not start, since an update of Lines is on its way. Nothing was called." });
  assert.equal(raced.length, 1);
  assert.equal(door.now().updating?.rule, "a");
  await deploy();
  await door.race!.run(want, go);
  assert.equal(raced.length, 2);
});
