// Every press in Rules, made by a member, by an admin who is not the owner, and by the owner, over the server's own code. It goes to each
// button there is, on each rule's row, in what a press opens, and in a rule's float, and fails on one that is refused for who pressed it; on
// one that sends anything and did not ask the door whether this person may, src/ruleset/may.ts; and on one that never could be pressed. It
// finds the buttons by looking, so a new one is pressed too. On the way it reads every sentence, there and in Runs, and fails on one that
// tells a member or an admin that what only the owner may do is theirs. The page is the dev server's own, and GitHub, the database, the issues, and the
// model are made up: no model is called, and nothing leaves this machine.
import { readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { convert, giveYes, readRuleset, saveDraft } from "@eve-lines/rules";
import { githubRepo } from "@eve-lines/rules/github";
import { expect, type Page, test } from "@playwright/test";

import { type StandIn, standInGitHub } from "../../../packages/rules/test/stand-in-github.ts";
import { hostedRoutes } from "../server/hosted.ts";
import { poolOver, TOKEN } from "../server/made-up-auth.mjs";
import type { PeoplePool } from "../server/people.ts";
import type { RaceKit } from "../server/race.ts";
import type { Auth } from "../server/sign-in.ts";
import { TOLD_AS_THEIRS } from "../test/owner-acts.ts";
import { asDraft, at, broken, filesOf, type Kept, kept, owner, PHONES, shot, SPACINGS, text } from "./lines-at.ts";

const race = (await import(new URL("../../../packages/race/src/index.ts", import.meta.url).href)) as Record<string, (...a: any[]) => any>;
const REPO = "public-org/history";
const MODEL = { id: "made-up/careful-1", usdPerInputToken: 1e-7, usdPerCall: 0, zeroDataRetention: "all", noTraining: "all" };
type Who = "member" | "admin" | "owner";
const PEOPLE: Record<Who, { login: string; githubId: string; role?: string }> = { owner: { login: owner, githubId: "7" }, admin: { login: "made-up-admin", githubId: "8" }, member: { login: "made-up-member", githubId: "9", role: "member" } };
/** What each of them has to press here. A file line's Reopen is not in Rules yet, and the owner converts what another would send. */
const HAS: Record<Who, string[]> = {
  member: ["copy", "delete", "new", "race", "send", "write"],
  admin: ["copy", "delete", "label", "new", "race", "run", "send", "write"],
  owner: ["convert", "copy", "delete", "label", "missed", "new", "off", "on", "race", "run", "sign", "undo", "where", "write"],
};

/** What the server then did for each of them. A yes that is pressed and never lands is missing here. */
const DID: Record<Who, string[]> = {
  member: ["drafts send"],
  admin: ["drafts send", "labels label", "race plan", "race run"],
  owner: ["drafts take", "labels label", "race plan", "race run", "race sign", "rules convert", "rules delete", "rules off", "rules on", "rules undo", "rules where"],
};

/** Closed issues, each carrying its answers as labels. The model below reads them, and is sure and wrong of one in forty. */
const KINDS = ["bug", "enhancement", "registry-request"];
const ISSUES = Array.from({ length: 240 }, (_, i) => ({ id: `${REPO}#${i + 1}`, title: `Made up, ${i + 1}`, body: "Made up.", labels: [KINDS[i % 3]!] }));
const ask = async (_: unknown, job: { form?: string; options: Record<string, string> }, state: { title: string }) => {
  const n = Number(/(\d+)$/.exec(state.title)![1]);
  const kind = KINDS[(n - 1 + (n % 40 === 0 ? 1 : 0)) % 3]!;
  const pick = job.form === "flag" ? (kind === "bug" ? "yes" : "no") : kind;
  return { reading: { pick, probability: 0.97, confidence: null, ranked: job.form === "flag" ? ["yes", "no"] : Object.keys(job.options), probabilities: { [pick]: 0.97 }, modelId: MODEL.id }, costUsd: 0.00002, inputTokens: 1, outputTokens: 1, ms: 1, error: null };
};

let db: PGlite;
let gitHub: StandIn;
let as: Who = "owner";
/** The repo as every walk begins, and the two races the server has. */
let start: Record<string, string>;
const races: unknown[][] = [];
const env: Record<string, string> = { LINES_ADMINS: `${owner}:7,made-up-admin:8`, LINES_RULES_REPO: `${owner}/lines`, LINES_RULES_BRANCH: "main", LINES_CASES_REPO: REPO };
/** What the server was asked and said since it was last looked at. */
let said: { method: string; what: string; /** What it was asked to do, where it can do more than one thing. */ does: string; status: number; why: string }[] = [];

/** The last Brief, which asked the owner about both. */
const BRIEF = { at: "2026-12-23T14:00:00.000Z", filed: 0, asked: 2, items: [{ subject: `${REPO}#1`, rule: "type", pick: "bug", filed: false }, { subject: `${REPO}#2`, rule: "area", pick: null, filed: false }] };

const AT = "/eve/v1/lines/";
const routes = () => {
  const auth: Auth = { handler: async () => new Response(null), api: { getSession: async () => ({ session: { id: "s" }, user: PEOPLE[as] }), listUserAccounts: async () => [{ id: "a", providerId: "github" }], getAccessToken: async () => ({ accessToken: TOKEN }) } };
  const pool = () => poolOver(db) as PeoplePool;
  const kit = { ...race, listModels: async () => [MODEL], closedIssues: async () => ({ kind: "lines-cases", from: "public", about: "", cases: ISSUES }), readRuleset, ask, pool } as unknown as RaceKit;
  const rules = { giveYes, convert, saveDraft, githubRepo: (at: Parameters<typeof githubRepo>[0]) => githubRepo({ ...at, send: gitHub.send }) };
  return hostedRoutes(rules as never, { env, auth: () => auth, pool, race: kit, briefToday: async () => BRIEF });
};
/** The server's answer to one request, as whoever is signed in. */
const answer = async (method: string, address: string, headers: Record<string, string>, body?: string | null) => {
  const url = new URL(address);
  const route = routes().find((r) => r.path === url.pathname && r.method === method);
  const got = route ? await route.handler(new Request(url, { method, headers: { ...headers, origin: url.origin, "sec-fetch-site": "same-origin" }, ...(body ? { body } : {}) })) : Response.json({ why: "Made up: nothing is there." }, { status: 404 });
  const words = await got.text();
  const why = (() => {
    try {
      return String((JSON.parse(words) as { why?: unknown }).why ?? "");
    } catch {
      return "";
    }
  })();
  const does = String((JSON.parse(body || "{}") as { do?: unknown }).do ?? "");
  said.push({ method, what: url.pathname.replace(AT, ""), does, status: got.status, why });
  return { status: got.status, headers: Object.fromEntries(got.headers), body: words };
};
const post = async (what: string, body: object) => {
  const got = await answer("POST", `${env["BETTER_AUTH_URL"]}${AT}${what}`, { "content-type": "application/json" }, JSON.stringify(body));
  expect(got.status, got.body).toBe(200);
};

const NEW_ONE = { ...JSON.parse(text("rules/has-proof/rule.json")), id: "new-one", acceptedBy: null, acceptedAt: null };
const LABELS = JSON.parse(text("rules/has-proof/labels.json"));
const mine = (id: string): Kept => {
  const [, rule, labels] = kept(id);
  return [id, JSON.stringify({ ...JSON.parse(rule), acceptedBy: owner, acceptedAt: "2026-12-08T01:33:08-06:00" }), labels];
};
// A trace keeps the page as it is at every press, and is a third of the time this takes. What fails says which press it was, so none is kept.
test.use({ trace: "off" });
test.beforeAll(async ({}, info) => {
  env["BETTER_AUTH_URL"] = info.project.use.baseURL!;
  db = new PGlite();
  await db.exec(readFileSync(new URL("../server/tables.sql", import.meta.url), "utf8"));
  for (const { login, githubId } of Object.values(PEOPLE)) await db.query(`insert into "lines_user" ("id", "name", "email", "emailVerified", "login", "githubId") values ($1, $2, $3, true, $2, $1)`, [githubId, login, `${login}@example.com`]);
  // Two that were raced, one of them a Flag; one that was not; one that is off; one converted here; and a draft in the repo.
  start = { ...(await filesOf([mine("type"), mine("is-bug"), mine("has-proof"), mine("area"), asDraft(kept("priority"))])), "rules/is-bug/cases.json": text("rules/is-bug/cases.json") };
  gitHub = standInGitHub(start, { token: TOKEN, owner, repo: "lines" });
  as = "owner";
  await post("rules", { do: "off", rule: "area" });
  await post("rules", { do: "convert", rule: NEW_ONE, labels: LABELS });
  start = gitHub.files();
  for (const { rule } of (await readRuleset(start)).rules.filter((r) => ["type", "is-bug"].includes(r.id))) {
    const of = rule.id === "type" ? null : JSON.parse(start["rules/is-bug/cases.json"]!);
    const planned = race["planRace"]!({ rule, cases: race["casesFor"]!({ cases: ISSUES }, rule, of), from: "public", models: [MODEL] });
    const { run } = await race["runRace"]!(planned.plan, { capUsd: 1, ask, report: "made up", now: () => new Date("2026-12-09T22:00:00.000Z") });
    races.push([crypto.randomUUID(), rule.id, JSON.stringify(run)]);
  }
});
test.afterAll(() => db?.close());

/** An empty page at the same address: what a browser keeps is set there, where no page of Lines' is open to keep its own over it. */
const EMPTY = "/made-up-empty";
/** The repo, the database, and this browser as every walk begins, and Rules open. */
const fresh = async (page: Page, who: Who) => {
  await page.goto(EMPTY);
  await settled(page);
  gitHub = standInGitHub(start, { token: TOKEN, owner, repo: "lines" });
  for (const t of ["lines_races", "lines_labels", "lines_drafts", "lines_kept", "lines_comments", "lines_comments_seen"]) await db.query(`delete from "${t}"`);
  for (const r of races) await db.query("insert into lines_races (id, rule, by, cap_usd, started_at, ended_at, run) values ($1, $2, 'made-up', 1, '2026-12-09T22:00:00Z', '2026-12-09T22:00:00Z', $3)", r);
  as = "member";
  await post("drafts", { do: "send", key: "one", rule: { ...NEW_ONE, id: "sent-one" }, labels: LABELS });
  as = who;
  await page.evaluate(([me, draft]) => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(`wx.lines.ruleset-drafts.${me}`, draft!);
  }, [PEOPLE[who].login, JSON.stringify([{ key: "draft-1", rule: { ...NEW_ONE, id: "my-own" }, labels: LABELS, savedAt: "2026-12-20T10:00:00-06:00" }])]);
  await page.goto("/admin.html?layout=canvas");
  await expect(page.locator("[data-ruleset]:not([data-reading])")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-rule-row="my-own"]')).toBeVisible();
  await expect(page.locator('[data-rule-row="type"]')).toBeVisible();
  await settled(page);
};
/** Counts what the page has asked and has no answer to yet, from the moment it asks. */
const counted = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { asked: number };
    w.asked = 0;
    const fetched = window.fetch;
    window.fetch = (...a) => {
      w.asked++;
      return fetched(...a).finally(() => w.asked--);
    };
  });
