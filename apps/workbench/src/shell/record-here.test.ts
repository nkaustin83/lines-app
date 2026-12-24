import assert from "node:assert/strict";
import { test } from "node:test";

import { recordHere } from "./record-here.ts";

test("the record on the stage is read from the address as the base writes it, an option's with its rule's name before it", () => {
  assert.deepEqual(recordHere({ search: "?layout=record&of=lines/rule/type" }), { app: "lines", type: "rule", id: "type" });
  assert.deepEqual(recordHere({ search: "?layout=record&of=lines%2Frule-option%2Ftype%2Fbug" }), { app: "lines", type: "rule-option", id: "type/bug" });
  for (const search of ["", "?layout=record", "?layout=canvas&of=lines/rule/type", "?layout=record&of=lines/rule", "?layout=record&of=lines/rule/"]) assert.equal(recordHere({ search }), null, search);
});
