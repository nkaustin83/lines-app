// What a card asks Lines to open, and where it opens: Nate's shell order, Dec 16, Part 0, through the base's door 20.
import assert from "node:assert/strict";
import { test } from "node:test";

import { type Ask, askOf, askStore, draftWord, opensIn, PEOPLE, raceWord } from "./asks.ts";
import { settingsPages } from "../shell/settings-pages.ts";

test("each word says one thing to open, and any other word says none", () => {
  assert.deepEqual(askOf(raceWord("is-bug")), { what: "race", rule: "is-bug" });
  const id = "3f2a9c1e-0b7d-4a52-9d0e-6c1f2b3a4d5e";
  assert.deepEqual(askOf(draftWord(id)), { what: "draft", id });
  // A rule may be named as another word begins.
  assert.deepEqual(askOf(raceWord("sent-late")), { what: "race", rule: "sent-late" });
  for (const none of [PEOPLE, "", "race-", "sent", "races-type", "accept-type", "sign-type"]) assert.equal(askOf(none), null, none);
});

test("what was asked before Rules is there waits for it, is taken once, and is heard when Rules is there already", () => {
  const asks = askStore();
  asks.ask({ what: "race", rule: "type" });
  assert.deepEqual(asks.take(), { what: "race", rule: "type" });
  assert.equal(asks.take(), null, "a later visit to Rules opens nothing");
  const heard: (Ask | null)[] = [];
  const stop = asks.listen(() => heard.push(asks.take()));
  asks.ask({ what: "draft", id: "d1" });
  asks.ask({ what: "draft", id: "d1" });
  stop();
  asks.ask({ what: "race", rule: "type" });
  assert.deepEqual(heard, [{ what: "draft", id: "d1" }, { what: "draft", id: "d1" }]);
});

/** A made-up window over the browser's line of places, and the base going to a place as it does: a new entry that copies the state. */
const windowAt = (href: string) => {
  const line: { state: unknown; href: string }[] = [{ state: { wx: { at: 0 } }, href }];
  let i = 0;
  const w = {
    location: { get href() { return line[i]!.href; } },
    history: {
      get state() { return line[i]!.state; },
      pushState(s: unknown, _: string, to?: string | URL | null) { line.splice(++i); line.push({ state: s, href: String(to) }); },
      replaceState(s: unknown, _: string, to?: string | URL | null) { line[i] = { state: s, href: String(to) }; },
      back() { if (i > 0) i--; pages.read(); },
    },
  };
  const pages = settingsPages(w, ["integrations", "people"]);
  const goToRules = () => {
    const url = new URL(w.location.href);
    if (url.searchParams.get("layout") === "canvas") return;
    url.searchParams.set("layout", "canvas");
    w.history.pushState({ ...(w.history.state as object), wx: { at: i + 1 } }, "", url.href);
  };
  return { w, pages, goToRules, at: () => { const q = new URL(w.location.href).searchParams; return [q.get("layout"), q.get("settings"), pages.now()]; }, steps: () => i };
};
const L = "https://lines.example/admin.html";

test("people opens Settings, People; a draft or a race is asked of Rules, and asks nothing of People", () => {
  const { pages, goToRules, at } = windowAt(`${L}?layout=brief`);
  const asks = askStore();
  const open = opensIn(asks, pages);
  goToRules();
  open(PEOPLE);
  assert.deepEqual([at(), asks.take()], [["canvas", "people", "people"], null]);
  // A page with no Settings pages, as a visitor's, opens nothing for it, and does not fail.
  opensIn(asks, null)(PEOPLE);
  opensIn(asks, null)(raceWord("type"));
  assert.deepEqual(asks.take(), { what: "race", rule: "type" });
});

test("a Settings page that is open does not cover what was asked for, whether Rules was under it or not, and Rules is where it lands", () => {
  // Over Rules: the base moves nowhere, so the page is closed.
  const over = windowAt(`${L}?layout=canvas`);
  over.pages.open("people");
  assert.deepEqual(over.at(), ["canvas", "people", "people"]);
  over.goToRules();
  const asks = askStore();
  opensIn(asks, over.pages)(raceWord("type"));
  assert.deepEqual([over.at(), over.steps(), asks.take()], [["canvas", null, null], 0, { what: "race", rule: "type" }]);
  // Over Needs you: the base has moved to Rules, and closing the page must not step Back out of it.
  const brief = windowAt(`${L}?layout=brief`);
  brief.pages.open("people");
  brief.goToRules();
  opensIn(asks, brief.pages)(draftWord("d1"));
  assert.deepEqual([brief.at(), brief.steps(), asks.take()], [["canvas", null, null], 2, { what: "draft", id: "d1" }]);
});
