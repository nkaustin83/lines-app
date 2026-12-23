import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { Hosted, HostedError, hostedSource, hostedWall, inRepo, keptAt, LOCK_STALE_MS, untilLeft, WAIT_MS } from "../src/hosted.ts";

const ORIGIN = "https://lines.example";
const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));
const folder = () => { const t = mkdtempSync(join(tmpdir(), "lines-hosted-")); temps.push(t); return t; };
const example = (name: string) => JSON.parse(readFileSync(new URL(`../../shapes/examples/${name}.made-up.json`, import.meta.url), "utf8"));
const ask = (n: number) => ({ id: `row-${n}`, at: new Date(Date.UTC(2026, 11, 20, 12, 0, n)).toISOString(), application: n % 2 ? "a script" : null, way: "key", rule: "type", model: "x/one", outcome: "sure", costUsd: 0.00004 });

/** A made-up Lines, as the workbench's server half behaves: a code once, a refresh once, an hour's token, and one word for each refusal. */
function lines() {
  let [at, n] = [Date.UTC(2026, 11, 20, 12), 0];
  const live = new Map<string, number>();
  const refreshes = new Set<string>();
  /** Each refresh token that was used, when, and what came back: as the real plugin was seen to keep them, on Dec 20, 2026. */
  const used = new Map<string, { at: number; body: string }>();
  const codes = new Map<string, string>();
  const asked: { method: string; url: string }[] = [];
  const state = { allowed: true, waits: false, down: false, built: "one", asks: [ask(1), ask(2)], most: 500, scope: "lines.read offline_access", version: 1, lost: 0, old: false };
  const json = (body: unknown, status = 200) => Response.json(body, { status });
  const tokens = () => {
    const [access, refresh] = [`made-up-access-${++n}`, `made-up-refresh-${n}`];
    live.set(access, at + 3_600_000);
    refreshes.add(refresh);
    return json({ access_token: access, refresh_token: refresh, expires_in: 3600, scope: state.scope, token_type: "Bearer" });
  };
  const serve = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    asked.push({ method: init.method ?? "GET", url: input });
    assert.equal(url.origin, ORIGIN, "the token goes to its own Lines and nowhere else");
    assert.equal(init.redirect, "error", "and is never carried along a redirect");
    if (state.down) throw new Error("made-up: no network, at https://lines.example/?token=made-up-access-1");
    if (url.pathname.endsWith("/oauth2/token")) {
      const f = new URLSearchParams(String(init.body));
      assert.deepEqual([f.get("client_id"), f.get("resource")], ["lines-terminal", `${ORIGIN}/eve/v1/lines/read`]);
      if (f.get("grant_type") === "authorization_code") {
        const challenge = codes.get(f.get("code")!);
        codes.delete(f.get("code")!);
        return challenge === createHash("sha256").update(f.get("code_verifier")!).digest("base64url") ? tokens() : json({ error: "invalid_grant" }, 400);
      }
      const sent = f.get("refresh_token")!;
      const was = used.get(sent);
      // Within half a minute the same answer comes again. After that the old one ends the whole grant, on every computer of the person's.
      if (was && at - was.at <= 30_000 && state.allowed) return new Response(was.body, { headers: { "content-type": "application/json" } });
      if (was) state.allowed = false;
      if (!refreshes.delete(sent) || !state.allowed) return json({ error: "invalid_grant" }, 400);
      const made = await tokens().text();
      used.set(sent, { at, body: made });
      if (state.lost) { state.lost--; throw new Error("made-up: the answer was lost on its way"); }
      // It takes a moment, so two that are not kept apart do meet.
      await new Promise((done) => setTimeout(done, 40));
      return new Response(made, { headers: { "content-type": "application/json" } });
    }
    if (state.old) return new Response(null, { status: 404 });
    const bearer = new Headers(init.headers).get("authorization")?.replace("Bearer ", "") ?? "";
    if (!state.allowed || (live.get(bearer) ?? 0) <= at) return json({ refused: "ended", why: "x" }, 401);
    if (state.waits) return json({ refused: "waits", why: "x" }, 403);
    const about = { version: state.version, built: state.built };
    if (url.pathname.endsWith("/rules")) return json({ ...about, rules: [{ rule: { ...example("rule"), id: "type" }, runs: "brief", lines: example("lines").lines.slice(0, 1).map((l: object) => ({ ...l, rule: "type" })) }, { rule: { ...example("rule"), id: "area" }, runs: "asked", lines: [] }] });
    if (url.pathname.endsWith("/brief")) return json({ ...about, at: null, filed: 0, asked: 0, sureNo: 0, items: [] });
    const after = url.searchParams.get("after");
    const from = after === null ? 0 : state.asks.findIndex((a) => a.id === after) + 1;
    if (after !== null && from === 0) return json({ refused: "after", why: "x" }, 400);
    const some = state.asks.slice(from, from + state.most);
    return json({ ...about, more: state.asks.length > from + some.length, began: null, asks: some });
  }) as unknown as typeof fetch;
  /** The person's browser: it goes to the Allow page, and comes back with what they pressed. */
  const browser = (press: "allow" | "deny" | "nothing" | "forged" = "allow") => (address: string) => {
    const u = new URL(address);
    assert.deepEqual([u.origin, u.pathname, u.searchParams.get("client_id"), u.searchParams.get("scope"), u.searchParams.get("code_challenge_method")], [ORIGIN, "/eve/v1/lines/auth/oauth2/authorize", "lines-terminal", "lines.read offline_access", "S256"]);
    if (press === "nothing") return true;
    const back = new URL(u.searchParams.get("redirect_uri")!);
    codes.set("made-up-code", u.searchParams.get("code_challenge")!);
    back.searchParams.set("state", press === "forged" ? "another" : u.searchParams.get("state")!);
    back.searchParams.set(press === "deny" ? "error" : "code", press === "deny" ? "access_denied" : "made-up-code");
    void fetch(back).then(async (r) => { if (press === "forged") { assert.equal(r.status, 404); back.searchParams.set("state", u.searchParams.get("state")!); await fetch(back); } });
    return true;
  };
  const home = folder();
  const make = (press?: Parameters<typeof browser>[0]) => new Hosted(ORIGIN, { fetch: serve, now: () => at, open: browser(press), env: { LOCALAPPDATA: home, APPDATA: join(home, "roams") }, platform: "win32" });
  return { state, asked, make, home, pass: (ms: number) => void (at += ms), now: () => at };
}
const kind = (want: HostedError["kind"]) => (e: unknown) => { assert.ok(e instanceof HostedError, String(e)); assert.equal(e.kind, want); assert.doesNotMatch(`${e.message} ${e.stack}`, /made-up-(access|refresh|code)/); return true; };

