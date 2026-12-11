// The owner only on Nate's own machine. Anyone else, and anyone on a built page, is a visitor.
import assert from "node:assert/strict";
import { test } from "node:test";

import config from "../../../config/owner.json" with { type: "json" };
import { mayAccept } from "./seam/only-owner.ts";
import { VISITOR, whoIsLooking } from "./who.ts";

const owner = config.github;

test("on Nate's machine, in development, it is Nate", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) assert.equal(whoIsLooking({ dev: true, host, owner }).id, owner, host);
});

test("a built page has only visitors, even on this machine", () => {
  for (const host of ["localhost", "127.0.0.1", "app.p-lines.example", ""]) assert.equal(whoIsLooking({ dev: false, host, owner }), VISITOR, host);
});

test("the dev server opened from anywhere else has only visitors", () => {
  for (const host of ["192.168.1.20", "nate-laptop", "localhost.example.com", "notlocalhost", "0.0.0.0", ""]) assert.equal(whoIsLooking({ dev: true, host, owner }), VISITOR, host);
});

test("a visitor may accept nothing, and has a name no owner can have", () => {
  assert.equal(mayAccept(VISITOR, owner).ok, false);
  assert.ok(!/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(VISITOR.id), "not a GitHub handle");
});
