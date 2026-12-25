// How the words of Rules and what it opens are read for a sentence that breaks, and the made-up answers a page is given for it. The page is
// the dev server's own, so nothing is built, and no answer comes from anywhere but here.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, type Locator, type Page } from "@playwright/test";

import { yesesFor } from "../src/ruleset/made-up-folder.ts";

export const text = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
export const { github: owner } = JSON.parse(text("config/owner.json")) as { github: string };

export const PHONES = [360, 375, 390, 412];
export const SPACINGS = ["comfortable", "compact"] as const;

/** A rule as the repo holds it: its name, its rule.json, and its labels.json. */
export type Kept = readonly [id: string, rule: string, labels: string];
export const kept = (id: string): Kept => [id, text(`rules/${id}/rule.json`), text(`rules/${id}/labels.json`)];
/** The same, not accepted by anyone. */
export const asDraft = ([id, rule, labels]: Kept): Kept => [id, JSON.stringify({ ...JSON.parse(rule), acceptedBy: null, acceptedAt: null }), labels];

/** Pictures of what was looked at, where LINES_SHOTS names a folder. */
export const SHOTS = process.env["LINES_SHOTS"];
export const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `${name}.png`) })));

/** The files of a rules repo that holds these. */
export async function filesOf(rules: readonly Kept[]): Promise<Record<string, string>> {
  const files: Record<string, string> = Object.fromEntries(["rules/lists.json", "rules/brief.json", "config/owner.json"].map((f) => [f, text(f)]));
  for (const [id, rule, labels] of rules) Object.assign(files, { [`rules/${id}/rule.json`]: rule, [`rules/${id}/labels.json`]: labels });
  return Object.assign(files, await yesesFor(...rules.map(([, rule]) => rule)));
}

type Reply = { status?: number; body: object };
export type Answers = { files: Record<string, string>; /** What a read is answered, by its last name. */ says: Record<string, () => object>; /** What a press is answered. */ posts: Record<string, (asked: any) => Reply | Promise<Reply>> };
/** Each answer of this Lines' own server, made up, for an owner who is signed in. */
export async function madeUp(rules: readonly Kept[]): Promise<Answers> {
  const files = await filesOf(rules);
  const says: Answers["says"] = {
    who: () => ({ setUp: true, ways: { github: true, google: false, email: false }, handle: owner, name: owner, github: owner, role: "owner", by: { way: "github", as: owner }, running: "made-up" }),
    rules: () => ({ files, at: "made-up", repo: `${owner}/lines`, branch: "main", via: "commit" }),
    people: () => ({ people: [] }),
    drafts: () => ({ drafts: [] }),
    race: () => ({ models: [], capUsd: 1, mostUsd: 1, repo: null, taps: false, can: false, races: [] }),
    kept: () => ({ kept: {} }),
    comments: () => ({ talk: [], named: [], threads: [] }),
  };
  return { files, says, posts: {} };
}
/** The same, given to a page. What is not there answers so, and nothing goes further. */
export async function answers(page: Page, rules: readonly Kept[]): Promise<Answers> {
  const { files, says, posts } = await madeUp(rules);
  await page.unrouteAll();
  await page.route("**/eve/v1/**", async (r) => {
    const what = new URL(r.request().url()).pathname.replace("/eve/v1/lines/", "");
    const pressed = r.request().method() === "POST" ? posts[what] : undefined;
    const got: Reply = pressed ? await pressed(r.request().postDataJSON()) : says[what] ? { body: says[what]() } : { status: 503, body: { why: "Made up: nothing is there." } };
    // A page that has gone on takes no answer.
    await r.fulfill({ status: got.status ?? 200, contentType: "application/json", body: JSON.stringify(got.body) }).catch(() => {});
  });
  return { files, says, posts };
}

export const rules = (page: Page) => page.locator("[data-ruleset]");
export const row = (page: Page, id: string) => page.locator(`[data-rule-row="${id}"]`);
export const press = (of: Page | Locator, name: string) => of.getByRole("button", { name, exact: true }).click();
export const open = async (page: Page, count: number) => {
  await page.goto("/admin.html?layout=canvas");
  await expect(page.locator("[data-rule-row]")).toHaveCount(count, { timeout: 15_000 });
};
/** At this width and spacing, laid out in its own fonts, with nothing on it still opening. What moves for as long as it is there is not waited for. */
export const at = async (page: Page, width: number, spacing: (typeof SPACINGS)[number], height = width < 600 ? 844 : 800) => {
  await page.setViewportSize({ width, height });
  await page.evaluate((s) => void (document.documentElement.dataset["spacing"] = s), spacing);
  await expect.poll(() => page.evaluate(() => document.fonts.status), { message: "the fonts have come" }).toBe("loaded");
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).length), { message: "nothing is still opening" }).toBe(0);
};