/** Nothing is on its way to the server or back, and it has stayed so while the page drew what came. */
const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        let quiet = 0;
        const look = () => ((quiet = (window as unknown as { asked: number }).asked ? 0 : quiet + 1) < 3 ? void requestAnimationFrame(look) : done());
        requestAnimationFrame(look);
      }),
  );

/** A button, by where it is, what it says, and what it asked the door, `press`: a row's Race opens its panel, and the panel's Race starts one. */
type Seen = { where: string; words: string; press: string | null; off: boolean; /** It folds away what it opened. */ folds: boolean; n: string };
const idOf = (b: Pick<Seen, "where" | "words" | "press">) => `${b.where}: ${b.words}${b.press ? ` (${b.press})` : ""}`;
/**
 * Every button a person sees in Rules and in the float on top of it, each with a number to press it by. A row in a float is the base's, and
 * opens what it names. It is known by its label, so each is pressed once, and not once for every rule; and so is a button of the form that
 * only moves a line of it, and one that folds a section, whose words count what is in it.
 */
const buttons = (page: Page): Promise<Seen[]> =>
  page.evaluate(() => {
    const w = window as unknown as { n?: number };
    const rules = [...document.querySelectorAll("*")].find((e) => e.shadowRoot?.querySelector("[data-ruleset]"))?.shadowRoot;
    const top = [...document.querySelectorAll<HTMLElement>("[data-float]")].sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex)).pop();
    return [...(rules?.querySelectorAll<HTMLButtonElement>("[data-ruleset] button") ?? []), ...(top?.querySelectorAll<HTMLButtonElement>("button") ?? [])]
      .filter((b) => b.checkVisibility({ visibilityProperty: true }))
      .map((b) => {
        b.dataset["n"] ??= String((w.n = (w.n ?? 0) + 1));
        const row = b.closest("[data-rule-row]")?.getAttribute("data-rule-row");
        const where = b.closest("[data-float]") ? "a float" : row ? `on ${row}` : b.closest("[data-write]") ? "the form" : "Rules";
        const words = (b.getAttribute("aria-label") ?? b.textContent ?? "").trim().replace(/\s+/g, " ");
        const fold = /^[▸▾]/.exec(words)?.[0];
        return { where, words: fold ? `${fold} a section` : b.matches("[data-float] [data-row]") || (where === "the form" && !b.dataset["press"]) ? words.split(": ")[0]! : words, press: b.dataset["press"] ?? null, off: b.disabled, folds: b.getAttribute("aria-expanded") === "true", n: b.dataset["n"] };
      });
  });
