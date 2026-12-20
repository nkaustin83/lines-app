// Settings' own pages, in the address and the browser's history, beside the base's places. A made-up window, whose Back is heard as a
// browser's is: after it has gone.
import assert from "node:assert/strict";
import { test } from "node:test";

import { askBeforeLeaving } from "../ruleset/leave.ts";
import { type SettingsPage, settingsPages } from "./settings-pages.ts";

type Entry = { state: unknown; href: string };
const browser = (href: string, offered: SettingsPage[] = ["integrations", "people"], state: unknown = { wx: { at: 0 } }) => {
  const line: Entry[] = [{ state, href }];
  let i = 0;
  const w = {
    location: { get href() { return line[i]!.href; } },
    history: {
      get state() { return line[i]!.state; },
      pushState(s: unknown, _: string, to?: string | URL | null) { line.splice(i + 1); line.push({ state: s, href: new URL(String(to), line[i]!.href).href }); i++; },
      replaceState(s: unknown, _: string, to?: string | URL | null) { line[i] = { state: s, href: new URL(String(to), line[i]!.href).href }; },
      back() { if (i > 0) i--; pages.read(); },
    },
  };
  const pages = settingsPages(w as never, offered);
  let heard = 0;
  pages.listen(() => heard++);
  return {
    w, pages, line, heard: () => heard, at: () => i,
    /** The base goes to a place: it writes the layout into the address as it is, and keeps the rest of it. */
    goes(layout: string) {
      const url = new URL(w.location.href);
      url.searchParams.set("layout", layout);
      w.history.pushState({ ...(w.history.state as object), wx: { at: i + 1 } }, "", url.href);
      pages.moved();
    },
    forward() { if (i < line.length - 1) i++; pages.read(); },
  };
};
const at = "https://lines.example/admin.html?layout=canvas";

test("a page opens as one entry in the history, and Back leaves it for the place it was opened on", () => {
  const b = browser(at);
  b.pages.open("integrations");
  assert.deepEqual([b.pages.now(), b.w.location.href, b.line.length], ["integrations", `${at}&settings=integrations`, 2]);
  // The base's own mark is kept as it was, so its Back and Forward count right.
  assert.deepEqual((b.w.history.state as { wx: unknown }).wx, { at: 0 });
  // The other page takes the same entry: one Back still leaves Settings.
  b.pages.open("people");
  assert.deepEqual([b.pages.now(), b.line.length], ["people", 2]);
  b.w.history.back();
  assert.deepEqual([b.pages.now(), b.w.location.href], [null, at]);
  b.forward();
  assert.equal(b.pages.now(), "people");
});

test("its own way back is the browser's Back, so no entry is left behind; a page opened by its address is struck from it", () => {
  const b = browser(at);
  b.pages.open("people");
  b.pages.close();
  assert.deepEqual([b.pages.now(), b.at(), b.w.location.href], [null, 0, at]);
  const direct = browser(`${at}&settings=integrations`);
  assert.equal(direct.pages.now(), "integrations");
  direct.pages.close();
  assert.deepEqual([direct.pages.now(), direct.w.location.href, direct.line.length], [null, at, 1]);
});

test("going to a place closes the page and leaves no mark of it in that place's address; Back finds the page again", () => {
  const b = browser(at);
  b.pages.open("people");
  b.goes("brief");
  assert.deepEqual([b.pages.now(), b.w.location.href, b.w.history.state], [null, "https://lines.example/admin.html?layout=brief", { wx: { at: 2 } }]);
  b.w.history.back();
  assert.equal(b.pages.now(), "people");
  // Drawn again with no move, it stays.
  b.pages.moved();
  assert.equal(b.pages.now(), "people");
});

test("a page that is not this person's is not opened: not by a press, and not by its address", () => {
  const b = browser(`${at}&settings=people`, ["integrations"]);
  assert.equal(b.pages.now(), null);
  b.pages.open("people");
  assert.deepEqual([b.pages.now(), b.heard()], [null, 0]);
  assert.equal(browser(`${at}&settings=rules`).pages.now(), null);
});

test("with a key on the screen, the other page and the way back each ask first, and nothing moves until the person says so", () => {
  const b = browser(at);
  b.pages.open("integrations");
  let go: (() => void) | null = null;
  const letsGo = askBeforeLeaving((g) => (go = g));
  b.pages.close();
  assert.deepEqual([b.pages.now(), b.at()], ["integrations", 1]);
  b.pages.open("people");
  assert.equal(b.pages.now(), "integrations");
  letsGo();
  go!();
  assert.equal(b.pages.now(), "people");
});
