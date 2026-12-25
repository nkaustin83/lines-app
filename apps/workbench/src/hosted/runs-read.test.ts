// What the book of runs reads of this Lines' server, and what it says where a read fails or never ends.
import assert from "node:assert/strict";
import { test } from "node:test";

import { hostedPlace } from "./hosted-place.ts";
import { runsRead } from "./runs-read.ts";
import { briefOf } from "./shell-now.ts";

type How = { status?: number; body?: unknown } | "gone" | "never" | "begins";
const at = (how: How, most = 40) => {
  const ended: string[] = [];
  const get = (async (path: string, init: RequestInit = {}) => {
    init.signal?.addEventListener("abort", () => ended.push(path));
    if (how === "gone") throw new TypeError("no server");
    if (how === "never") return new Promise(() => {});
    if (how === "begins") return { ok: true, status: 200, json: () => new Promise(() => {}) };
    return Response.json(how.body ?? {}, { status: how.status ?? 200 });
  }) as unknown as typeof fetch;
  return { ...runsRead(hostedPlace({ mine: true, fetch: get, go: () => {}, races: true }).race, get, most), get, ended };
};
const LATE = { why: "This Lines did not answer within 0.04 seconds." };

test("the races and the last Brief are read, each by its own route", async () => {
  assert.deepEqual(await at({ body: { races: [] } }).races!(), []);
  assert.deepEqual(await at({ body: { at: null, filed: 0, asked: 0, items: [] } }).brief(), { at: null, filed: 0, asked: 0, items: [] });
});

test("a read that fails says why, in the server's words where it has some", async () => {
  const down = { status: 503, body: { why: "Made up: no database." } };
  assert.deepEqual([await at(down).races!(), await at(down).brief()], [{ why: "Made up: no database" }, { why: "Made up: no database." }]);
  const gone = at("gone");
  assert.deepEqual([await gone.races!(), await gone.brief()], [{ why: "This Lines did not answer. Check that you are online, and try again." }, { why: "Lines could not read the last Brief." }]);
  // An answer that is not one is no Brief with nothing in it.
  for (const body of [{}, { filed: 1 }, { filed: "1", asked: 2 }]) assert.deepEqual(await at({ body }).brief(), { why: "Lines could not read the last Brief." }, JSON.stringify(body));
  assert.equal(await briefOf(gone.get), null, "At a glance is told that it was not read, as before");
});

test("a server that takes the call and never answers, or never ends its answer, is late, and the call is let go", async () => {
  for (const how of ["never", "begins"] as const) {
    const late = at(how);
    assert.deepEqual([await late.races!(), await late.brief()], [LATE, LATE], how);
    assert.deepEqual(late.ended, ["/eve/v1/lines/race", "/eve/v1/lines/brief-today"], how);
  }
});