/** What a person would write or tick before the next press, where a panel waits for it, and what that brings in turn. */
const fill = async (page: Page): Promise<void> => {
  const empty = await page.evaluate(() => {
    const rules = [...document.querySelectorAll("*")].find((e) => e.shadowRoot?.querySelector("[data-ruleset]"))?.shadowRoot;
    const of = <T extends Element>(css: string) => [...(rules?.querySelectorAll<T>(css) ?? [])];
    const number = (e: HTMLElement) => (e.dataset["fill"] ??= String(Math.random()));
    const boxes = of("[data-race-panel]").flatMap((p) => {
      const all = [...p.querySelectorAll<HTMLInputElement>('fieldset input[type="checkbox"]:enabled')];
      return all.length && !all.some((b) => b.checked) ? [number(all[0]!)] : [];
    });
    return {
      boxes,
      picks: of<HTMLSelectElement>("[data-copy-panel] select").filter((e) => e.value === "").map((e) => ({ n: number(e), last: e.options.length - 1 })),
      names: [
        ...of<HTMLInputElement>('[data-copy-panel] input[type="text"]').map((e) => ({ e, words: "made-up" })),
        ...of<HTMLInputElement>('[data-sign] input[type="text"]').map((e) => ({ e, words: e.closest("[data-rule-row]")?.getAttribute("data-rule-row") ?? "" })),
      ].filter(({ e }) => e.value === "").map(({ e, words }) => ({ n: number(e), words })),
    };
  });
  for (const n of empty.boxes) await page.locator(`[data-fill="${n}"]`).check();
  for (const { n, last } of empty.picks) await page.locator(`[data-fill="${n}"]`).selectOption({ index: last });
  for (const { n, words } of empty.names) await page.locator(`[data-fill="${n}"]`).fill(words);
  if (!empty.boxes.length && !empty.picks.length && !empty.names.length) return;
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return fill(page);
};

