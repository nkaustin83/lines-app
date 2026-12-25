// The two fonts Lines' look draws in come with a page's code, so its first words are drawn in them and never move. The page is a real build,
// since only a build gives a font file its name, and each file comes after the same wait, as over a network. The answers are made up, and
// come later than any font, so what they move is never taken for a font's doing. Then the fonts are late on purpose, with the answers quick:
// later than the code, and never.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { dropFolder, tempFolder } from "../test/temp-folder.ts";
import { build } from "./build.ts";
import { kept, madeUp, SHOTS } from "./lines-at.ts";

// In turn, in one worker: each page is built once.
test.describe.configure({ mode: "default" });
const FILE_MS = 120;
const ANSWER_MS = 900;
/** How long after the page's code a late font comes: inside the 400 ms that a page waits for one, src/first-fonts.ts. */
const LATE_MS = 250;
const MOST_MS = 400;
/** What a page may take beside that wait, on a busy machine, from its code to its first words. */
const SPARE_MS = 800;
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
let [dir, address] = ["", ""];
let server: Server;
/** Every font file asked for, by its name before the build's own letters. */
let asked: string[] = [];
/** How the files come, for one test: how much later than the rest a font is, or "never", and how long an answer takes. */
let comes: { font: number | "never"; answer: number } = { font: 0, answer: ANSWER_MS };
/** The fonts that never came, still open. */
let held: ServerResponse[] = [];
test.beforeEach(() => {
  asked = [];
  comes = { font: 0, answer: ANSWER_MS };
});
test.afterEach(() => {
  for (const res of held.splice(0)) res.destroy();
});

