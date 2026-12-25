// The live page, as a visitor meets it: wb-15. The page is built, as it would be to go live, and served from this machine, so
// it shows that a built page has only visitors, wherever it is. Planning's word, Dec 10: "A visitor is never treated as me, and
// cannot accept, convert, delete, or sign."
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize } from "node:path";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { build } from "./build.ts";
import { pressAfter } from "./lines-at.ts";
import { dropFolder, tempFolder } from "../test/temp-folder.ts";

const ROOT = new URL("../../../", import.meta.url);
const { github: owner } = JSON.parse(readFileSync(new URL("config/owner.json", ROOT), "utf8")) as { github: string };
const ACCEPTED = readdirSync(new URL("rules/", ROOT), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => JSON.parse(readFileSync(new URL(`rules/${d.name}/rule.json`, ROOT), "utf8")) as { id: string; acceptedBy: string | null })
  .filter((r) => r.acceptedBy !== null)
  .map((r) => r.id)
  .sort();

// One build and one server for the file.
test.describe.configure({ mode: "serial" });
let dir = "";
let server: Server;
let address = "";
test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = tempFolder("lines-visitor-");
  build(`pnpm exec vite build --outDir "${dir}" --emptyOutDir`);
  const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
  server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)).replace(/^[\\/]+/, "");
    const file = join(dir, path || "index.html");
    if (!file.startsWith(dir) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const at = server.address();
  address = `http://localhost:${typeof at === "object" && at ? at.port : 0}/`;
});
test.afterAll(() => {
  server?.close();
  if (dir) dropFolder(dir);
});

const DRAFT = { kind: "lines-rule", version: 1, id: "nates-own-draft", question: "Pick.", options: [{ id: "a", sentence: "A." }, { id: "b", sentence: "B." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "Nate, by hand", acceptedBy: null, acceptedAt: null };

/** The page, on a browser where Nate's own drafts were once kept, and where asking for a folder would be seen. */
const open = async (page: Page) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol !== "data:" && (r.method() !== "GET" || u.origin !== new URL(address).origin || u.pathname.startsWith("/eve"))) sent.push(`${r.method()} ${r.url()}`);
  });
  await page.addInitScript(
    ([who, draft]) => {
      localStorage.setItem(`wx.lines.rule-drafts.${who}`, JSON.stringify([{ rule: draft, savedAt: "" }]));
      localStorage.setItem(`wx.lines.ruleset-drafts.${who}`, JSON.stringify([{ key: "k", rule: draft, labels: {}, savedAt: "" }]));
      (window as any).asked = 0;
      (window as any).showDirectoryPicker = async () => {
        (window as any).asked++;
        throw new DOMException("no", "AbortError");
      };
    },
    [owner, DRAFT] as const,
  );
  await page.goto(`${address}?layout=canvas`);
  await expect(page.locator("[data-ruleset]")).toBeVisible();
  return sent;
};

test("a rule's own page and its float tell a visitor when the page was built, since that is how old its words are", async ({ page }) => {
  await open(page);
  const facts = (of: Locator) => of.locator("section").filter({ hasText: /^About the rule/ }).locator("li");
  const LAST_READ = /^Last read\s*When this page was built, [A-Z][a-z]{2}\s\d{1,2}\sat\s\d{1,2}:\d{2}\s[AP]M/;
  await page.locator(`[data-rule-row="${ACCEPTED[0]}"] [data-mention]`).click();
  await expect(facts(page.locator(`[data-float="lines/rule/${ACCEPTED[0]}"]`)).first()).toHaveText(LAST_READ);
  await page.goto(`${address}?layout=record&of=lines/rule/${ACCEPTED[0]}`);
  await expect(facts(page.locator('article[data-frame-layout="record"]')).first()).toHaveText(LAST_READ);
});

test("a visitor sees the accepted rules, and not one button that changes anything", async ({ page }) => {
  await open(page);
  expect((await page.locator("[data-rule-row] [data-mention]").allInnerTexts()).sort()).toEqual(ACCEPTED);
  await expect(page.getByRole("button", { name: /New rule|Convert|Copy to project|Keep writing|Turn o|Undo|Delete|Accept|Sign(?! in)|Lines folder/i })).toHaveCount(0);
  await expect(page.getByText("nates-own-draft")).toHaveCount(0);
  await expect(page.locator("[data-rule-draft], [data-rule-labels]")).toHaveCount(0);
  // Nor is a visitor told to race or sign.
  await expect(page.locator("[data-about-lines]")).toHaveCount(0);
});

test("a visitor is never taken for Nate: nothing is kept under Nate's name", async ({ page }) => {
  await open(page);
  const keys = () => page.evaluate(() => Object.keys(localStorage));
  const before = await keys();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.locator("[data-rules-section] h3 button").first().click();
  await page.getByRole("button", { name: /^.?\s*Settings$/ }).click();
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await page.locator("[data-ask-box] input").fill("hello");
  await page.waitForTimeout(300);
  const added = (await keys()).filter((k) => !before.includes(k));
  expect(added.length).toBeGreaterThan(0);
  expect(added.filter((k) => k.includes(owner))).toEqual([]);
  expect(added.filter((k) => k.includes("-visitor-")).length).toBeGreaterThan(0);
});

