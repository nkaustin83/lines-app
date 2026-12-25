// What a person sees while Lines works on a race: the wait while the cost is read (1A), and the race itself (2A), over a stand-in
// race. Nate's words, Dec 12, 9:58 a.m.: "some type of processing visual aide ... and another for the actual race (some kind of
// racing visual, like race cars/F1 type of thing that fits Lines aesthetic)." No model is called: the stand-in answers from the
// case's own words, and each call waits until the test lets it come back.
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize } from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { build } from "./build.ts";
import { silentPool } from "../test/silent-pool.ts";
import { dropFolder, tempFolder } from "../test/temp-folder.ts";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes, readRuleset } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { yesesFor } from "../src/ruleset/made-up-folder.ts";
import { hostedRoutes } from "../server/hosted.ts";
import { madeUpAuth, madeUpGitHub, TOKEN, CLIENT_SECRET } from "../server/made-up-auth.mjs";
import type { PeoplePool } from "../server/people.ts";
import type { RaceKit } from "../server/race.ts";
import { ZDR_REFUSED } from "../src/refused.ts";
import { type Auth, signInOptions } from "../server/sign-in.ts";

const ROOT = new URL("../../../", import.meta.url);
const text = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const { github: owner } = JSON.parse(text("config/owner.json")) as { github: string };
const race = (await import(new URL("../../../packages/race/src/index.ts", import.meta.url).href)) as Record<string, (...a: any[]) => any>;

test.describe.configure({ mode: "serial" });
const SHOTS = process.env["LINES_SHOTS"];
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`) })));

let dir = "";
let server: Server;
let address = "";
let auth: Auth | null = null;
let gitHub: StandIn;
let made: Awaited<ReturnType<typeof madeUpAuth>>;
const signsIn = madeUpGitHub();
const realFetch = globalThis.fetch;
const env: Record<string, string> = {};
/** How many calls may come back so far, and how long the cases take to read. */
const gate = { allowed: 0, readMs: 0, refuse: false };
/** Models the plan leaves out, as the engine's eedb6f8 does one that cannot promise not to train: made up over today's plan. */
let leftOut: { id: string; why: string }[] = [];
let models = [{ id: "made-up/swift-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" as const }];
const OPTIONS = ["bug", "enhancement", "registry-request"];
/** Forty closed issues, each labeled, each saying its label in its words, so the stand-in is right on most. */
const issuesOf = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const label = OPTIONS[i % 3]!;
    return { id: `public-org/history#${i + 1}`, title: i % 5 === 4 ? `Issue ${i + 1}` : `A ${label.replace("-", " ")}, ${i + 1}`, body: "Words.", labels: [label] };
  });
const ISSUES = issuesOf(40);
/** The database, silent at some questions, while one is set. */
let silent: ReturnType<typeof silentPool> | null = null;
let issues = ISSUES;
/**
 * A race that runs on a clock of its own, as Nate's race of Dec 16 did: `calls` back, evenly, over `ms`, from the first ask.
 * Nate's "now" order of Dec 17, part 3: "a stand-in race of 150 calls that finishes in about 4 s".
 */
let paced: { calls: number; ms: number; start: number; served: number; last: number } | null = null;
/** Where the frames of the race's motion go for Nate's look, when set: .lines/review/race-motion in the main checkout. */
const MOTION = process.env["LINES_RACE_MOTION"];

