// The hosted workbench's side in the page: what it asks this Lines' server, and what it tells the admin. The server is made up.
import assert from "node:assert/strict";
import { test } from "node:test";

import { wordsFingerprint } from "@eve-lines/shapes";
import { emptyRule } from "../drafts/rule-draft.ts";
import { RULES } from "../../server/hosted.ts";
import { DRAFTS } from "../../server/drafts.ts";
import { KEPT } from "../../server/kept.ts";
import { COMMENTS } from "../../server/comments.ts";
import { AGENTS } from "../../server/agent-routes.ts";
import { LABELS, MISSED, RACE } from "../../server/race.ts";
import { RUNNING } from "../../server/running.ts";
import { ROUTES } from "../../server/sign-in.ts";
import { WAYS } from "../../server/ways.ts";
import { type Host, Refused } from "../ruleset/place.ts";
import { AT, hostedPlace, inbox, madeBy, outbox, signsOut, whoIsIn } from "./hosted-place.ts";

const rule = { ...emptyRule("A test"), id: "stale", question: "Is it stale?", options: [{ id: "a", sentence: "A." }, { id: "b", sentence: "B." }] };
const labels = { project: "shop", workflow: "orders", type: "flag", tags: [] };
const pressed = { id: "stale", state: "accepted", words: `sha256:${"a".repeat(64)}`, rule } as const;
const URL_ = "https://github.com/ana/lines/commit/new";
const tags = (host: Host) => host.line(null).bar?.map((t) => t.words);
const setUp = (how: { at?: string; runs?: string; via?: "commit" | "pr"; status?: number; body?: unknown; running?: () => string; breaks?: boolean; out?: number; timing?: string; elsewhere?: { kept: string; own: string } } = {}) => {
  const asked: { path: string; method: string; body: unknown }[] = [];
  const went: string[] = [];
  const waits: ((v: void) => void)[] = [];
  const waited: number[] = [];
  let posts = 0;
  const get = (async (path: string, init: RequestInit = {}) => {
    asked.push({ path, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (how.breaks) throw new TypeError("offline");
    if (path === AT.out) return new Response(null, { status: how.out ?? 204 });
    if (path === AT.who) return Response.json({ setUp: true, handle: "ana", running: how.running?.() ?? "old" });
    if (how.status) return Response.json(how.body ?? {}, { status: how.status });
    // Each press is a commit of its own: new, then new-2.
    if (init.method === "POST") posts++;
    return Response.json(init.method === "POST" ? { at: posts > 1 ? `new-${posts}` : "new", url: URL_, via: how.via ?? "commit" } : { files: { "rules/a.json": "{}" }, at: how.at ?? "x", repo: "ana/lines", branch: "main", via: how.via ?? "commit", ...(how.elsewhere ? { elsewhere: how.elsewhere } : {}) }, how.timing && init.method === "POST" ? { headers: { "server-timing": how.timing } } : {});
  }) as typeof fetch;
  const host = hostedPlace({ mine: true, fetch: get, go: (to) => went.push(to), running: how.runs ?? null, wait: (ms) => new Promise((r) => (waited.push(ms), waits.push(r))) });
  let heard = 0;
  host.listen?.(() => heard++);
  const look = async () => { waits.shift()?.(); for (let i = 0; i < 10; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
  return { host, asked, went, look, heard: () => heard, waiting: () => waits.length, waited };
};

test("the page and the server name the same routes", () => {
  assert.deepEqual(AT, { rules: RULES, race: RACE, missed: MISSED, running: RUNNING, who: ROUTES.who, in: ROUTES.in, another: `${ROUTES.in}?another`, create: `${ROUTES.in}?create`, google: `${ROUTES.in}?with=google`, createGoogle: `${ROUTES.in}?with=google&create`, code: ROUTES.code, enter: ROUTES.enter, ways: WAYS, drafts: DRAFTS, labels: LABELS, kept: KEPT, comments: COMMENTS, agents: AGENTS, out: ROUTES.out });
});

test("it reads the rules from the server, and says where a change goes: who is signed in, and Sign out, are the rail's foot's", async () => {
  const { host } = setUp();
  assert.deepEqual(host.line(null), { says: "", press: null, bar: [] });
  assert.deepEqual(await host.place.read(), { files: { "rules/a.json": "{}" }, answers: null, behind: undefined });
  assert.deepEqual(tags(host), ["ana/lines", "main"]);
  assert.deepEqual(host.line("GitHub said no.").says, "GitHub said no.");
  // The commit on the branch is the one running.
  const live = setUp({ at: "old", runs: "old" });
  await live.host.place.read();
  assert.deepEqual(tags(live.host), ["ana/lines", "main", "Live"]);
});

test("a member is told that the rules are as the page was built, and when, and anyone else is told no such thing", async () => {
  const at = new Date(2026, 11, 23, 17, 23).toISOString();
  const none = (async () => assert.fail("a member's page asks no server for the rules")) as unknown as typeof fetch;
  const theirs = hostedPlace({ mine: true, fetch: none, go: () => {}, built: { files: { "rules/a.json": "{}" }, at } });
  assert.deepEqual((await theirs.place.read()).files, { "rules/a.json": "{}" });
  assert.equal(theirs.line(null).says.replace(/\s/g, " "), "These are the rules as this page was built, Dec 23 at 5:23 PM.");
  assert.equal(theirs.line("Made up.").says, "Made up.");
  assert.equal(setUp({}).host.line(null).says, "");
});

test("a server that takes the read and never answers, or begins to and never ends, has a limit, and the next read is a new one", async () => {
  let how: "never" | "begins" | "answers" = "never";
  const let_go: boolean[] = [];
  const get = (async (_: string, init: RequestInit = {}) => {
    init.signal?.addEventListener("abort", () => let_go.push(true));
    if (how === "never") return new Promise<Response>(() => {});
    if (how === "begins") return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"files":')) }));
    return Response.json({ files: { "rules/a.json": "{}" }, at: "x", repo: "ana/lines", branch: "main", via: "commit" });
  }) as typeof fetch;
  const { place } = hostedPlace({ mine: true, fetch: get, go: () => {}, most: 40 });
  for (how of ["never", "begins"] as const) await assert.rejects(place.read(), { message: "This Lines did not answer within 0.04 seconds." }, how);
  assert.equal(let_go.length, 2, "each call that is late is let go");
  how = "answers";
  assert.deepEqual((await place.read()).files, { "rules/a.json": "{}" });
  // One that answered in time is not let go later.
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(let_go.length, 2);
});

test("a commit in a repo that is not this Lines' own starts no deploy of it, so none is looked for and the bar says nothing of one", async () => {
  const elsewhere = { kept: "ana/rules", own: "ana/lines" };
  const { host, waited } = setUp({ elsewhere });
  assert.deepEqual((await host.place.read()).elsewhere, elsewhere);
  await host.place.convert({ rule, labels }, "now");
  assert.deepEqual([waited, tags(host)], [[], ["ana/lines", "main"]]);
  assert.equal(host.deploy?.("new"), "unknown");
});

test("each press asks for what it is, and names no one and no time", async () => {
  const { host, asked } = setUp();
  await host.place.read();
  assert.equal(await host.place.convert({ rule, labels }, "now"), `stale is in Rules, accepted, and saved in ana/lines on GitHub. ${URL_}`);
  for (const what of ["off", "on", "reopen", "undo", "delete"] as const) assert.match(await host.place.press(pressed, what, "now"), /^stale.* https:\/\/github\.com\/ana\/lines\/commit\/new$/);
  assert.deepEqual(asked.filter((a) => a.method === "POST").map((a) => a.body), [
    { do: "convert", rule, labels: { kind: "lines-rule-labels", version: 1, ...labels } },
    { do: "off", rule: "stale" },
    { do: "on", rule: "stale" },
    { do: "reopen", rule: "stale" },
    { do: "undo", rule: "stale", words: await wordsFingerprint(rule) },
    { do: "delete", rule: "stale", words: await wordsFingerprint(rule) },
  ]);
});

test("a commit's deploy is watched until it is the one running, and said", async () => {
  let running = "old";
  const { host, look, heard } = setUp({ running: () => running });
  await host.place.press(pressed, "off", "now");
  assert.equal(tags(host)?.at(-1), "Deploying");
  await look();
  assert.equal(tags(host)?.at(-1), "Deploying");
  const before = heard();
  running = "new";
  await look();
  assert.equal(tags(host)?.at(-1), "Live");
  assert.ok(heard() > before, "the page is told");
});

test("a deploy that never comes stops being watched, and says where to look", async () => {
  const { host, look, waiting, waited } = setUp();
  await host.place.press(pressed, "off", "now");
  for (let i = 0; i < 72; i++) await look();
  // Every 3 seconds for two minutes, then every 15, for ten minutes in all.
  assert.deepEqual([waited.slice(0, 40), waited.slice(40)], [Array(40).fill(3_000), Array(32).fill(15_000)]);
  assert.equal(waiting(), 0);
  assert.equal(tags(host)?.at(-1), "Not live yet");
  assert.match(host.line(null).bar?.at(-1)?.about ?? "", /Look on Vercel/);
});

test("where one commit's deploy is: waited for, moved on by another build, live, or late, and a later commit holds each before it", async () => {
  let running = "old";
  const { host, look, heard, waiting } = setUp({ runs: "old", running: () => running });
  assert.equal(host.deploy?.("new"), "unknown", "not made here");
  await host.place.press(pressed, "off", "now");
  await look();
  assert.equal(host.deploy?.("new"), "waits");
  const before = heard();
  running = "someone-elses";
  await look();
  assert.equal(host.deploy?.("new"), "moved");
  assert.ok(heard() > before, "whoever waits may ask what that build holds");
  // Before it came, a second press: the watch is the newest one's, and its build holds the first.
  await host.place.press(pressed, "on", "now");
  assert.equal(host.deploy?.("new-2"), "waits");
  running = "new-2";
  await look();
  await look();
  assert.deepEqual([host.deploy?.("new"), host.deploy?.("new-2"), tags(host)?.at(-1), waiting()], ["live", "live", "Live", 0]);
});

test("once the rule is known to be in the running build, the bar says Live and no one looks any more; an older commit's word changes nothing", async () => {
  const { host, look, waiting } = setUp({ runs: "old" });
  await host.place.press(pressed, "off", "now");
  host.landed?.("older");
  assert.equal(tags(host)?.at(-1), "Deploying");
  host.landed?.("new");
  assert.equal(tags(host)?.at(-1), "Live");
  await look();
  assert.deepEqual([waiting(), tags(host)?.at(-1)], [0, "Live"]);
});

test("Convert says where the yes went, with the server's own times when it gave them", async () => {
  const went: unknown[] = [];
  await setUp({ timing: "read;dur=1500, accept;dur=4, commit;dur=2900" }).host.place.convert({ rule, labels }, "now", (w) => went.push(w));
  await setUp({ via: "pr" }).host.place.convert({ rule, labels }, "now", (w) => went.push(w));
  assert.deepEqual(went, [{ at: "new", url: URL_, via: "commit", splits: { read: 1500, accept: 4, commit: 2900 } }, { at: "new", url: URL_, via: "pr", splits: undefined }]);
});

test("with pull requests, a press says it counts once merged, watches no deploy, and the draft is kept", async () => {
  const { host, waiting } = setUp({ via: "pr" });
  assert.equal(host.place.waits?.(), false);
  await host.place.read();
  assert.equal(host.place.waits?.(), true);
  assert.equal(await host.place.convert({ rule, labels }, "now"), `Your press for stale is in a pull request: ${URL_}. It counts once that is merged, and not squashed.`);
  assert.equal(waiting(), 0);
  assert.deepEqual(tags(host), ["ana/lines", "main", "by pull request"]);
});

test("a refusal is the server's own words, and any other failure never says that nothing changed", async () => {
  for (const status of [400, 401, 403, 409]) {
    const { host } = setUp({ status, body: { why: "Only the owner's yes counts. Nothing changed." } });
    await assert.rejects(host.place.press(pressed, "off", "now"), (e) => e instanceof Refused && e.message === "Only the owner's yes counts.", String(status));
  }
  for (const how of [{ status: 502, body: { why: "GitHub could not do that." } }, { status: 500 }, { breaks: true }]) {
    await assert.rejects(setUp(how).host.place.press(pressed, "off", "now"), (e) => e instanceof Error && !(e instanceof Refused) && !/Nothing changed/.test(e.message));
  }
});

test("a press that failed says where to look once: the page's own words, and not the server's beside them", async () => {
  const hostOf = (status: number, why: string) => hostedPlace({ mine: true, races: true, fetch: (async () => Response.json({ why }, { status })) as typeof fetch, go: () => {}, wait: () => new Promise(() => {}) });
  const said = async (status: number, why: string) => {
    const host = hostOf(status, why);
    const press = await host.place.press(pressed, "off", "now").then(() => assert.fail("it was done"), (e: Error) => e.message);
    const signed = await host.race!.sign({ id: "r", rule: "stale" } as never, "m", "stale");
    return [press, signed.outcome === "refused" && signed.why];
  };
  assert.deepEqual(await said(503, "This Lines could not reach its database. Look again before you press again."), ["This Lines could not reach its database", "It could not be signed: This Lines could not reach its database. Look in Rules before you press again."]);
  assert.deepEqual(await said(502, "GitHub could not be reached: the branch main."), ["GitHub could not be reached: the branch main", "It could not be signed: GitHub could not be reached: the branch main. Look in Rules before you press again."]);
  // A race and a label have no other words beside the server's, so all of them show.
  assert.deepEqual(await hostOf(503, "This Lines could not reach its database. The race may have been run. Look again before you press again.").race!.run({} as never, {} as never), { why: "This Lines could not reach its database. The race may have been run. Look again before you press again" });
});

test("a sign-in that ended says so, and its press goes to sign in again", async () => {
  const { host, went, asked } = setUp({ status: 401, body: { why: "Sign in first." } });
  await assert.rejects(host.place.read());
  assert.equal(host.line("x").press, "Sign in");
  await host.pressed();
  assert.deepEqual([went, asked.some((a) => a.path === AT.out)], [[AT.in], false]);
});

test("Sign out signs out, and one that failed never shows as done", async () => {
  const out = async (answer: () => Promise<Response>) => {
    const [went, asked]: [string[], string[]] = [[], []];
    const said = await signsOut(((path: string, init?: RequestInit) => (asked.push(`${init?.method} ${path}`), answer())) as typeof fetch, (to) => went.push(to))();
    return { said, went, asked };
  };
  assert.deepEqual(await out(async () => new Response(null, { status: 204 })), { said: null, went: ["/"], asked: [`POST ${AT.out}`] });
  for (const bad of [async () => new Response(null, { status: 403 }), () => Promise.reject(new Error("offline"))]) {
    const { said, went } = await out(bad);
    assert.deepEqual([said, went], ["You may still be signed in. Try again.", []]);
  }
  // And Rules' own press signs no one out: it has none while the sign-in stands.
  const { host, went, asked } = setUp();
  await host.pressed();
  assert.deepEqual([went, asked], [[], []]);
});

test("the way an account was made is said as the server gives it, and an odd answer is no way", async () => {
  const by = async (v: unknown) => (await whoIsIn((async () => Response.json({ setUp: true, handle: "ana", by: v })) as unknown as typeof fetch)).by;
  assert.equal(madeBy(await by({ way: "github", as: "ana" })), "Account made with GitHub: ana");
  assert.equal(madeBy(await by({ way: "email", as: "ana@home.example" })), "Account made with a code by email: ana@home.example");
  assert.equal(madeBy(await by({ way: "google", as: null })), "Account made with Google");
  for (const odd of [undefined, "github", { way: "slack", as: "x" }, null]) assert.equal(await by(odd), undefined);
  assert.equal(madeBy(undefined), "Signed in");
});

test("who is in: no answer, or one that is not an answer, is no one", async () => {
  const of = (res: () => Response | Promise<Response>) => whoIsIn((async () => res()) as typeof fetch);
  const none = { github: false, google: false, email: false };
  // A server from before Phase C says nothing of ways: GitHub is its one way.
  assert.deepEqual(await of(() => Response.json({ setUp: true, handle: "ana" })), { setUp: true, ways: { ...none, github: true }, handle: "ana" });
  assert.deepEqual((await of(() => Response.json({ setUp: false, handle: null }))).ways, none);
  // Which ways are on, and the name to show, as the server says: a way it does not say is off.
  assert.deepEqual(await of(() => Response.json({ setUp: true, ways: { github: true, email: true, google: "yes" }, handle: "lines:Xk3 Dana", name: "Dana", github: null })), { setUp: true, ways: { github: true, google: false, email: true }, handle: "lines:Xk3 Dana", name: "Dana", github: null });
  for (const bad of [() => Response.json({ handle: "ana" }, { status: 500 }), () => new Response("<html>"), () => Promise.reject(new Error("offline")), () => Response.json({ handle: 5 })]) assert.equal((await of(bad)).handle, null);
});

test("who is in: a server that takes the call and never answers is late, and is told apart from no one signed in", async () => {
  const late = await whoIsIn((() => new Promise<Response>(() => {})) as unknown as typeof fetch, 40);
  assert.deepEqual([late.unsaid, late.handle, late.role], ["This Lines did not answer within 0.04 seconds.", null, undefined]);
  // It answers, and what it answers never ends.
  const begun = async () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"handle":')) }));
  assert.equal((await whoIsIn(begun as unknown as typeof fetch, 40)).unsaid, "This Lines did not answer within 0.04 seconds.");
  const none = await whoIsIn((async () => Response.json({ setUp: true, handle: null })) as unknown as typeof fetch, 40);
  assert.deepEqual([none.unsaid, none.setUp], [undefined, true]);
});

test("who is in: a server that fails, one whose answer is not its own, and none at all say nothing of who is signed in; only its own word says that sign-in is not set up", async () => {
  const of = (res: () => Response | Promise<Response>) => whoIsIn((async () => res()) as typeof fetch);
  for (const [what, res] of [
    ["a 500", () => Response.json({ why: "Made up." }, { status: 500 })],
    ["a 503, with why", () => Response.json({ why: "This Lines could not reach its database. Try again in a moment." }, { status: 503 })],
    ["a good word with a 500", () => Response.json({ setUp: false, handle: null }, { status: 500 })],
    ["not JSON", () => new Response("<html>")],
    ["JSON of another's", () => Response.json({ ok: true })],
    ["nothing", () => Response.json(null)],
    ["offline", () => Promise.reject(new TypeError("offline"))],
  ] as const) assert.equal((await of(res)).unsaid, "This Lines could not say who is signed in.", what);
  // What a new Lines with nothing set answers, word for word: server/sign-in.test.ts holds it there.
  const blank = await of(() => Response.json({ setUp: false, ways: { github: false, google: false, email: false }, handle: null }));
  assert.deepEqual([blank.unsaid, blank.setUp, blank.handle], [undefined, false, null]);
});

test("a bad minute while a deploy is watched is not known, and no more: the bar stays, and the watch goes on to the end", async () => {
  const bad: (() => Response | Promise<Response>)[] = [() => Response.json({}, { status: 500 }), () => new Response("<html>"), () => Promise.reject(new TypeError("offline"))];
  const answers = [...bad, () => Response.json({ setUp: true, handle: "ana", running: "new" })];
  const waits: (() => void)[] = [];
  let heard = 0;
  const get = (async (path: string) => (path === AT.who ? answers.shift()!() : Response.json({ at: "new", url: URL_, via: "commit" }))) as unknown as typeof fetch;
  const host = hostedPlace({ mine: true, fetch: get, go: () => assert.fail("it leaves the page"), running: "old", wait: () => new Promise((r) => void waits.push(r)) });
  host.listen?.(() => heard++);
  await host.place.press(pressed, "off", "now");
  const look = async () => { waits.shift()!(); await new Promise((r) => setTimeout(r, 5)); };
  const before = heard;
  for (const _ of bad) {
    await look();
    assert.deepEqual([tags(host)?.at(-1), heard, waits.length], ["Deploying", before, 1]);
  }
  await look();
  assert.equal(tags(host)?.at(-1), "Live");
});

test("the drafts sent to the owner say whether they could be read, and stay as last read when they could not", async () => {
  const one = { id: "d1", by: "made-up-sender", rule, labels, sentAt: "2026-12-21T19:30:00.000Z" };
  let answer = async (): Promise<Response> => Response.json({ drafts: [one] });
  const box = inbox((() => answer()) as unknown as typeof fetch);
  assert.deepEqual([await box.refresh(), box.list()], [true, [one]]);
  for (const bad of [async () => Response.json({ why: "made up: no database" }, { status: 503 }), async () => new Response("<html>"), () => Promise.reject(new Error("offline")), async () => Response.json({})]) {
    answer = bad;
    assert.deepEqual([await box.refresh(), box.list()], [false, [one]]);
  }
});

test("a draft sent with no answer says that it may not have reached the owner, and that they get it once; the server's own words are said as they are", async () => {
  const send = (get: () => Promise<Response>) => outbox(get as unknown as typeof fetch)({ key: "k1", rule, labels } as never);
  for (const get of [() => Promise.reject(new TypeError("made up: offline")), async () => new Response("<html>", { status: 504 }), async () => Response.json({}, { status: 500 })])
    assert.equal(await send(get), "This Lines did not answer, so the draft may not have reached the owner. Check that you are online, and send it again. They get it once.");
  assert.equal(await send(async () => Response.json({ why: "Made up." }, { status: 409 })), "Made up.");
  assert.equal(await send(async () => Response.json({ sent: true })), null);
});