test("an Allow in the browser is kept in one file of the person's, for that one Lines, and then it reads, by GET alone", async () => {
  const l = lines();
  const h = l.make();
  await assert.rejects(h.rules(), kind("not-connected"));
  await h.connect();
  assert.equal(h.file, join(l.home, "lines", "read-lines.example.json"));
  assert.deepEqual(readdirSync(join(l.home, "lines")), ["read-lines.example.json"]);
  if (process.platform !== "win32") assert.equal(statSync(h.file).mode & 0o777, 0o600);
  assert.equal((await h.rules()).rules.length, 2);
  assert.equal((await h.asks({ from: 0 })).asks.length, 2);
  assert.ok(l.asked.filter((a) => a.url.includes("/lines/read")).every((a) => a.method === "GET"));
  assert.ok(l.asked.every((a) => !/made-up-(access|refresh)/.test(a.url)), "no token is ever in an address");
});

test("a page that answers for another question is told nothing, a no is a no, and a press that never comes ends by itself", async () => {
  const l = lines();
  await l.make("forged").connect();
  assert.ok(l.make().connected);
  const m = lines();
  await assert.rejects(m.make("deny").connect(), kind("given-up"));
  assert.equal(m.make().connected, false);
  const stop = new AbortController();
  const waiting = m.make("nothing").connect(() => stop.abort(), stop.signal);
  await assert.rejects(waiting, (e: Error) => /If your browser says Not connected, read why there\./.test(e.message));
  assert.equal(WAIT_MS, 300_000);
});

test("a token is changed for a new one before it ends, once for many reads at a time", async () => {
  const l = lines();
  const h = l.make();
  await h.connect();
  l.pass(3_600_000 - 30_000);
  await Promise.all([h.rules(), h.brief(), h.asks({ from: 0 })]);
  assert.equal(l.asked.filter((a) => a.url.endsWith("/token")).length, 2, "the first, and one change");
});