test.beforeAll(async () => {
  test.setTimeout(180_000);
  dir = tempFolder("lines-race-look-");
  build(`pnpm exec vite build --outDir "${dir}" --emptyOutDir`);
  build(`pnpm exec vite build --mode admin --outDir "${dir}" --emptyOutDir=false`);
  const kit = {
    listModels: async () => models,
    closedIssues: async () => (await new Promise((r) => setTimeout(r, gate.readMs)), { kind: "lines-cases", from: "public", about: "", cases: issues }),
    casesFor: race["casesFor"],
    planRace: (...a: unknown[]) => {
      const got = race["planRace"]!(...a) as { plan?: object; why?: string };
      return got.plan && leftOut.length ? { ...got, plan: { ...got.plan, dropped: leftOut } } : got;
    },
    runRace: race["runRace"],
    lineToSign: race["lineToSign"],
    parseRaceRun: race["parseRaceRun"],
    readRuleset,
    ask: async (...a: unknown[]) => {
      if (paced) {
        const p = paced;
        if (!p.start) p.start = Date.now();
        const mine = p.served++;
        // This call comes back when its share of the race's time has passed.
        await new Promise((r) => setTimeout(r, Math.max(0, p.start + ((mine + 1) * p.ms) / p.calls - Date.now())));
        p.last = Date.now();
        return race["mockAsk"]!(...a).then((r: object) => ({ ...r, costUsd: 0.00003 }));
      }
      while (gate.allowed <= 0) await new Promise((r) => setTimeout(r, 20));
      gate.allowed--;
      // A Gateway that refuses, as copy 2's did on a Hobby team: the lane hands back only the error's name and status.
      if (gate.refuse) return race["mockAsk"]!(...a).then((r: object) => ({ ...r, costUsd: null, error: ["Gateway", "InternalServerError"].join("") + " 403" }));
      return race["mockAsk"]!(...a).then((r: object) => ({ ...r, costUsd: 0.00003 }));
    },
    pool: () => silent ?? made.pool,
    waits: { begin: { ms: 300, every: 100, pause: 50 }, save: { ms: 300, every: 100, pause: 50 } },
  } as unknown as RaceKit;
  const rules = { giveYes, convert, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: gitHub.send }) };
  globalThis.fetch = signsIn.fetch;
  const routes = hostedRoutes(rules, { env, auth: () => auth, pool: () => made.pool as PeoplePool, race: kit, briefToday: async () => ({ at: null, filed: 0, asked: 0, items: [] }) });
  const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", address);
    const route = routes.find((r) => r.path === url.pathname && r.method === req.method);
    if (route) {
      const body: Buffer[] = [];
      for await (const c of req) body.push(c as Buffer);
      const got = await route.handler(new Request(url, { method: req.method ?? "GET", headers: Object.entries(req.headers).flatMap(([k, v]): [string, string][] => (typeof v === "string" ? [[k, v]] : [])), ...(body.length ? { body: Buffer.concat(body) } : {}) }));
      const to = got.headers.get("location");
      if (to?.startsWith("https://github.com/")) {
        const q = new URL(to).searchParams;
        signsIn.challenge = q.get("code_challenge") ?? "";
        got.headers.set("location", `${q.get("redirect_uri")}?code=good&state=${q.get("state")}`);
      }
      return void res.writeHead(got.status, { ...Object.fromEntries(got.headers), ...(got.headers.getSetCookie().length ? { "set-cookie": got.headers.getSetCookie() } : {}) }).end(Buffer.from(await got.arrayBuffer()));
    }
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^[\\/]+/, "");
    const file = join(dir, path || "index.html");
    if (!file.startsWith(dir) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const at = server.address();
  address = `http://localhost:${typeof at === "object" && at ? at.port : 0}`;
  Object.assign(env, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: `${owner}:7`, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main", LINES_CASES_REPO: "public-org/history" });
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env);
  auth = made.auth;
  for (const table of ["lines_races", "lines_labels"]) await made.db.query(new RegExp(`create table if not exists "${table}"[^;]*;`).exec(text("apps/workbench/server/tables.sql"))![0]);
  await made.db.query(`create unique index if not exists "lines_races_one" on "lines_races" ((true)) where "ended_at" is null`);
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  server?.close();
  if (dir) dropFolder(dir);
});
test.beforeEach(async () => {
  signsIn.says = { login: owner, id: 7, name: owner, email: `${owner}@example.com`, verified: true, expires: 28800 };
  gate.allowed = 0;
  gate.readMs = 0;
  gate.refuse = false;
  silent = null;
  leftOut = [];
  issues = ISSUES;
  paced = null;
  models = [{ id: "made-up/swift-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" }];
  // Each check signs in afresh, as hosted.spec.ts's do: the sign-in limit starts again for each, so ten checks never meet it.
  for (const t of ["lines_races", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  const files: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "rules/brief.json": text("rules/brief.json"), "config/owner.json": text("config/owner.json") };
  for (const id of ["area", "has-proof", "priority", "type"]) for (const f of ["rule.json", "labels.json"]) files[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);
  Object.assign(files, await yesesFor(...["area", "has-proof", "priority", "type"].map((id) => text(`rules/${id}/rule.json`))));
  gitHub = standInGitHub(files, { token: TOKEN, owner, repo: "lines" });
});

const typeRow = (page: Page) => page.locator('[data-rule-row="type"]');
const panel = (page: Page) => typeRow(page).locator("[data-race-panel]");
const openRace = async (page: Page) => {
  await page.goto(`${address}/admin.html`);
  // Signed in once for each browser: a page signed in already goes straight on, so a check never meets the sign-in limit.
  const signIn = page.getByRole("button", { name: "Sign in with GitHub", exact: true });
  await expect(signIn.or(page.getByRole("navigation", { name: "Workspace" }))).toBeVisible();
  if (await signIn.isVisible()) {
    await signIn.click();
    await expect(page.locator("[data-rules-bar]")).toBeVisible();
  }
  await page.goto(`${address}/admin.html?layout=canvas`);
  await expect(page.locator("[data-rules-bar]")).toBeVisible();
  await typeRow(page).getByRole("button", { name: "Race", exact: true }).click();
  await expect(panel(page).getByRole("button", { name: "See the cost" })).toBeVisible();
};
const pickAndCost = async (page: Page, wait = 0) => {
  gate.readMs = wait;
  for (const m of models) await panel(page).getByRole("checkbox", { name: new RegExp(m.id.replace("/", "\\/")) }).check();
  await panel(page).getByRole("button", { name: "See the cost" }).click();
};
const go = async (page: Page) => {
  await expect(panel(page).locator("[data-race-cost]")).toBeVisible({ timeout: 15_000 });
  await panel(page).getByRole("button", { name: "Race", exact: true }).click();
};
const status = (page: Page) => panel(page).locator("[data-race-status]");

test("1A: while the cost is read, a line sweeps, a clock counts, and it says nothing has been called", async ({ page }) => {
  await openRace(page);
  await pickAndCost(page, 2600);
  const wait = panel(page).locator("[data-cost-wait]");
  await expect(wait.getByRole("status")).toContainText("Reading closed issues of public-org/history, to count the cases.");
  await expect(wait).toContainText("Nothing has been called. This takes about a minute.");
  await expect(wait.locator("[data-elapsed]")).toHaveText("0:01", { timeout: 3000 });
  expect(await wait.locator(".lines-sweep").evaluate((e) => getComputedStyle(e).animationName)).toBe("lines-sweep");
  await wait.scrollIntoViewIfNeeded();
  await shot(page, "race-1a-cost-wait");
  await expect(panel(page).locator("[data-race-cost]")).toBeVisible({ timeout: 10_000 });
  await expect(wait).toHaveCount(0);
});

test("2A: lights out at the first call back, then a time trial: the car sits on the grid, moves only as calls come back, and finishes", async ({ page }) => {
  await openRace(page);
  await pickAndCost(page);
  await go(page);
  const track = panel(page).locator("[data-race-track]");
  // dec17-start-lights: with nothing back, all five light and hold; the car waits on the grid under them.
  await expect(track.locator("[data-lights]")).toHaveAttribute("data-lights", "5");
  await shot(page, "race-2a-lights");
  // One model: one car, one row. On the grid until the first count.
  await expect(track.locator("[data-car]")).toHaveCount(1);
  await expect(track.locator("[data-tower-row]")).toHaveCount(1);
  await expect(track.locator("[data-car]")).toHaveAttribute("data-at", "0.000");
  await expect(status(page)).toHaveText("Racing: 0 of 40 calls back. You can leave this page; the race goes on.");
  gate.allowed = 20;
  // The first call back puts all five out, at once.
  await expect(track).toHaveAttribute("data-lights-out", "5", { timeout: 10_000 });
  await expect(track.locator("[data-lights]")).toHaveCount(0);
  await expect(status(page)).toHaveText("Racing: 20 of 40 calls back. You can leave this page; the race goes on.", { timeout: 10_000 });
  await expect(track.locator("[data-car]")).toHaveAttribute("data-at", "0.500");
  await expect(track.locator('[data-tower-row="made-up/swift-1"]')).toContainText("P1");
  await expect(track.locator('[data-tower-row="made-up/swift-1"]')).toContainText("20 of 40");
  await shot(page, "race-2a-time-trial");
  gate.allowed = 20;
  await expect(status(page)).toHaveText("Finished: 40 of 40 calls came back.", { timeout: 10_000 });
  await expect(panel(page)).toContainText("Right");
  await expect(panel(page).getByRole("button", { name: "Race again" })).toBeVisible();
  await shot(page, "race-2a-finish");
});

test("2A: two models race in two lanes; the leader's car is filled, and the tower ranks by right", async ({ page }) => {
  models = [
    { id: "made-up/swift-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" },
    { id: "made-up/steady-2", usdPerInputToken: 2e-7, usdPerCall: 0, zeroDataRetention: "all" },
  ];
  await openRace(page);
  await pickAndCost(page);
  await go(page);
  const track = panel(page).locator("[data-race-track]");
  await expect(track.locator("[data-car]")).toHaveCount(2);
  await expect(track.locator("[data-car][data-leader]")).toHaveCount(0);
  gate.allowed = 30;
  await expect(status(page)).toContainText("Racing: 30 of 80 calls back.", { timeout: 10_000 });
  await expect(track.locator("[data-car][data-leader]")).toHaveCount(1);
  await expect(track.locator("[data-tower-row]").first()).toContainText("P1");
  await shot(page, "race-2a-two-lanes");
  gate.allowed = 50;
  await expect(status(page)).toContainText("Finished: 80 of 80", { timeout: 10_000 });
});

test("a model left out of the race, as it cannot promise not to train, is named with why, in the cost and beside the cars; light and dark", async ({ page }) => {
  const why = "made-up/trains has no provider that agrees not to train on what it is sent. Pick another model.";
  leftOut = [{ id: "made-up/trains", why }];
  await openRace(page);
  await pickAndCost(page);
  await expect(panel(page).locator("[data-race-cost]")).toBeVisible({ timeout: 15_000 });
  await expect(panel(page).locator("[data-race-left-model='made-up/trains']")).toHaveText(`Not in this race: made-up/trains. ${why}`);
  await go(page);
  const track = panel(page).locator("[data-race-track]");
  await expect(track.locator("[data-car]")).toHaveCount(1);
  await expect(track.locator("[data-race-left-model='made-up/trains']")).toContainText(why);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, `race-left-out-${scheme}`);
  }
  gate.allowed = 40;
  await expect(status(page)).toContainText("Finished", { timeout: 10_000 });
  await expect(track.locator("[data-race-left-model='made-up/trains']")).toContainText(why);
});