/** The yes to what a press asked first: CHANGE_WORDS in src/ruleset/ruleset-view.tsx. */
const YES = /^(Turn it o|Reopen it|Back to a draft|Delete it)/;
const SHUTS = ["Cancel", "Close", "Back", "Back to the types", "Back to Rules"];
/** Refused for who they are, in the words of the server or the page. They may stand right after a button's words, with no space between. */
const FOR_WHO = /Only (?:Lines' owner|this Lines' (?:owner|admins?)|\S+ gives a yes)/g;
const refusals = async (page: Page) => (await page.locator("[data-ruleset]").allTextContents()).join(" ").match(FOR_WHO)?.length ?? 0;

/** Each sentence there that says an owner's act is the reader's own. A heading is one, and so is what stands on each side of a colon. */
const toldAsTheirs = async (page: Page, where: string) => (await page.locator(where).allInnerTexts()).flatMap((all) => all.split(/\n|(?<=[.:]) /)).filter((s) => TOLD_AS_THEIRS.test(s));

/**
 * Presses every button this person has, each once, and says what went wrong. It goes on from where a press leaves it for as long as there is one
 * not pressed yet, what only moves the page first and what closes last. For those it cannot come to from there, it begins again from the start,
 * by the presses that first led to them.
 */
async function walk(page: Page, who: Who) {
  const wrong: string[] = [];
  /** What this person read that says an owner's act is theirs. */
  const theirs = new Set<string>();
  const made = new Set<string>();
  /** What the server did for them. A press that only asks first, and is never told yes, does nothing. */
  const did = new Set<string>();
  const met = new Map<string, Seen>();
  /** The press after which a button was first there. None, where it is there from the start. */
  const after = new Map<string, string | null>();
  const pressed = new Set<string>();
  /** The rules that are there from the start. One that the walk itself made goes as it begins again, and is like one of these. */
  const rows = new Set<string>();
  const ours = async () => (await buttons(page)).filter((b) => !b.where.startsWith("on ") || rows.has(b.where));
  const waits = (b: Seen) => !b.off && !pressed.has(idOf(b));
  const look = async (last: string | null) => {
    await fill(page);
    for (const s of await toldAsTheirs(page, "[data-ruleset], [data-float]")) theirs.add(s);
    const now = await ours();
    for (const b of now) {
      const id = idOf(b);
      if (!met.has(id) || (met.get(id)!.off && !b.off)) after.set(id, last === id ? (after.get(id) ?? null) : last);
      if (!met.has(id) || !b.off) met.set(id, b);
    }
    return now;
  };
  /** Presses one, and says whether Rules still shows. */
  const press = async (b: Seen) => {
    const want = idOf(b);
    // A yes within half a second of its question asks again, as a person's could not.
    if (YES.test(b.words)) await page.waitForTimeout(550);
    const before = await refusals(page);
    said = [];
    await page.locator(`[data-n="${b.n}"]`).click().catch((e: Error) => {
      throw new Error(`${want}, by ${who}: ${e.message}`);
    });
    await settled(page);
    const told = said.filter((s) => s.status === 401 || s.status === 403 || new RegExp(FOR_WHO.source).test(s.why));
    if (told.length) wrong.push(`${want}, pressed by ${who}: the server refuses it. ${told[0]!.why}`);
    else if ((await refusals(page)) > before) wrong.push(`${want}, pressed by ${who}: the page refuses it for who they are`);
    if (b.press === null && said.some((s) => s.method === "POST" && s.what !== "kept")) wrong.push(`${want}: it sends ${said.find((s) => s.method === "POST" && s.what !== "kept")!.what}, and did not ask the door`);
    for (const s of said) if (s.method === "POST" && s.what !== "kept" && s.status === 200) did.add(`${s.what} ${s.does}`.trim());
    if (b.press) made.add(b.press);
    pressed.add(want);
    return (await page.locator("[data-ruleset]").count()) > 0;
  };
  const order = (b: Seen) => (b.words === "Back to Rules" || b.folds ? 5 : ["new", "write"].includes(b.press ?? "") || b.words === "Copy it" ? 4 : SHUTS.includes(b.words) ? 3 : YES.test(b.words) ? 2 : b.press ? 1 : 0);
  let begun = 1;
  const begin = async () => {
    begun++;
    await fresh(page, who);
    await look(null);
  };
  await fresh(page, who);
  for (const b of await buttons(page)) if (b.where.startsWith("on ")) rows.add(b.where);
  await look(null);
  for (;;) {
    // On from here, until nothing here is left to press.
    for (;;) {
      const now = await ours();
      const over = now.filter((b) => b.where === "a float");
      const known = [...met.keys()];
      const next = (over.length ? over : now).filter(waits).sort((a, b) => order(a) - order(b) || known.indexOf(idOf(b)) - known.indexOf(idOf(a)))[0];
      if (next) {
        if (!(await press(next))) break;
        await look(idOf(next));
      } else if (over.length) {
        await page.keyboard.press("Escape");
        await settled(page);
        // The next one down, if there is one, is then the one on top.
        if ((await buttons(page)).find((b) => b.where === "a float")?.n === over[0]!.n) break;
      } else break;
    }
    // One that was met and is out of reach from here: by what first led to it, from where the page stands if that can be, or from the start.
    const left = [...met.values()].find(waits);
    if (!left) break;
    const way: string[] = [];
    for (let id: string | null = idOf(left); id && !way.includes(id); id = after.get(id) ?? null) way.unshift(id);
    /** Goes there, and gives the one that was not there to press, if one was not. What a press opens may still be drawing. */
    const go = async (most: number) => {
      for (const id of way) {
        const there = async () => (await look(null)).find((x) => idOf(x) === id && !x.off);
        let b = await there();
        for (const from = Date.now(); !b && Date.now() - from < most; b = await there()) await page.waitForTimeout(50);
        if (!b) return id;
        if (!(await press(b))) return id === way.at(-1) ? null : id;
      }
      return null;
    };
    if (await go(0)) {
      await begin();
      const gone = await go(5_000);
      if (gone) throw new Error(`${way.join(", then ")}, by ${who}: "${gone}" was there to press, and is not now`);
    }
    await look(idOf(left));
  }
  for (const b of met.values()) if (b.press && !pressed.has(idOf(b))) wrong.push(`${idOf(b)}: it never could be pressed`);
  return { wrong, made: [...made].sort(), did: [...did].sort(), theirs: [...theirs].sort(), pressed: pressed.size, begun };
}