test("Disconnect ends it: one try to refresh, then its own file goes, and it says how to connect again. A sleeping database is not that", async () => {
  const l = lines();
  const h = l.make();
  await h.connect();
  writeFileSync(join(l.home, "lines", "read-another.example.json"), "{}");
  l.state.down = true;
  await assert.rejects(h.rules(), kind("unread"));
  assert.ok(h.connected, "no answer is no end");
  l.state.down = false;
  l.state.waits = true;
  // It stands on one line beside the screen's name, at the least size too.
  await assert.rejects(h.rules(), (e: unknown) => kind("waits")(e) && (e as Error).message.length <= 51);
  assert.ok(h.connected);
  l.state.waits = false;
  l.state.allowed = false;
  const before = l.asked.length;
  await assert.rejects(h.rules(), (e: unknown) => kind("ended")(e) && /connect again/.test((e as Error).message));
  assert.equal(l.asked.length - before, 2);
  assert.deepEqual(readdirSync(join(l.home, "lines")), ["read-another.example.json"], "only its own file");
});

test("two windows change it once between them, however close they come, and it lasts through a day of changes", async () => {
  const l = lines();
  const [one, two] = [l.make(), l.make()];
  await one.connect();
  for (let hour = 1; hour <= 24; hour++) {
    l.pass(3_600_000);
    await Promise.all([one.rules(), two.asks({ from: 0 }), two.brief(), one.brief()]);
    assert.equal(l.asked.filter((a) => a.url.endsWith("/token")).length, 1 + hour);
  }
  assert.ok(l.state.allowed && one.connected);
  assert.deepEqual(readdirSync(join(l.home, "lines")), ["read-lines.example.json"], "and no lock is left");
});

test("an answer lost on its way is asked for once more at once, and a lock left by a stop is passed after a while", async () => {
  const l = lines();
  const h = l.make();
  await h.connect();
  l.pass(3_600_000);
  l.state.lost = 1;
  await h.rules();
  assert.ok(h.connected && l.state.allowed);
  l.pass(3_600_000);
  writeFileSync(`${h.file}.lock`, "");
  utimesSync(`${h.file}.lock`, new Date(Date.now() - LOCK_STALE_MS - 1000), new Date(Date.now() - LOCK_STALE_MS - 1000));
  await h.rules();
  assert.ok(h.connected && !existsSync(`${h.file}.lock`));
});