test("2A: a page left and come back to shows where the race is, and its result when it ends", async ({ page }) => {
  await openRace(page);
  await pickAndCost(page);
  await go(page);
  gate.allowed = 10;
  await expect(status(page)).toContainText("Racing: 10 of 40", { timeout: 10_000 });
  // Away, and back: the race went on without the page.
  await page.goto(`${address}/`);
  gate.allowed = 10;
  await page.goto(`${address}/admin.html?layout=canvas`);
  await typeRow(page).getByRole("button", { name: "Race", exact: true }).click();
  await expect(status(page)).toContainText(/Racing: (1\d|20) of 40/, { timeout: 10_000 });
  await expect(panel(page).locator("[data-lights]")).toHaveCount(0);
  await shot(page, "race-2a-come-back");
  gate.allowed = 20;
  await expect(status(page)).toHaveText("Finished: 40 of 40 calls came back.", { timeout: 15_000 });
});

test("the database goes silent as a race ends: the page shows what it found, and once the database answers the race is kept and can be signed", async ({ page }) => {
  await openRace(page);
  await pickAndCost(page);
  silent = silentPool(made.pool as never, { at: / run = \$3/, done: false });
  gate.allowed = 40;
  await go(page);
  await expect(panel(page).locator("[data-not-kept]")).toContainText("This race may not be kept.", { timeout: 15_000 });
  await expect(status(page)).toHaveText("Finished: 40 of 40 calls came back.");
  await expect(panel(page).locator("[data-raced]")).toHaveCount(1);
  await expect(panel(page)).not.toContainText("Nothing was called");
  const signs = panel(page).getByRole("button", { name: "Sign these lines", exact: true });
  await expect(signs).toHaveCount(0);
  silent.back();
  await page.reload();
  await typeRow(page).getByRole("button", { name: "Race", exact: true }).click();
  await expect(panel(page).locator("[data-raced]")).toHaveCount(1);
  await expect(panel(page).locator("[data-not-kept]")).toHaveCount(0);
  expect((await made.db.query(`select 1 from "lines_races" where "run" is not null`)).rows).toHaveLength(1);
});