test.beforeAll(async () => {
  test.setTimeout(180_000);
  dir = tempFolder("lines-first-fonts-");
  build(`pnpm exec vite build --outDir "${dir}" --emptyOutDir`);
  for (const mode of ["admin", "setup"]) build(`pnpm exec vite build --mode ${mode} --outDir "${dir}" --emptyOutDir=false`);
  const { says } = await madeUp(["area", "is-bug", "type", "urgency"].map(kept));
  server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    const asks = pathname.startsWith("/eve/v1/");
    await new Promise((r) => setTimeout(r, asks ? comes.answer : FILE_MS));
    if (asks) {
      const said = says[pathname.replace("/eve/v1/lines/", "")];
      return void res.writeHead(said ? 200 : 503, { "content-type": "application/json" }).end(JSON.stringify(said?.() ?? { why: "Made up: nothing is there." }));
    }
    const file = join(dir, normalize(decodeURIComponent(pathname)).replace(/^[\\/]+/, ""));
    if (!file.startsWith(dir) || !existsSync(file)) return void res.writeHead(404).end();
    if (file.endsWith(".woff2")) {
      asked.push(/([\w-]+)-[\w-]{8}\.woff2$/.exec(file)?.[1] ?? file);
      if (comes.font === "never") return void held.push(res);
      await new Promise((r) => setTimeout(r, Number(comes.font)));
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
  const at = server.address();
  address = `http://localhost:${typeof at === "object" && at ? at.port : 0}`;
});
test.afterAll(() => {
  server?.close();
  if (dir) dropFolder(dir);
});

/** What was drawn frame by frame, from the first word until both fonts are there: when the first word was, how many frames had words and not their font, and how far a word moved as it came. */
type Seen = { first: number | null; bare: number; moved: { words: string; px: number }[] };
const watched = (page: Page) =>
  page.addInitScript(() => {
    const seen: Seen = { first: null, bare: 0, moved: [] };
    Object.assign(window, { seen });
    let before = new Map<Element, DOMRect>();
    const wordsOf = (root: ParentNode, into: Map<Element, DOMRect>) => {
      for (const e of root.querySelectorAll("*")) {
        if (e.shadowRoot) wordsOf(e.shadowRoot, into);
        if (e.closest("svg, script, style") || ![...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) continue;
        const box = e.getBoundingClientRect();
        if (box.width && box.height) into.set(e, box);
      }
      return into;
    };
    const frame = () => {
      // The words are measured first: a browser takes up a font only as it lays out words in it, so asked before, it says none is there.
      const now = document.body ? wordsOf(document.body, new Map()) : new Map<Element, DOMRect>();
      const faces = [...document.fonts].filter((f) => /^["']?Geist( Mono)?["']?$/.test(f.family));
      const coming = !faces.length || faces.some((f) => f.status === "loading") || !faces.some((f) => f.status === "loaded");
      if (now.size) seen.first ??= performance.now();
      if (coming && now.size) seen.bare++;
      // One frame to the next, so what the server's answers move is not counted as the font's.
      if (!coming && before.size)
        for (const [e, was] of before) {
          const is = now.get(e);
          const px = is ? Math.max(Math.abs(is.x - was.x), Math.abs(is.y - was.y), Math.abs(is.width - was.width), Math.abs(is.height - was.height)) : 0;
          if (px >= 0.5) seen.moved.push({ words: (e.textContent ?? "").trim().slice(0, 40), px: Math.round(px * 10) / 10 });
        }
      before = coming ? now : new Map();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

/** A picture of the page as it is, by Chrome itself: Playwright's own waits for every font. */
const shotNow = async (page: Page, name: string) => {
  if (!SHOTS) return;
  const { data } = await (await page.context().newCDPSession(page)).send("Page.captureScreenshot");
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
};

const [WORDS, FIGURES] = ["geist-variable", "geist-mono-variable"];
for (const [what, path, shows, fonts] of [
  ["the page an admin works in", "/admin.html?layout=canvas", "[data-rule-row]", [FIGURES, WORDS]],
  ["the page anyone may read", "/index.html", "main", [FIGURES, WORDS]],
  ["the setup page", "/setup.html", "main, form, h1", [WORDS]],
] as const)
  for (const width of [390, 1280]) {
    const opened = async (page: Page) => {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 800 });
      await watched(page);
      await page.goto(address + path, { waitUntil: "commit" });
      await expect(page.locator(shows).first()).toBeVisible({ timeout: 15_000 });
    };
    const seenBy = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);

    test(`${what}, ${width} px wide, with its fonts later than its code: its first words wait for them, so none is drawn in another font and none moves`, async ({ page }) => {
      comes = { font: LATE_MS, answer: 20 };
      await opened(page);
      await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
      const seen = await seenBy(page);
      expect.soft(seen.bare, "frames with words and not their font").toBe(0);
      expect.soft(seen.moved, "what moved as a font came").toEqual([]);
      expect.soft(asked.sort(), "each font, once, and no other").toEqual(fonts);
    });

    test(`${what}, ${width} px wide, with fonts that never come: its words are on the page all the same, in the device's own, by ${MOST_MS} ms from its code`, async ({ page }) => {
      comes = { font: "never", answer: 20 };
      await opened(page);
      const seen = await seenBy(page);
      const code = await page.evaluate(() => Math.max(...(performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((r) => r.name.endsWith(".js")).map((r) => r.responseEnd)));
      expect(held.length, "the fonts are still on their way").toBe(fonts.length);
      expect(seen.bare, "frames with words and not their font").toBeGreaterThan(0);
      expect(seen.first! - code, "from the code to the first words, in ms").toBeLessThan(MOST_MS + SPARE_MS);
      await shotNow(page, `no-font-${path.slice(1, 4)}-${width}`);
    });

    test(`${what}, ${width} px wide: its first words are drawn in Lines' own fonts, each asked for once, and none moves as a font comes`, async ({ page }) => {
      await opened(page);
      await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");
      // A font asked for early and drawn in by nothing stays unloaded here, so what is loaded is what the page uses.
      const used = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family.replace(/["']/g, "").toLowerCase().replaceAll(" ", "-")}-variable`));
      const seen = await seenBy(page);
      expect.soft(asked.sort(), "each font, once, and no other").toEqual(fonts);
      expect.soft(used.sort(), "the fonts the first screen is drawn in").toEqual(fonts);
      expect.soft(seen.moved, "what moved as a font came").toEqual([]);
      expect.soft(seen.bare, "frames with words and not their font").toBe(0);
    });
  }