test("a window that dies while it holds the file does not keep the next one out, and one that lives is waited for", async () => {
  const l = lines();
  const h = l.make();
  await h.connect();
  // A real process takes the lock as the app does, and is stopped with no chance to let go.
  const takes = `const { writeFileSync } = require("node:fs"); const { hostname } = require("node:os"); writeFileSync(${JSON.stringify(`${h.file}.lock`)}, hostname() + " " + process.pid, { flag: "wx" }); console.log("held"); setInterval(() => {}, 1000);`;
  const other = spawn(process.execPath, ["-e", takes], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((held) => other.stdout.once("data", held));
  l.pass(3_600_000);
  let through = false;
  const reading = h.rules().then(() => (through = true));
  await new Promise((done) => setTimeout(done, 400));
  assert.equal(through, false, "the other one lives, so it waits");
  const gone = new Promise((done) => other.once("exit", done));
  other.kill("SIGKILL");
  await gone;
  const from = Date.now();
  await reading;
  assert.ok(Date.now() - from < 3_000, "and it is through at once, not after half a minute");
  assert.ok(h.connected && !existsSync(`${h.file}.lock`));
});

test("two windows share one connection: the slower one takes what the other kept, and neither throws it away", async () => {
  const l = lines();
  const [one, two] = [l.make(), l.make()];
  await one.connect();
  l.pass(3_600_000);
  const stale = readFileSync(one.file, "utf8");
  await one.rules();
  const good = readFileSync(one.file, "utf8");
  // The second had read the old file just before the first changed it.
  const serve = two as unknown as { rules(): Promise<unknown> };
  writeFileSync(one.file, stale);
  const slow = serve.rules();
  writeFileSync(one.file, good);
  await slow;
  assert.equal(readFileSync(one.file, "utf8"), good);
});

test("a Lines that has no way to be read is told apart before the browser opens, and one that does not answer is not called old", async () => {
  const l = lines();
  l.state.old = true;
  let opened = false;
  const h = new Hosted(ORIGIN, { fetch: (async (url: string) => (assert.match(url, /\/lines\/read\/rules$/), new Response(null, { status: 404 }))) as never, now: Date.now, open: () => (opened = true), env: { LOCALAPPDATA: l.home }, platform: "win32" });
  await assert.rejects(h.connect(), (e: unknown) => kind("older")(e) && /too old to be read from here, or sign-in is not set up/.test((e as Error).message));
  const away = new Hosted(ORIGIN, { fetch: (async () => { throw new Error("no network"); }) as never, now: Date.now, open: () => (opened = true), env: { LOCALAPPDATA: l.home }, platform: "win32" });
  await assert.rejects(away.connect(), kind("unread"));
  assert.equal(opened, false);
});

test("a connection is for one Lines, and another never sees it", async () => {
  const l = lines();
  await l.make().connect();
  const other = new Hosted("https://another.example", { fetch: (() => assert.fail("asked")) as never, now: l.now, open: () => false, env: { LOCALAPPDATA: l.home }, platform: "win32" });
  assert.equal(other.connected, false);
  writeFileSync(other.file, readFileSync(l.make().file));
  assert.equal(other.connected, false, "not even from a file that was copied over");
});

test("a grant that could do more than read is not kept, whatever was sent", async () => {
  const l = lines();
  l.state.scope = "lines.read lines.ask offline_access";
  await assert.rejects(l.make().connect(), kind("given-up"));
  assert.equal(l.make().connected, false);
});

test("nothing is ever kept inside a repo, and it says so before the browser opens", async () => {
  const at = folder();
  mkdirSync(join(at, ".git"));
  const deep = join(at, "a", "b");
  assert.ok(inRepo(join(deep, "x.json")));
  const h = new Hosted(ORIGIN, { fetch: (() => assert.fail("asked")) as never, now: Date.now, open: () => assert.fail("opened"), env: { LOCALAPPDATA: deep }, platform: "win32" });
  await assert.rejects(h.connect(), kind("place"));
  assert.ok(!existsSync(deep));
  assert.equal(keptAt(ORIGIN, { HOME: "/home/x" }, "linux"), join("/home/x", ".config", "lines", "read-lines.example.json"));
  assert.equal(keptAt(ORIGIN, {}, "linux"), null);
});

test("an answer of another age is said to be one, and shows nothing it may have wrong", async () => {
  const l = lines();
  const h = l.make();
  await h.connect();
  l.state.version = 2;
  await assert.rejects(h.rules(), (e: unknown) => kind("older")(e) && /two ages/.test((e as Error).message));
});

test("as a source: one question each time, each ask once, all of them where there are many, and the rules again when a deploy ends", async () => {
  const l = lines();
  const h = l.make();
  await h.connect();
  l.state.asks = Array.from({ length: 7 }, (_, i) => ({ ...ask(i + 1), ...(i === 0 ? { by: "Someone" } : {}) }));
  l.state.most = 3;
  const source = hostedSource(h, l.now, () => 0);
  const first = await source(null);
  assert.deepEqual(first.rules.map((r) => [r.id, r.state]), [["type", "signed"], ["area", "no line"]]);
  assert.equal(new Set(first.rows.map((r) => r.id)).size, 7);
  assert.deepEqual(first.rows.slice(0, 2).map((r) => r.from), ["a script, Someone", "a key"], "another person's says whose");
  let before = l.asked.length;
  for (let i = 0; i < 5; i++) { l.pass(5_000); assert.equal((await source(null)).rows.length, 0); }
  assert.equal(l.asked.length - before, 5);
  l.state.asks.push(ask(8));
  l.state.built = "two";
  before = l.asked.length;
  assert.deepEqual((await source(null)).rows.map((r) => r.id), ["row-8"]);
  assert.deepEqual(l.asked.slice(before).map((a) => new URL(a.url).pathname.split("/").at(-1)), ["asks", "rules", "brief"]);
  l.state.asks = [ask(9)];
  assert.deepEqual((await source(null)).rows.map((r) => r.id), ["row-9"], "the row to go on from is gone, so it reads from a time again");
});

test("in the app: the folder's own until it is connected, then the asks from the web, and back again with the reason when it ends", async () => {
  const l = lines();
  const h = l.make();
  const signs = [{ id: "type" }] as never;
  const { source, remote } = hostedWall(h, async () => ({ rules: [{ id: "folder", type: "Sort", state: "draft", model: null }], signs, rows: [] }), l.now, () => 0);
  assert.deepEqual([(await source(null)).rules.map((r) => r.id), remote.connected(), remote.host], [["folder"], false, "lines.example"]);
  await remote.connect(new AbortController().signal);
  const read = await source(null);
  assert.deepEqual([read.rules.map((r) => r.id), read.rows.length, read.signs, remote.said()], [["type", "area"], 2, signs, null]);
  l.state.allowed = false;
  assert.deepEqual((await source(null)).rules.map((r) => r.id), ["folder"]);
  assert.match(remote.said()!.words, /This connection ended.*Press c to connect again\./);
  assert.equal(remote.said()!.wrong, true);
  l.state.allowed = true;
  await remote.connect(new AbortController().signal);
  assert.equal((await source(null)).rows.length, 2, "read again from the start");
  remote.forget();
  assert.match(remote.said()!.words, /^Taken off this computer\. Your Allow still stands, and any other computer of yours still reads: end it in Settings, Integrations/);
  assert.equal(remote.said()!.wrong, false, "the person chose it, so it is no alarm");
  assert.equal((await source(null)).rows.length, 0);
  await remote.connect(new AbortController().signal);
  assert.equal((await source(null)).rows.length, 2, "and from the start after it was taken off too");
});

test("stopped, or left, before the browser opens: it does not open, and nothing is waited for", async () => {
  // A Lines that takes its time to say whether it can be read.
  const slow = ((_at: string, how: RequestInit) => new Promise((_done, failed) => how.signal!.addEventListener("abort", () => failed(how.signal!.reason)))) as unknown as typeof fetch;
  const stop = new AbortController();
  const hosted = new Hosted(ORIGIN, { fetch: slow, now: Date.now, open: () => assert.fail("it opened"), env: { LOCALAPPDATA: folder(), XDG_CONFIG_HOME: folder() } });
  const from = performance.now();
  setTimeout(() => stop.abort(), 30);
  await assert.rejects(hosted.connect(undefined, stop.signal), /It stopped before your browser opened, so nothing is connected\. Press c to try again\./);
  assert.ok(performance.now() - from < 1_000);
  // Stopped in the very moment between the two.
  const late = new AbortController();
  const quick = (async () => { late.abort(); return new Response(null, { status: 401 }); }) as unknown as typeof fetch;
  await assert.rejects(new Hosted(ORIGIN, { fetch: quick, now: Date.now, open: () => assert.fail("it opened"), env: { LOCALAPPDATA: folder(), XDG_CONFIG_HOME: folder() } }).connect(undefined, late.signal), /It stopped before/);
});

test("stopped while this machine makes ready to hear the answer: the stop is heard, no browser opens, and nothing is left listening", async (t) => {
  // The stop comes with the very call that starts the listening: after the last look at it, and before anything hears one.
  const stop = new AbortController();
  const { listen } = Server.prototype;
  let listening: Server | undefined;
  t.mock.method(Server.prototype, "listen", function (this: Server, ...how: unknown[]) {
    listening = this;
    stop.abort();
    return Reflect.apply(listen, this, how);
  });
  let opened = 0;
  // A browser that does open says no at once, so a stop that was not heard fails here and does not wait its five minutes.
  const open = (address: string) => {
    opened++;
    const asked = new URL(address).searchParams;
    void fetch(`${asked.get("redirect_uri")}?state=${asked.get("state")}&error=access_denied`);
    return true;
  };
  const hosted = new Hosted(ORIGIN, { fetch: (async () => new Response(null, { status: 401 })) as unknown as typeof fetch, now: Date.now, open, env: { LOCALAPPDATA: folder(), XDG_CONFIG_HOME: folder() } });
  const ended = await hosted.connect(undefined, stop.signal).then(() => "connected", (error: Error) => error.message);
  assert.equal(opened, 0, "no browser opens after a stop");
  assert.equal(ended, "It stopped before your browser opened, so nothing is connected. Press c to try again.");
  assert.ok(listening && !listening.listening, "and nothing is left listening");
  assert.ok(!hosted.connected);
});

test("once the screen is left a read is let go at once, and a change of tokens is never cut short", async () => {
  const left = new AbortController();
  const seen: (AbortSignal | null | undefined)[] = [];
  const send = untilLeft((async (_at: unknown, how?: RequestInit) => { seen.push(how?.signal); return new Response(); }) as typeof fetch, left.signal);
  const own = new AbortController();
  await send("https://lines.example/a", { signal: own.signal });
  await send("https://lines.example/token", { method: "POST", signal: own.signal });
  left.abort();
  assert.deepEqual(seen.map((s) => s!.aborted), [true, false]);
  own.abort();
  assert.equal(seen[1]!.aborted, true, "its own limit still holds");
});

test("a person who stops the wait is told that they stopped it, and not that no Allow came", async () => {
  const stop = new AbortController();
  const { remote } = hostedWall(lines().make("nothing"), async () => ({ rules: [], rows: [] }), Date.now, (n) => n);
  setTimeout(() => stop.abort(), 60);
  await remote.connect(stop.signal);
  assert.deepEqual(remote.said(), { words: "You stopped the wait. If your browser says Not connected, read why there. Press c to try again.", wrong: false });
});