test("a model call the Gateway refuses is said in words a stranger can act on, never by the error's name; light and dark", async ({ page }) => {
  test.setTimeout(90_000);
  gate.refuse = true;
  for (const scheme of ["light", "dark"] as const) {
    // One browser, signed in once, in each scheme.
    await page.emulateMedia({ colorScheme: scheme });
    await made.db.query(`delete from "lines_races"`);
    gate.allowed = 0;
    await openRace(page);
    await pickAndCost(page);
    await go(page);
    gate.allowed = 40;
    await expect(panel(page)).toContainText(ZDR_REFUSED, { timeout: 15_000 });
    await expect(panel(page)).not.toContainText(/[A-Za-z]+Error \d{3}/);
    // The Gateway said no before any model was asked.
    await expect(panel(page)).toContainText(/Raced [^.]*, for nothing\./);
    await expect(panel(page)).not.toContainText("not known");
    await shot(page, `race-refused-${scheme}`);
  }
});

// Nate's words, Dec 16: the cars had only "a start and finish position - nothing happens during the actual racing". His "now" order
// of Dec 17, part 3: 150 calls in about 4 s, at least 8 positions for each car, light and dark. No model call: the Gateway is a stand-in.
test("150 calls in about 4 s: each car is seen in at least 8 places on the way, always forward, and the tower counts with it; light and dark", async ({ page }) => {
  test.setTimeout(120_000);
  models = [
    { id: "made-up/swift-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" },
    { id: "made-up/steady-2", usdPerInputToken: 2e-7, usdPerCall: 0, zeroDataRetention: "all" },
  ];
  issues = issuesOf(75);
  for (const scheme of ["light", "dark"] as const) {
    // One browser, signed in once, in each scheme.
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    await made.db.query(`delete from "lines_races"`);
    paced = { calls: 150, ms: 4000, start: 0, served: 0, last: 0 };
    await openRace(page);
    await pickAndCost(page);
    await expect(panel(page).locator("[data-race-cost]")).toBeVisible({ timeout: 15_000 });
    // Every place each car is drawn, and the tower's count beside it, as the page draws them: read in the page, never between. From
    // the panel itself, since the shell draws it in a shadow root the document's own search does not reach.
    await panel(page).evaluate((el) => {
      const doc = el;
      const win = el.ownerDocument.defaultView!;
      const seen: Record<string, { at: number; t: number }[]> = {};
      const tower: Record<string, number[]> = {};
      (win as unknown as { seen: typeof seen; tower: typeof tower }).seen = seen;
      (win as unknown as { seen: typeof seen; tower: typeof tower }).tower = tower;
      // What no count can make, and when it was first said to be finished: where the cars were, and whether the report was there before.
      const said = { odd: [] as string[], finished: null as null | { at: number[]; report: boolean }, percents: 0 };
      (win as unknown as { said: typeof said }).said = said;
      let report = false;
      const look = () => {
        // How many were right in each row, from the top: a place is never above one that has more.
        const rights: number[] = [];
        for (const row of doc.querySelectorAll<HTMLElement>("[data-tower-row]")) {
          const [, , count, right] = [...row.querySelectorAll("td")].map((c) => c.textContent ?? "");
          if (!right?.endsWith("%")) continue;
          const [of, percent] = [parseInt(count ?? "", 10), parseInt(right, 10)];
          said.percents++;
          const made = Array.from({ length: of + 1 }, (_, r) => Math.floor((r / of) * 100)).indexOf(percent);
          if (made < 0) said.odd.push(`${percent}% of ${of}`);
          rights.push(made);
        }
        if (rights.some((r, i) => i > 0 && r > rights[i - 1]!)) said.odd.push(`places: ${rights.join(" then ")} right`);
        const over = doc.querySelector("[data-race-status]")?.textContent?.startsWith("Finished") ?? false;
        if (over && !said.finished) said.finished = { at: [...doc.querySelectorAll<HTMLElement>("[data-car]")].map((c) => Number(c.dataset["at"])), report };
        report ||= [...doc.querySelectorAll("button")].some((b) => b.textContent === "Race again");
        for (const car of doc.querySelectorAll<HTMLElement>("[data-car]")) {
          const id = car.dataset["car"]!;
          const at = Number(car.dataset["at"]);
          const list = (seen[id] ??= []);
          if (list.at(-1)?.at !== at) list.push({ at, t: performance.now() });
        }
        for (const row of doc.querySelectorAll<HTMLElement>("[data-tower-row]")) {
          const n = Number(/(\d+) of \d+/.exec(row.textContent ?? "")?.[1] ?? NaN);
          const list = (tower[row.dataset["towerRow"]!] ??= []);
          if (list.at(-1) !== n) list.push(n);
        }
        win.requestAnimationFrame(look);
      };
      win.requestAnimationFrame(look);
    });
    await panel(page).getByRole("button", { name: "Race", exact: true }).click();
    const track = panel(page).locator("[data-race-track]");
    await expect(track.locator("[data-car]")).toHaveCount(2);
    // Frames of the race, for Nate's look.
    // From the lights to the finish, about every 400 ms, while the race runs on its own clock.
    if (MOTION) {
      for (let i = 1; i <= 10 && !(await status(page).textContent())?.startsWith("Finished"); i++) {
        await panel(page).screenshot({ path: join(MOTION, `race-motion-${scheme}-${String(i).padStart(2, "0")}.png`) });
        await page.waitForTimeout(250);
      }
    }
    await expect(status(page)).toHaveText("Finished: 150 of 150 calls came back.", { timeout: 20_000 });
    // The race's own time, from its first call to its last back: the frames above are taken while it runs, and take time of their own.
    const took = paced.last - paced.start;
    expect(took).toBeGreaterThan(3500);
    expect(took).toBeLessThan(6000);
    const { seen, tower, said } = await panel(page).evaluate((el) => {
      const win = el.ownerDocument.defaultView as unknown as { seen: Record<string, { at: number }[]>; tower: Record<string, number[]>; said: { odd: string[]; finished: { at: number[]; report: boolean } | null; percents: number } };
      return { seen: win.seen, tower: win.tower, said: win.said };
    });
    // Right is of the calls counted beside it: never what that many calls could not make. And it is finished only at the flag, while the
    // report under it, with its Sign, was there before and waited on no car.
    expect(said.percents).toBeGreaterThan(50);
    expect(said.odd).toEqual([]);
    expect(said.finished).toEqual({ at: [1, 1], report: true });
    for (const id of ["made-up/swift-1", "made-up/steady-2"]) {
      const places = (seen[id] ?? []).map((s) => s.at);
      // Between the grid and the finish: at least 8 places, each further on than the one before.
      const between = places.filter((a) => a > 0 && a < 1);
      expect(between.length, `${id} was seen at ${places.join(", ")}`).toBeGreaterThanOrEqual(8);
      expect(places.every((a, i) => i === 0 || a >= places[i - 1]!), `${id} went back: ${places.join(", ")}`).toBe(true);
      expect(places.at(-1)).toBe(1);
      // The last stretch is driven too. It was one step, from three quarters of the way to the flag, in a race as short as this.
      const steps = places.map((a, i) => (i ? a - places[i - 1]! : 0));
      expect(Math.max(...steps), `${id} jumped: ${places.join(", ")}`).toBeLessThan(0.12);
      const counts = tower[id] ?? [];
      expect(counts.filter((n) => n > 0 && n < 75).length, `${id}'s tower said ${counts.join(", ")}`).toBeGreaterThanOrEqual(8);
      expect(counts.every((n, i) => i === 0 || n >= counts[i - 1]!)).toBe(true);
    }
    if (MOTION) await panel(page).screenshot({ path: join(MOTION, `race-motion-${scheme}-finish.png`) });
    // Opened again after it ended, its report is there at once, and no car drives.
    await page.reload();
    await typeRow(page).getByRole("button", { name: "Race", exact: true }).click();
    await expect(panel(page).getByRole("button", { name: "Race again" })).toBeVisible();
    await expect(panel(page).locator("[data-car]")).toHaveCount(0);
  }
});

