// Who drafted a rule, as the page writes it for the one signed in: names.ts.
import assert from "node:assert/strict";
import { test } from "node:test";

import { drafterOf } from "./names.ts";

test("a rule drafted by hand carries a name that is no address, or the handle, or the account by the end of its id", () => {
  const account = "lines:abcd1234 Lines account";
  assert.equal(drafterOf({ handle: "bo", github: "bo", name: "Bo Made-up" }), "Bo Made-up, by hand");
  assert.equal(drafterOf({ handle: "bo", github: "bo", name: "bo@at-google.example" }), "bo, by hand");
  assert.equal(drafterOf({ handle: account, github: null, name: "bo@at-google.example" }), "Lines account 1234, by hand");
  assert.equal(drafterOf({ handle: account, name: "" }), "Lines account 1234, by hand");
});