/**
 * Every sentence that is drawn wrong: one on more than one line though it fits one, or one too long for a line that leaves a word alone.
 * It reads the words as they are drawn, and nothing of how they are made to be so: each element that lays out words of its own, but for a
 * box a person types in or picks from. `plain` draws paragraphs as running text first, to show that a break is seen. `every` names each
 * sentence on more than one line, though it may not fit one, for words that are written to fit.
 */
export const broken = (of: Locator, plain = false, every = false) =>
  of.evaluate((view, [unwhole, named]) => {
    const planted = document.createElement("style");
    planted.textContent = "[data-ruleset] p, [data-ruleset] p * { display: inline !important; text-wrap: wrap !important }";
    if (unwhole) view.getRootNode() instanceof ShadowRoot ? (view.getRootNode() as ShadowRoot).append(planted) : document.head.append(planted);
    /** The element whose lines a piece of text is on. A button is one by itself, wherever it stands. */
    const laidBy = (t: Text) => {
      let e = t.parentElement!;
      while (e !== view && !e.matches("button, p") && /^(inline|inline-block|contents)$/.test(getComputedStyle(e).display)) e = e.parentElement!;
      return e;
    };
    const pieces = new Map<HTMLElement, Text[]>();
    const all = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
    while (all.nextNode()) {
      const t = all.currentNode as Text;
      if (t.parentElement!.closest("svg, select, textarea, style, script")) continue;
      const e = laidBy(t);
      pieces.set(e, [...(pieces.get(e) ?? []), t]);
    }
    const wrong: string[] = [];
    /** How wide these words are on one line, in this element's own letters. */
    const widthOf = (p: HTMLElement, words: string) => {
      const probe = p.appendChild(document.createElement("span"));
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;display:inline-block";
      probe.textContent = words;
      const { width } = probe.getBoundingClientRect();
      probe.remove();
      return width;
    };
    for (const [p, texts] of pieces) {
      if (!p.getClientRects().length) continue;
      const nodes: { node: Text; from: number }[] = [];
      let said = "";
      for (const node of texts) {
        nodes.push({ node, from: said.length });
        said += node.data;
      }
      const style = getComputedStyle(p);
      const room = (unwhole ? p.parentElement! : p).clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
      let from = 0;
      for (const sentence of said.split(/(?<=[.?!]["')\]]?\s+)(?=["'([]?[\p{Lu}\p{N}])/u)) {
        const lines: { middle: number; words: string[]; width: number }[] = [];
        // A space that never breaks joins the two beside it into one.
        for (const w of sentence.matchAll(/[^\s\u00a0]+(?:\u00a0[^\s\u00a0]+)*/g)) {
          const start = from + w.index;
          // A word may be made of more than one piece of text, so each end is found by itself.
          const place = (i: number) => {
            const n = nodes.findLast((x) => x.from <= i)!;
            return [n.node, i - n.from] as const;
          };
          const range = document.createRange();
          range.setStart(...place(start));
          const [end, last] = place(start + w[0].length - 1);
          range.setEnd(end, last + 1);
          const box = range.getBoundingClientRect();
          if (!box.width) continue;
          // A name that ends a line at its hyphen, though it would fit one whole.
          const rows = [...range.getClientRects()].filter((r) => r.width).map((r) => r.top + r.height / 2);
          if (Math.max(...rows) - Math.min(...rows) > 8 && widthOf(p, w[0]) <= room - 1) wrong.push(`a name broken: ${w[0]}`);
          // By their middles, since a number in the small font sits lower than the words beside it.
          const middle = box.top + box.height / 2;
          const on = lines.at(-1);
          if (on && Math.abs(on.middle - middle) < box.height / 2) {
            on.words.push(w[0]);
            on.width += box.width;
          } else lines.push({ middle, words: [w[0]], width: box.width });
        }
        from += sentence.length;
        if (lines.length < 2) continue;
        const whole = widthOf(p, sentence.trim());
        const drawn = lines.map((l) => l.words.join(" ")).join(" / ");
        if (named) {
          wrong.push(drawn);
          continue;
        }
        // A width is given in whole pixels, so one pixel says nothing.
        if (whole <= room - 1) wrong.push(`breaks, and needs ${Math.ceil(whole)} of ${Math.floor(room)} px: ${drawn}`);
        // Two joined by a space that never breaks are a statement, as a figure and its name, so they may stand on a line of their own.
        else if (lines.some((l) => l.words.length === 1 && !l.words[0]!.includes("\u00a0") && l.width < room / 2)) wrong.push(`a word alone: ${drawn}`);
      }
    }
    planted.remove();
    return wrong;
  }, [plain, every] as const);

/** Each sentence in it that is on more than one line of a phone, light and dark, in both spacings, by its lines. */
export const onTwoLines = async (page: Page, of: Locator, width = 390) => {
  const found: string[] = [];
  for (const colorScheme of ["light", "dark"] as const)
    for (const spacing of SPACINGS) {
      await page.emulateMedia({ colorScheme });
      await at(page, width, spacing);
      found.push(...(await broken(of, false, true)));
    }
  await page.emulateMedia({ colorScheme: "light" });
  return found.map((f) => f.replaceAll("\u00a0", " "));
};

/** No sentence in it is broken, at each phone's width and on a desktop, in both spacings. */
export const wholeAt = async (page: Page, of: Locator, name: string) => {
  for (const spacing of SPACINGS)
    for (const width of [...PHONES, 1280]) {
      await at(page, width, spacing);
      expect(await broken(of), `${name}, ${spacing} at ${width}`).toEqual([]);
    }
  await at(page, 1280, "comfortable");
};

/**
 * Words with a press after them, at each phone's width, on a tablet, and on a desktop, in both spacings: each sentence is on one line, and the
 * press stands beside the words only where they need no more lines for it. Where they do, it goes under them. Says where it is not so.
 */
export const pressAfter = async (page: Page, of: Locator): Promise<string[]> => {
  const wrong: string[] = [];
  for (const spacing of SPACINGS)
    for (const width of [...PHONES, 768, 1024, 1280]) {
      await at(page, width, spacing);
      const where = `${spacing} at ${width}`;
      wrong.push(...(await broken(of)).map((w) => `${where}: ${w}`));
      const [beside, drawn, alone, long] = await of.evaluate((box) => {
        const [words, press] = [box.querySelector("p")!, box.querySelector("button")!];
        const lines = () => Math.round(words.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(words).lineHeight));
        const [stands, now] = [press.getBoundingClientRect().top < words.getBoundingClientRect().bottom, lines()];
        press.style.display = "none";
        const whole = lines();
        press.style.display = "";
        const high = Number.parseFloat(getComputedStyle(words).lineHeight);
        // Words that are one sentence are drawn as they are, with nothing around it.
        const drawnEach = [...words.querySelectorAll<HTMLElement>(":scope > span")];
        const each = drawnEach.length ? drawnEach : [words];
        return [stands, now, whole, each.filter((s) => s.getBoundingClientRect().height > high * 1.5).map((s) => s.innerText)] as const;
      });
      wrong.push(...long.map((s) => `${where}: on more than one line: ${s}`));
      if (beside && drawn > alone) wrong.push(`${where}: the press beside its words makes ${drawn} lines of ${alone}`);
    }
  await at(page, 1280, "comfortable");
  return wrong;
};

/**
 * Looks at every frame from now on, and keeps each part that is not where it stood in the first, in whole pixels. What is under the glance is
 * counted from the glance's lower edge: on a phone its sentence takes a second line once its figures are read, and that room is the base's.
 */
export const watchStands = (page: Page) =>
  page.evaluate(() => {
    const stands = () => {
      const out: Record<string, [number, number]> = {};
      const under = document.querySelector('[data-region="glance"]')?.getBoundingClientRect();
      const mark = (name: string, e: Element | null | undefined) => {
        const r = e?.getBoundingClientRect();
        if (r?.width) out[name] = [Math.round(r.left), Math.round(r.top - (under && r.top >= under.bottom - 1 && !e?.closest('[data-region="dock"]') ? under.bottom : 0))];
      };
      for (const e of document.querySelectorAll("[data-region]")) mark(`the ${e.getAttribute("data-region")}`, e);
      for (const e of document.querySelectorAll("[data-find-open], [data-ask-open], [data-ask-box], [data-strip-room], [data-strip-sections]")) mark(e.hasAttribute("data-strip-sections") || e.hasAttribute("data-strip-room") ? "the strip" : [...e.getAttributeNames()].find((n) => n.startsWith("data-"))!, e);
      const rules = [...document.querySelectorAll("*")].find((e) => e.shadowRoot?.querySelector("[data-ruleset]"))?.shadowRoot;
      mark("Rules' title", rules?.querySelector("header h2"));
      mark("the line under it", rules?.querySelector("[data-rules-wait], [data-rules-count]"));
      for (const b of rules?.querySelectorAll("header button") ?? []) mark(`the button ${b.textContent}`, b);
      return out;
    };
    const first = stands();
    const moved: Record<string, string> = {};
    (window as unknown as { moved: typeof moved }).moved = moved;
    const look = () => {
      const now = stands();
      for (const [part, [x, y]] of Object.entries(first)) {
        const at = now[part];
        if (at && (at[0] !== x || at[1] !== y)) moved[part] = `from ${x}, ${y} to ${at[0]}, ${at[1]}`;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    return Object.keys(first);
  });