// The orchestrator's call dec17-start-lights, Nate's to change on his look: the lights follow the real race. They light one by one
// while it is set up, and all go out the moment the first call comes back, so a car never moves under a lit light.
test("the lights follow the real race: lit while nothing is back, all out at the first call, and no car moves under a lit light; light and dark", async ({ page }) => {
  test.setTimeout(90_000);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await made.db.query(`delete from "lines_races"`);
    gate.allowed = 0;
    await openRace(page);
    await pickAndCost(page);
    await expect(panel(page).locator("[data-race-cost]")).toBeVisible({ timeout: 15_000 });
    // Every frame: a car past the grid while any light is lit is a fault.
    await panel(page).evaluate((el) => {
      const win = el.ownerDocument.defaultView as unknown as { faults: string[] };
      win.faults = [];
      const look = () => {
        const lit = el.querySelector<HTMLElement>("[data-lights]");
        if (lit && Number(lit.dataset["lights"]) > 0) for (const car of el.querySelectorAll<HTMLElement>("[data-car]")) if (Number(car.dataset["at"]) > 0) win.faults.push(`${car.dataset["car"]} at ${car.dataset["at"]} under ${lit.dataset["lights"]} lights`);
        el.ownerDocument.defaultView!.requestAnimationFrame(look);
      };
      el.ownerDocument.defaultView!.requestAnimationFrame(look);
    });
    await panel(page).getByRole("button", { name: "Race", exact: true }).click();
    const track = panel(page).locator("[data-race-track]");
    await expect(track.locator("[data-lights]")).toHaveAttribute("data-lights", "5");
    await expect(track.locator("[data-car]")).toHaveAttribute("data-at", "0.000");
    // They hold at five while nothing is back.
    await page.waitForTimeout(800);
    await expect(track.locator("[data-lights]")).toHaveAttribute("data-lights", "5");
    if (MOTION) await panel(page).screenshot({ path: join(MOTION, `race-lights-${scheme}-1-lit.png`) });
    gate.allowed = 12;
    await expect(track.locator("[data-lights]")).toHaveCount(0, { timeout: 10_000 });
    await expect(track).toHaveAttribute("data-lights-out", "5");
    await expect(status(page)).toContainText("Racing: 12 of 40", { timeout: 10_000 });
    if (MOTION) await panel(page).screenshot({ path: join(MOTION, `race-lights-${scheme}-2-out.png`) });
    expect(await panel(page).evaluate((el) => (el.ownerDocument.defaultView as unknown as { faults: string[] }).faults)).toEqual([]);
    gate.allowed = 28;
    await expect(status(page)).toContainText("Finished", { timeout: 10_000 });
  }
});

