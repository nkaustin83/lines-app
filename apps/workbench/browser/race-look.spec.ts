// What a person sees while Lines works on a race: the wait while the cost is read (1A), and the race itself (2A), over a stand-in
// race. Nate's words, Dec 12, 9:58 a.m.: "some type of processing visual aide ... and another for the actual race (some kind of
// racing visual, like race cars/F1 type of thing that fits Lines aesthetic)." No model is called: the stand-in answers from the
// case's own words, and each call waits until the test lets it come back.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { build } from "./build.ts";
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
const gate = { allowed: 0, readMs: 0 };
let models = [{ id: "made-up/swift-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" as const }];
const OPTIONS = ["bug", "enhancement", "registry-request"];
/** Forty closed issues, each labeled, each saying its label in its words, so the stand-in is right on most. */
const ISSUES = Array.from({ length: 40 }, (_, i) => {
  const label = OPTIONS[i % 3]!;
  return { id: `public-org/history#${i + 1}`, title: i % 5 === 4 ? `Issue ${i + 1}` : `A ${label.replace("-", " ")}, ${i + 1}`, body: "Words.", labels: [label] };
});

test.beforeAll(async () => {
  test.setTimeout(180_000);
  dir = mkdtempSync(join(tmpdir(), "lines-race-look-"));
  build(`pnpm exec vite build --outDir "${dir}" --emptyOutDir`);
  build(`pnpm exec vite build --mode admin --outDir "${dir}" --emptyOutDir=false`);
  const kit = {
    listModels: async () => models,
    closedIssues: async () => (await new Promise((r) => setTimeout(r, gate.readMs)), { kind: "lines-cases", from: "public", about: "", cases: ISSUES }),
    casesFor: race["casesFor"],
    planRace: race["planRace"],
    runRace: race["runRace"],
    lineToSign: race["lineToSign"],
    parseRaceRun: race["parseRaceRun"],
    readRuleset,
    ask: async (...a: unknown[]) => {
      while (gate.allowed <= 0) await new Promise((r) => setTimeout(r, 20));
      gate.allowed--;
      return race["mockAsk"]!(...a).then((r: object) => ({ ...r, costUsd: 0.00003 }));
    },
    pool: () => made.pool,
  } as unknown as RaceKit;
  const rules = { giveYes, convert, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: gitHub.send }) };
  globalThis.fetch = signsIn.fetch;
  const routes = hostedRoutes(rules, { env, auth: () => auth, pool: () => made.pool as PeoplePool, race: kit });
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
  Object.assign(env, { BETTER_AUTH_URL: address, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: owner, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main", LINES_CASES_REPO: "public-org/history" });
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env);
  auth = made.auth;
  for (const table of ["lines_races", "lines_labels"]) await made.db.query(new RegExp(`create table if not exists "${table}"[^;]*;`).exec(text("apps/workbench/server/tables.sql"))![0]);
  await made.db.query(`create unique index if not exists "lines_races_one" on "lines_races" ((true)) where "ended_at" is null`);
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
test.beforeEach(async () => {
  signsIn.says = { login: owner, id: 7, name: owner, email: `${owner}@example.com`, verified: true, expires: 28800 };
  gate.allowed = 0;
  gate.readMs = 0;
  models = [{ id: "made-up/swift-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all" }];
  await made.db.query(`delete from "lines_races"`);
  const files: Record<string, string> = { "rules/lists.json": text("rules/lists.json"), "config/owner.json": text("config/owner.json") };
  for (const id of ["area", "has-proof", "priority", "type"]) for (const f of ["rule.json", "labels.json"]) files[`rules/${id}/${f}`] = text(`rules/${id}/${f}`);
  Object.assign(files, await yesesFor(...["area", "has-proof", "priority", "type"].map((id) => text(`rules/${id}/rule.json`))));
  gitHub = standInGitHub(files, { token: TOKEN, owner, repo: "lines" });
});

const typeRow = (page: Page) => page.locator('[data-rule-row="type"]');
const panel = (page: Page) => typeRow(page).locator("[data-race-panel]");
const openRace = async (page: Page) => {
  await page.goto(`${address}/admin.html`);
  await page.getByRole("button", { name: "Sign in with GitHub", exact: true }).click();
  await expect(page.locator("[data-rules-bar]")).toBeVisible();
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

test("2A: lights out, then a time trial: the car sits on the grid, moves only as calls come back, and finishes", async ({ page }) => {
  await openRace(page);
  await pickAndCost(page);
  await go(page);
  const track = panel(page).locator("[data-race-track]");
  // Wait on what the track holds once all five lights were drawn and went out, never on the lights' passing moments: Dec 16,
  // under the queue's load, five was a moment the check missed. The picture of the lights is for the review alone: taken
  // when they are still up, and nothing rests on it.
  if (await track.locator("[data-lights]").isVisible()) await shot(page, "race-2a-lights");
  await expect(track).toHaveAttribute("data-lights-out", "5");
  await expect(track.locator("[data-lights]")).toHaveCount(0);
  // One model: one car, one row. On the grid until the first count.
  await expect(track.locator("[data-car]")).toHaveCount(1);
  await expect(track.locator("[data-tower-row]")).toHaveCount(1);
  await expect(track.locator("[data-car]")).toHaveAttribute("data-at", "0.000");
  await expect(status(page)).toHaveText("Racing: 0 of 40 calls back. You can leave this page; the race goes on.");
  gate.allowed = 20;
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
    await expect(panel(page).locator("[data-lights]")).toHaveCount(0, { timeout: 4000 });
    gate.allowed = 25;
    await expect(status(page)).toContainText("Racing: 25 of 40", { timeout: 10_000 });
    await shot(page, `race-2a-${scheme}`);
    gate.allowed = 15;
    await expect(status(page)).toContainText("Finished", { timeout: 10_000 });
    await page.context().close();
  }
});
