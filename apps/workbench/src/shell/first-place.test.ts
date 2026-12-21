// Where a page opens: a visitor on Rules, unless the address names a place.
import assert from "node:assert/strict";
import { test } from "node:test";

import { opensOnRules } from "./first-place.ts";

const at = (href: string, whatever?: boolean) => {
  let now = href;
  const w = { get location() { return { href: now }; }, history: { state: null, replaceState: (_: unknown, __: string, to: string | URL | null | undefined) => void (now = String(to)) } };
  opensOnRules(w, whatever);
  return now.slice("https://lines.example".length);
};
test("an address that names no place opens on Rules, one that names a place is left as it is, and what else it carries stays", () => {
  assert.equal(at("https://lines.example/"), "/?layout=canvas");
  assert.equal(at("https://lines.example/?a=1"), "/?a=1&layout=canvas");
  for (const named of ["/?layout=brief", "/?layout=record&of=lines/rule/type"]) assert.equal(at(`https://lines.example${named}`), named);
});
test("an errand in Rules goes there whatever the address names", () => {
  assert.equal(at("https://lines.example/admin.html?layout=brief&of=lines/rule/type&settings=people", true), "/admin.html?layout=canvas");
});