// Planning's shell order, Part 3: "a race (each batch of calls back is a progress event, so the pane shows it live; the proposed
// lines are its proposal; Sign stays the typed press in Rules, never a pane yes) ... Current work in the rail lists runs going."
test("a race going is in Current work, and the Work pane follows it live to its proposed lines, with no yes of its own; light and dark", async ({ page }) => {
  test.setTimeout(90_000);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await made.db.query(`delete from "lines_races"`);
    gate.allowed = 0;
    await openRace(page);
    await pickAndCost(page);
    await go(page);
    gate.allowed = 10;
    await expect(status(page)).toContainText("Racing: 10 of 40", { timeout: 10_000 });
    // Current work lists it while it goes; it opens Runs.
    const current = page.getByRole("region", { name: "Current work" });
    await expect(current.getByRole("button", { name: "Racing models on type" })).toBeVisible({ timeout: 10_000 });
    await current.getByRole("button", { name: "Racing models on type" }).click();
    const card = page.locator("[data-frame-layout='run'] [data-run]").filter({ hasText: "Racing models on type." });
    await card.getByRole("button", { name: "Show it in the pane" }).click();
    const pane = page.locator("[data-work-pane]");
    const events = pane.locator("[data-events] li");
    await expect(events.last()).toContainText("10 of 40 calls back", { timeout: 10_000 });
    const before = await events.count();
    // Each batch back is one more event, live.
    gate.allowed = 15;
    await expect(events.last()).toContainText("25 of 40 calls back", { timeout: 10_000 });
    expect(await events.count()).toBeGreaterThan(before);
    await shot(page, `shell-3-race-live-${scheme}`);
    gate.allowed = 15;
    await expect(events.last()).toContainText("The race of type finished: 40 of 40 calls came back.", { timeout: 10_000 });
    // It spent money and changed no rule. Its event says what it did, and the pane never says that nothing happened.
    await expect(pane).not.toContainText(/What really happened|Nothing has happened yet|Nothing used yet|Nothing on the trail yet/);
    // Each model's output: its proposed lines, or why it proposes none. Forty made-up cases may be too few for lines.
    await expect(pane.getByRole("region", { name: "Outputs" })).toContainText(/made-up\/swift-1('s proposed lines| proposes no lines) for type/, { timeout: 10_000 });
    // Its lines are an output, never a yes in the pane: no proposal, no Yes button. Signing stays the typed press in Rules.
    await expect(pane.locator("[data-proposal]")).toHaveCount(0);
    await expect(pane.getByRole("button", { name: /^Yes/ })).toHaveCount(0);
    await expect(current.getByRole("button", { name: "Racing models on type" })).toHaveCount(0, { timeout: 10_000 });
    await shot(page, `shell-3-race-done-${scheme}`);
  }
});

test("with reduced motion, nothing moves: no lights, a still line, and cars that jump", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openRace(page);
  await pickAndCost(page, 1500);
  expect(await panel(page).locator(".lines-sweep").evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
  await go(page);
  const track = panel(page).locator("[data-race-track]");
  await expect(track.locator("[data-lights]")).toHaveCount(0);
  expect(await track.locator("[data-car]").evaluate((e) => getComputedStyle(e).transitionDuration)).toBe("0s");
  gate.allowed = 40;
  await expect(status(page)).toHaveText("Finished: 40 of 40 calls came back.", { timeout: 10_000 });
});

test("light and dark: the same race, in each", async ({ browser }) => {
  test.setTimeout(90_000);
  for (const scheme of ["light", "dark"] as const) {
    // A browser of its own for each, signed in afresh.
    const page = await (await browser.newContext({ colorScheme: scheme })).newPage();
    await made.db.query(`delete from "lines_races"`);
    gate.allowed = 0;
    await openRace(page);
    await pickAndCost(page);
    await go(page);
    gate.allowed = 25;
    await expect(panel(page).locator("[data-lights]")).toHaveCount(0, { timeout: 10_000 });
    await expect(status(page)).toContainText("Racing: 25 of 40", { timeout: 10_000 });
    await shot(page, `race-2a-${scheme}`);
    gate.allowed = 15;
    await expect(status(page)).toContainText("Finished", { timeout: 10_000 });
    await page.context().close();
  }
});
