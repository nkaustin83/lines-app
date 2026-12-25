// Who may press what in Rules, and that every press asks. The server's side of it is server/who-may.test.ts, and the page's is
// browser/who-may.spec.ts.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { mayOf, type Press } from "./may.ts";

const ALL: readonly Press[] = ["new", "write", "copy", "send", "convert", "label", "race", "run", "sign", "missed", "where", "off", "on", "reopen", "undo", "delete"];
const CAN = { label: true, race: true, where: true, send: true };
const item = (key: string, state: "draft" | "accepted" | "gone" = "accepted") => ({ key, state, rule: { id: key.replace(/^\w+:/, "") } as never });

test("a visitor may press nothing in Rules, and one the page cannot place is a visitor", () => {
  const may = mayOf({ standing: "visitor", can: CAN, raced: () => true });
  assert.deepEqual(ALL.filter((p) => may(p, item("rule:type"))), []);
  assert.deepEqual(ALL.filter((p) => may(p, item("draft-1", "draft"))), []);
});

test("a member's row: their own copy, and a race to read only where one is known", () => {
  const may = mayOf({ standing: "member", can: CAN, raced: (r) => r === "type" });
  assert.deepEqual(ALL.filter((p) => may(p, item("rule:type"))), ["new", "write", "copy", "race"]);
  assert.deepEqual(ALL.filter((p) => may(p, item("rule:area"))), ["new", "write", "copy"]);
});

test("a draft: Send to owner and Delete are for one on this device, and not for one in the repo or one sent by another", () => {
  for (const standing of ["member", "admin"] as const) {
    const may = mayOf({ standing, can: CAN });
    const of = (key: string) => (["write", "send", "convert", "delete"] as const).filter((p) => may(p, item(key, "draft")));
    assert.deepEqual(of("draft-1"), ["write", "send", "delete"], standing);
    assert.deepEqual(of("rule:half"), ["write"], standing);
    assert.deepEqual(of("sent:1"), ["write"], standing);
  }
  const owner = mayOf({ standing: "owner", can: CAN });
  for (const key of ["draft-1", "rule:half", "sent:1"]) assert.deepEqual((["write", "send", "convert", "delete"] as const).filter((p) => owner(p, item(key, "draft"))), ["write", "convert", "delete"]);
});

test("what this page has no way to do is offered to no one", () => {
  const may = mayOf({ standing: "owner", can: {} });
  assert.deepEqual((["label", "race", "run", "where", "send"] as const).filter((p) => may(p, item("rule:type"))), []);
});

// A press that does something is a Does, which asks. Every other button is here, in the order it is written, by what it does. It moves the page
// alone, or opens the folder or the sign-in, or asks by itself: `write()` is a draft's name, which shows only where Keep writing does. So a new
// one fails this until it asks, or until a person has looked at it and added it.
const ONLY_THE_PAGE: Record<string, readonly string[]> = {
  "drafts/rule-surface.tsx": ["move(k, -1)", "move(k, 1)", "remove(k)", "set({"],
  "ruleset/convert-lap-view.tsx": ["setOpen("],
  "ruleset/issue-view.tsx": ["setAll(true)"],
  "ruleset/label-panel.tsx": ["setSkipped(", "read()", "onDone", "onDone"],
  "ruleset/new-rule.tsx": ["form ?", "onStart(", "setForm("],
  "ruleset/pick.tsx": ["add", "setAdding(false)"],
  "ruleset/race-panel.tsx": ["onDone", "onDone", "onBack", "onDone"],
  "ruleset/race-report.tsx": ["onCancel"],
  "ruleset/ruleset-view.tsx": ["onDone", "changing.drop", "onDone", "write()", "setFiltering(", "door.openFolder()", "door.refresh?.()", "change({", "change(defaultView())", "setShut(", "onBack(null)", "onBack(null)", "onPress"],
};
test("every button in Rules asks what this person may do, or is known to move the page alone", () => {
  const src = new URL("../", import.meta.url);
  const found: Record<string, string[]> = {};
  for (const dir of ["drafts", "ruleset"])
    for (const f of readdirSync(new URL(`${dir}/`, src)).filter((n) => n.endsWith(".tsx") && n !== "does.tsx")) {
      const code = readFileSync(new URL(`${dir}/${f}`, src), "utf8");
      // From each raw button to what it does. `<Does` is not one.
      for (const at of code.matchAll(/<(?:Button|button)\b/g)) (found[`${dir}/${f}`] ??= []).push(/onClick=\{(?:\(\) => )?(?:void )?([\s\S]{0,40})/.exec(code.slice(at.index))?.[1]?.split("\n")[0] ?? "no press");
    }
  const known = (f: string, does: string, n: number) => does.startsWith(ONLY_THE_PAGE[f]?.[n] ?? "\0");
  assert.deepEqual(Object.entries(found).flatMap(([f, all]) => all.flatMap((does, n) => (known(f, does, n) ? [] : [`${f}, button ${n + 1}: ${does}`]))), []);
  assert.deepEqual(Object.fromEntries(Object.entries(found).map(([f, all]) => [f, all.length])), Object.fromEntries(Object.entries(ONLY_THE_PAGE).map(([f, all]) => [f, all.length])));
});