for (const who of ["member", "admin", "owner"] as const)
  test(`every press in Rules that a person sees is one they may make: ${who === "owner" ? "the" : who === "admin" ? "an" : "a"} ${who}`, async ({ page }) => {
    test.setTimeout(240_000);
    page.setDefaultTimeout(15_000);
    await counted(page);
    await page.route(`**${EMPTY}`, (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.route(`**${AT}**`, async (r) => {
      const q = r.request();
      const got = await answer(q.method(), q.url(), { "content-type": "application/json" }, q.postData());
      await r.fulfill(got).catch(() => {});
    });
    const { wrong: refused, made, did, theirs, pressed, begun } = await walk(page, who);
    console.log(`${who}: ${pressed} buttons pressed, from the start ${begun} times`);
    expect(refused).toEqual([]);
    expect(made).toEqual(HAS[who]);
    expect(did).toEqual(DID[who]);
    // The owner reads these, so the reading finds them where they are. Nobody else does.
    if (who === "owner") expect(theirs).toContain("nothing runs it until you turn it on.");
    else expect(theirs).toEqual([]);
    await fresh(page, who);
    await shot(page, `who-may-${who}`);
    // Fewer buttons leave a row's words another place to stand, and they are whole there too.
    const wrong: string[] = [];
    for (const spacing of SPACINGS) for (const width of [...PHONES, 1280]) {
      await at(page, width, spacing);
      wrong.push(...(await broken(page.locator("[data-ruleset]"))).map((w) => `${width}, ${spacing}: ${w}`));
    }
    expect(wrong).toEqual([]);
  });

for (const who of ["member", "admin", "owner"] as const)
  test(`Runs says whose it is to sign what a race found, and whom the Brief asked: ${who === "owner" ? "the" : who === "admin" ? "an" : "a"} ${who}`, async ({ page }) => {
    await counted(page);
    await page.route(`**${EMPTY}`, (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.route(`**${AT}**`, async (r) => {
      const q = r.request();
      await r.fulfill(await answer(q.method(), q.url(), { "content-type": "application/json" }, q.postData())).catch(() => {});
    });
    await fresh(page, who);
    await page.goto("/admin.html?layout=run");
    const cards = page.locator("[data-frame-layout='run'] [data-run]");
    await expect(cards).toHaveCount(3, { timeout: 15_000 });
    const theirs = new Set<string>();
    let all = "";
    const read = async () => {
      await settled(page);
      all += (await page.locator("body").innerText()).replace(/\s+/g, " ");
      for (const s of await toldAsTheirs(page, "body")) theirs.add(s);
    };
    for (const card of await cards.all()) {
      await card.getByRole("button", { name: "Show it in the pane" }).click();
      await read();
      const made = page.locator("[data-output]");
      if (!(await made.count())) continue;
      await made.first().click();
      await read();
      await page.keyboard.press("Escape");
    }
    const mine = who === "owner";
    expect(all).toContain(mine ? "To sign them, open type's race in Rules and type its name." : "To sign them, the owner opens type's race in Rules and types its name.");
    expect(all).toContain(`type suggested bug, and asked ${mine ? "you" : "the owner"}.`);
    if (mine) expect(theirs.size).toBeGreaterThan(1);
    else expect([...theirs]).toEqual([]);
  });
