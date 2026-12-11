// What someone needs to deploy the Brief: the variables it reads, its tables, and a look at what a stranger gets.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { POSTGRES_INDEXES, POSTGRES_TABLES } from "@eve-lines/lane";

import { CHATS_TABLE } from "../agent/lib/chat.ts";
import { TRIES_TABLE } from "../agent/lib/tries.ts";

const here = (path: string) => new URL(`../${path}`, import.meta.url);
const agent = readdirSync(here("agent/"), { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts"))
  .map((file) => readFileSync(here(`agent/${file.replace(/\\/g, "/")}`), "utf8"))
  .join("\n");

test("tables.sql makes the tables the code uses and what makes them quick, and nothing else", () => {
  const statements = (url: URL) => readFileSync(url, "utf8").replace(/^--.*$/gm, "").split(/;\s*$/m).map((one) => one.trim()).filter(Boolean);
  // The Brief's own, then the workbench's, word for word.
  assert.deepEqual(statements(here("tables.sql")), [...POSTGRES_TABLES, TRIES_TABLE, CHATS_TABLE, ...POSTGRES_INDEXES, ...statements(new URL("../../../apps/workbench/server/tables.sql", import.meta.url))]);
});

test("the spike's way to run a tool is shut on Vercel, whatever is set there", () => {
  const spike = readFileSync(here("agent/channels/spike.ts"), "utf8");
  assert.match(spike, /=> \{\s*if \(process\.env\.LINES_SPIKE !== "1" \|\| process\.env\.VERCEL_ENV !== undefined\) return new Response\("Not found", \{ status: 404 \}\);/);
});

test(".env.example names every variable the Brief reads, and holds no value", () => {
  const example = readFileSync(here(".env.example"), "utf8");
  const read = new Set([...agent.matchAll(/\benv(?:\(\))?\.([A-Z][A-Z_]+)/g)].map((m) => m[1]!));
  for (const file of readdirSync(new URL("../../../apps/workbench/server/", import.meta.url)).filter((f) => /^[\w-]+(?<!\.test)\.ts$/.test(f))) {
    for (const [, name] of readFileSync(new URL(`../../../apps/workbench/server/${file}`, import.meta.url), "utf8").matchAll(/\benv\["([A-Z][A-Z_]+)"\]/g)) read.add(name!);
  }
  for (const name of read) if (name.startsWith("VERCEL_")) read.delete(name); // Vercel sets it.
  assert.deepEqual([...example.matchAll(/^([A-Z_]+)=/gm)].map((m) => m[1]!).toSorted(), [...read, "SLACK_SIGNING_SECRET"].toSorted());
  for (const line of example.split("\n").filter(Boolean)) assert.match(line, /^(#.*|[A-Z_]+=)$/);
});

test("after a deploy, every door is tried as a stranger's page would try it, and one left open fails", async () => {
  const { checkDeploy, DOORS, STRANGER } = await import(here("scripts/check-deploy.mjs").href);
  type Door = { path: string; method?: string; refuses: number[]; whileOn?: number[] };
  const door = (path: string, method: string) => (DOORS as Door[]).find((d) => d.path.split("?")[0] === path && (d.method ?? "POST") === method)!;
  const site = (open?: Door, how: ResponseInit = { status: 200 }) => async (url: string, init: any) => {
    const path = new URL(url).pathname;
    if (path === "/eve/v1/health") return new Response("{}", { status: 200 });
    assert.equal(init.headers.origin, STRANGER, path);
    const tried = door(path, init.method);
    return tried === open ? new Response(null, how) : new Response(path === "/eve/v1/lines/who" ? '{"setUp":true,"handle":null}' : null, { status: tried.refuses[0]! });
  };
  const passes = async (send: unknown) => (await checkDeploy("https://app.example", send)).every((r: any) => r.ok);
  assert.equal(await passes(site()), true);
  for (const path of ["/eve/v1/session", "/eve/v1/spike/invoke", "/eve/v1/slack"]) assert.ok(door(path, "POST"), path);
  for (const method of ["POST", "OPTIONS"]) assert.ok(door("/eve/v1/try", method), method);
  for (const open of DOORS as Door[]) {
    assert.equal(await passes(site(open)), false, `${open.path} left open`);
    // Refused, and yet saying that page may read it.
    assert.equal(await passes(site(open, { status: open.refuses[0]!, headers: { "access-control-allow-origin": "*" } })), false, `${open.path} welcomes a stranger`);
    // Refused, and yet signed in, or sent to a page of someone else's.
    assert.equal(await passes(site(open, { status: open.refuses[0]!, headers: { "set-cookie": "__Secure-lines.session_token=made-up; Path=/" } })), false, `${open.path} signs a stranger in`);
    assert.equal(await passes(site(open, { status: open.refuses[0]!, headers: { location: "https://github.com.evil.example/login" } })), false, `${open.path} sends a stranger away`);
    for (const status of open.refuses) assert.ok((status >= 400 && status < 500) || (status === 302 && open.path.startsWith("/eve/v1/lines/")) || (status === 200 && open.path === "/eve/v1/lines/who"));
  }
  // The Try box spends its admin's own key on every visitor. Where it was not turned on, one that is on fails.
  const on = async (url: string, init: any) => (new URL(url).pathname === "/eve/v1/try" ? new Response(null, { status: 403 }) : site()(url, init));
  const checked = async (send: unknown, how?: object) => (await checkDeploy("https://app.example", send, how)).filter((r: any) => !r.ok).map((r: any) => r.name);
  assert.deepEqual(await checked(on, { tryOn: true }), []);
  assert.equal((await checked(on)).length, 2, "on, and no one said so");
  assert.equal((await checked(site(), { tryOn: true })).length, 2, "said to be on, and off");
  const named = site();
  assert.equal(await passes(async (url: string, init: any) => (url.endsWith("/who") ? Response.json({ setUp: true, handle: "made-up-person" }) : named(url, init))), false, "a stranger is told they are someone");
  assert.equal(await passes(async () => new Response("", { status: 404 })), false, "a site that is not up passes nothing");
});
