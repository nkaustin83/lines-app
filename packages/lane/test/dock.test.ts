// The ticket, as the base's dock reads it. A Lines ticket is shared with the base's feed by copy: the same three bands,
// and the same rule for when a pick may be filed with no person. This holds the two together, read from the base's own
// read-only copy in apps/workbench/wxbase, so a change on either side fails here. The base's files import each other with
// no file extension, which node cannot load in a test, so their words are read, and pinned, as they stand.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { ticketJsonSchema } from "@eve-lines/shapes";

import { appMayApply } from "../src/index.ts";
import type { Ticket } from "../src/index.ts";

const base = new URL("../../../apps/workbench/wxbase/packages/", import.meta.url);
const copy = (path: string) => readFileSync(new URL(path, base), "utf8");
// A fresh clone holds only the base's lock; the base is fetched by apps/workbench/scripts/get-base.mjs.
const skip = existsSync(new URL("contracts/src/feed.ts", base)) ? false : "the base's copy is not pulled here: node apps/workbench/scripts/get-base.mjs";

test("the base's feed and a Lines ticket have the same three bands, in the same order", { skip }, () => {
  const said = /export const Band = z\.enum\(\[([^\]]*)\]\);/.exec(copy("contracts/src/feed.ts"));
  assert.ok(said, "the base's feed names its bands");
  const bands = [...said[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  const schema = ticketJsonSchema() as { properties: { band: { enum: string[] } } };
  assert.deepEqual(schema.properties.band.enum, bands);
});

// The base's own words, pinned. If either changes, this test fails, and the two are read together again.
const NEEDS_YES = `export const needsYes = (a: Action): boolean =>
  a.effect.reach === "outside" || (a.effect.reach !== "nothing" && a.takeBack.way !== "undo");`;
const SURE = `if (lines.file && clears(n, lines.file) && !needsYes(action)) return "sure";`;

test("the base files a sure pick only when it needs no yes, and so does a Lines ticket, for every way a rule can be", { skip }, () => {
  assert.ok(copy("contracts/src/action.ts").includes(NEEDS_YES), "the base's needsYes is as pinned");
  assert.ok(copy("decide/src/band.ts").includes(SURE), "the base's band files sure only with no yes needed");
  // A rule's action, as the base would read it: a label is this app's own change, and outside is anything beyond it.
  const needsYes = (undo: boolean, outsideEffect: boolean) => (outsideEffect ? true : !undo);
  for (const undo of [true, false]) {
    for (const outsideEffect of [false, true]) {
      const ticket = { band: "sure", floor: false, rank: 0, undo, outsideEffect } as Ticket;
      assert.equal(appMayApply(ticket), !needsYes(undo, outsideEffect), `undo ${undo}, outside ${outsideEffect}`);
    }
  }
});
