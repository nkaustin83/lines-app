import assert from "node:assert/strict";
import { test } from "node:test";

import { clockOf, ended } from "./claim-time.ts";

test("the time a code ends reads as a person reads it, in their own zone: 1:23 p.m., not 13:23 or 1:23 PM", () => {
  const at = "2026-12-17T19:23:40.000Z";
  assert.equal(clockOf(at, { locale: "en-US", timeZone: "America/Chicago" }), "1:23 p.m.");
  assert.equal(clockOf(at, { locale: "en-US", timeZone: "UTC" }), "7:23 p.m.");
  assert.equal(clockOf("2026-12-17T15:05:00.000Z", { locale: "en-US", timeZone: "America/Chicago" }), "9:05 a.m.");
  // A language that keeps a 24 hour clock keeps it.
  assert.equal(clockOf(at, { locale: "de-DE", timeZone: "Europe/Berlin" }), "20:23");
});

test("a code has ended at its time, and after; one whose time cannot be read has ended", () => {
  const until = "2026-12-17T19:23:00.000Z";
  assert.equal(ended(until, Date.parse(until) - 1), false);
  assert.equal(ended(until, Date.parse(until)), true);
  assert.equal(ended("not a time", 0), true);
});