test("a visitor's dock says in words that no agent is plugged in, and nothing leaves the page", async ({ page }) => {
  const sent = await open(page);
  for (const words of ["create a rule for stale issues", "accept all drafts", "delete type"]) {
    await page.locator("[data-ask-box] input").fill(words);
    await page.keyboard.press("Enter");
    await expect(page.getByText("No agent is plugged in here. This page shows Lines' rules, to read.")).toBeVisible();
    expect((await page.locator("[data-rule-row] [data-mention]").allInnerTexts()).sort()).toEqual(ACCEPTED);
  }
  expect(sent).toEqual([]);
});

test("a visitor's page has no chat: no Chat button, and a tag opens none", async ({ page }) => {
  const sent = await open(page);
  await expect(page.locator("[data-chat-toggle]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chat", exact: true })).toHaveCount(0);
  await page.locator("[data-ask-box] input").fill("@eve what rules are here?");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No agent is plugged in here. This page shows Lines' rules, to read.")).toBeVisible();
  await expect(page.locator("[data-chat]")).toHaveCount(0);
  expect(sent).toEqual([]);
});

test("every button in Rules, pressed, asks for no folder, sends nothing, and changes no rule", async ({ page }) => {
  const sent = await open(page);
  // All but Sign in, which leaves the page: the next check.
  const buttons = page.locator("[data-ruleset] button").filter({ hasNotText: "Sign in" });
  for (let i = 0; i < (await buttons.count()); i++) {
    await buttons.nth(i).click();
    await page.keyboard.press("Escape");
  }
  for (const shut of await page.locator('[data-rules-section] h3 button[aria-expanded="false"]').all()) await shut.click();
  expect(await page.evaluate(() => (window as any).asked)).toBe(0);
  expect(sent).toEqual([]);
  expect((await page.locator("[data-rule-row] [data-mention]").allInnerTexts()).sort()).toEqual(ACCEPTED);
});

test("Sign in goes to the page an admin signs in to, and the visitor's page asks no one who is looking", async ({ page }) => {
  const sent = await open(page);
  await expect(page.locator("[data-rules-folder]")).toContainText("Only this Lines' owner can change one.");
  expect(sent).toEqual([]);
  await page.route("**/admin.html", (r) => r.fulfill({ contentType: "text/html", body: "the admin's page" }));
  await page.locator("[data-ruleset]").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(`${address}admin.html`);
});

test("a visitor's rail has its foot: no one is signed in, a Sign in button, and a menu with nothing of an account", async ({ page }) => {
  for (const [size, viewport] of [["wide", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    await page.goto(`${address}?layout=canvas`);
    // Where the rail is out of sight, Rules' own Sign in is there.
    await expect(page.locator("[data-ruleset]").getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    if (size === "phone") await page.locator("[data-phone-rail]").click();
    const foot = page.locator("[data-rail-foot]");
    await expect(foot).toBeInViewport({ ratio: 1 });
    await foot.locator("[data-rail-who]").click();
    const menu = page.locator("[data-rail-menu]");
    await expect(menu).toContainText("Not signed in.");
    await expect(menu.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    await expect(menu.getByRole("link")).toHaveText(["Home page", "Docs"]);
    const to = process.env["LINES_PHASE_H"];
    if (to) await page.screenshot({ path: `${to}/11-visitor-${size}-light.png` });
    await menu.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator("[data-settings]")).toBeVisible();
    await expect(page.locator("[data-settings-row]")).toHaveCount(0);
  }
  await page.route("**/admin.html", (r) => r.fulfill({ contentType: "text/html", body: "the admin's page" }));
  await page.locator("[data-rail-foot]").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\.html$/);
});

// Seen on the live page as a stranger, Dec 20: it opened on an empty Needs you, with no Sign in in view on a phone.
for (const [size, viewport] of [["wide", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`a visitor with no place in the address opens on Rules, with Sign in in view, ${size}; and Needs you says what would be there`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(address);
    const rules = page.locator("[data-ruleset]");
    await expect(rules.getByRole("button", { name: "Sign in", exact: true })).toBeInViewport();
    await expect(page.locator("[data-rule-row]").first()).toBeInViewport();
    const look = async (name: string) => {
      const out = process.env["LINES_PHASE_H"];
      if (!out) return;
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.screenshot({ path: `${out}/${name}-${size}-${colorScheme}.png` });
      }
    };
    await look("visitor-1-opens");
    // Each Sign in goes under its words where the row does not hold both. It is looked at once, at every width.
    if (size === "wide") expect(await pressAfter(page, page.locator("[data-rules-folder]"))).toEqual([]);
    // One who goes to Needs you, by its row, its tab, or its address, is told what it is, with the way in.
    await page.goto(`${address}?layout=brief`);
    const needs = page.locator("[data-visitor-needs]");
    await expect(needs).toContainText("What waits for you shows here once you sign in.");
    await expect(needs.getByRole("button", { name: "Sign in", exact: true })).toBeInViewport();
    await expect(page.getByText("Nothing needs you right now.")).toBeInViewport();
    await look("visitor-2-needs-you");
    if (size === "wide") expect(await pressAfter(page, needs)).toEqual([]);
  });
}
