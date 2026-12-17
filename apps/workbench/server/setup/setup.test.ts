// Making the GitHub App, from the first page to the keys on Vercel. All made up: a made up GitHub, a made up Vercel, and
// the real server on this computer, driven as a browser would drive it.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { type AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { inspect } from "node:util";

import { ROUTES } from "../sign-in.ts";
import { askPage, madePage, saidPage } from "./page.ts";
import { manifestFor, type Run, runCommand, setUpSignIn, type SetUp, SetUpError } from "./setup.ts";

const NAMES = ["LINES_GITHUB_CLIENT_ID", "LINES_GITHUB_CLIENT_SECRET", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "LINES_ADMINS"];
const KEYS = NAMES.slice(0, 3);
const ADDRESS = "https://lines.example.com";
// Put together from parts, so nothing that looks for a key in this repo finds one.
const edge = (word: string) => `-----${word} RSA ${["PRIVATE", "KEY"].join(" ")}-----`;
const PEM = `${edge("BEGIN")}\nMADEUPPEMBODYONE+/aa\nMADEUPPEMBODYTWO==\n${edge("END")}\n`;
const APP = { id: 4242, slug: "lines-for-ada", client_id: "Iv23madeup", client_secret: "made-up-client-secret", webhook_secret: "made-up-webhook-secret", pem: PEM, html_url: "https://github.com/apps/lines-for-ada", owner: { login: "Ada", id: 1815 } };
const SECRETS = ["made-up-client-secret", "made-up-webhook-secret", "MADEUPPEMBODYONE", "MADEUPPEMBODYTWO"];
const json = (body: unknown, status = 201) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Page = { status: number; headers: Headers; text: string };
type Ran = { args: string[]; stdin: string | undefined };

// A test that fails partway leaves its server up, and the whole run would wait an hour on it. So each is ended here, as a
// browser could end it: the right state, with no code.
const live = new Set<() => Promise<unknown>>();
afterEach(async () => {
  for (const stop of live) await Promise.race([stop().catch(() => {}), new Promise((r) => setTimeout(r, 1_000))]);
  live.clear();
});

/** One set up, with everything outside it made up, and everything it did kept to look at. */
function begin(over: Partial<SetUp> = {}, { vercel = () => ({ code: 0 }), github = () => json(APP) }: { vercel?: (args: string[], stdin?: string) => Awaited<ReturnType<Run>> | Promise<Awaited<ReturnType<Run>>>; github?: () => Response | Promise<Response> } = {}) {
  const said: string[] = [];
  const ran: Ran[] = [];
  const asked: { url: string; init: RequestInit }[] = [];
  const pages: string[] = [];
  // Each thing it draws is different, as it really is. Every one but the first is a session secret.
  const drawn: string[] = [];
  const opened = Promise.withResolvers<string>();
  const run = setUpSignIn({
    address: ADDRESS,
    owner: "ada",
    say: (line) => said.push(line),
    run: async (command, args, stdin) => {
      assert.equal(command, "vercel");
      ran.push({ args, stdin });
      return vercel(args, stdin);
    },
    fetch: async (url, init) => {
      asked.push({ url, init });
      return github();
    },
    random: (n) => {
      const bytes = randomBytes(n);
      drawn.push(bytes.toString("base64url"));
      return bytes;
    },
    ...over,
    open: (url) => {
      opened.resolve(url);
      return over.open?.(url);
    },
  });
  const stop = async () => fetch(`${await opened.promise}made?state=${drawn[0]}`);
  live.add(stop);
  run.catch(() => {}).finally(() => live.delete(stop));
  const look = async (path: string, init: RequestInit = {}): Promise<Page> => {
    const res = await fetch(new URL(path, await opened.promise), init);
    const text = await res.text();
    pages.push(text);
    return { status: res.status, headers: res.headers, text };
  };
  /** Reads the first page as a browser does: the form's address, the state in it, and the manifest. */
  const ask = async () => {
    const { text } = await look("/");
    const plain = (s: string) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
    const action = plain(/<form method="post" action="([^"]*)">/.exec(text)?.[1] ?? "");
    const manifest = JSON.parse(plain(/<input type="hidden" name="manifest" value="([^"]*)">/.exec(text)?.[1] ?? "null"));
    return { text, action, manifest, state: new URL(action).searchParams.get("state") ?? "" };
  };
  /** Presses the button, and comes back from GitHub with a code. */
  const press = async (code = "a-Code_1") => look(`/made?code=${code}&state=${(await ask()).state}`);
  const closed = async () => {
    await assert.rejects(fetch(await opened.promise), "the server is still up");
  };
  /** No key is in anything a person, a log, or a list of running programs could see. */
  const clean = (...more: unknown[]) => {
    const secrets = [...SECRETS, ...drawn.slice(1)];
    const seen = [...said, ...pages, ...ran.flatMap((r) => r.args), ...asked.map((a) => `${a.url} ${inspect(a.init, { depth: 9 })}`)];
    for (const e of more) {
      seen.push(String(e), inspect(e, { depth: 9, showHidden: true }), JSON.stringify(e) ?? "");
      if (e instanceof Error) seen.push(e.message, e.stack ?? "", inspect(e.cause), JSON.stringify(e, Object.getOwnPropertyNames(e)));
    }
    for (const s of secrets) assert.ok(!seen.some((text) => text.includes(s)), "a key was seen");
  };
  return { run, said, ran, asked, drawn, opened: opened.promise, look, ask, press, closed, clean };
}
/** What the set up threw, after checking that it is one of its own. */
async function thrown(run: Promise<unknown>): Promise<SetUpError> {
  const e = await run.then(() => assert.fail("it did not fail"), (e: unknown) => e);
  assert.ok(e instanceof SetUpError, inspect(e));
  return e;
}

test("from the button to the keys on Vercel", async () => {
  const at = begin();
  const page = await at.press();
  const done = await at.run;
  assert.deepEqual(done, { made: { slug: "lines-for-ada", installUrl: "https://github.com/apps/lines-for-ada/installations/new" }, wrote: NAMES });
  assert.equal(page.status, 200);
  for (const words of ["lines-for-ada", 'href="https://github.com/apps/lines-for-ada/installations/new"', "Deploy Lines again", "You can close this window"]) assert.ok(page.text.includes(words), words);
  // Asked once, as GitHub's manual says to.
  assert.equal(at.asked.length, 1);
  const { url, init } = at.asked[0] ?? assert.fail();
  assert.equal(url, "https://api.github.com/app-manifests/a-Code_1/conversions");
  assert.equal(init.method, "POST");
  assert.deepEqual(init.headers, { accept: "application/vnd.github+json", "x-github-api-version": "2026-03-10", "user-agent": "lines-setup" });
  assert.ok(at.said[0]?.includes(await at.opened));
  at.clean(done);
  await at.closed();
});

test("each key goes to Vercel on its input, and the secret ones are marked so", async () => {
  const at = begin();
  await at.press();
  await at.run;
  assert.deepEqual(at.ran, [
    { args: ["env", "ls", "production"], stdin: undefined },
    { args: ["env", "add", "LINES_GITHUB_CLIENT_ID", "production"], stdin: "Iv23madeup" },
    { args: ["env", "add", "LINES_GITHUB_CLIENT_SECRET", "production", "--sensitive"], stdin: "made-up-client-secret" },
    { args: ["env", "add", "BETTER_AUTH_SECRET", "production", "--sensitive"], stdin: at.drawn[1] },
    { args: ["env", "add", "BETTER_AUTH_URL", "production"], stdin: ADDRESS },
    { args: ["env", "add", "LINES_ADMINS", "production"], stdin: "ada:1815" },
  ]);
  // 32 bytes, and not the state, which GitHub and the browser both saw.
  assert.equal(Buffer.from(at.drawn[1] ?? "", "base64url").length, 32);
  assert.notEqual(at.drawn[0], at.drawn[1]);
});

test("who may sign in is the person who set it up, with GitHub's number only when the app is theirs", async () => {
  for (const [owner, want] of [[{ login: "Ada", id: 1815 }, "ada:1815"], [{ login: "acme", id: 9 }, "ada"], [{ login: "ada" }, "ada"], [{ login: "ada", id: "1815" }, "ada"], [null, "ada"], [{ login: "adalovelace", id: 9 }, "ada"]] as const) {
    const at = begin({}, { github: () => json({ ...APP, owner }) });
    await at.press();
    await at.run;
    assert.equal(at.ran.find((r) => r.args[2] === "LINES_ADMINS")?.stdin, want, inspect(owner));
  }
});

test("an address and admins set before are kept; told to replace, the address is written, and the admins still are not", async () => {
  const before = (args: string[]) => ({ code: 0, out: args[1] === "ls" ? " LINES_ADMINS  ada,bo\n BETTER_AUTH_URL  x\n" : "" });
  for (const [replace, want] of [[false, KEYS], [true, [...KEYS, "BETTER_AUTH_URL"]]] as const) {
    const at = begin({ replace }, { vercel: before });
    await at.press();
    assert.deepEqual((await at.run).wrote, want);
    assert.ok(!at.ran.some((r) => r.args[2] === "LINES_ADMINS"));
  }
});

const LEAST = (port: string) => ({
  name: "Lines for ada",
  url: ADDRESS,
  redirect_url: `http://127.0.0.1:${port}/made`,
  callback_urls: [ADDRESS + ROUTES.back],
  public: true,
  hook_attributes: { url: ADDRESS, active: false },
  // As GitHub took them for the first real app, Dec 11, with issues for the Brief, C12 break 6, Dec 17.
  default_permissions: { contents: "write", issues: "write", metadata: "read" },
  default_events: [],
  request_oauth_on_install: false,
});

test("the manifest asks for the least, and for pull requests only when rules go that way", async () => {
  for (const via of [undefined, "commit", "pr"] as const) {
    const at = begin({ via });
    const { manifest, text } = await at.ask();
    const least = LEAST(new URL(await at.opened).port);
    assert.deepEqual(manifest, via === "pr" ? { ...least, default_permissions: { contents: "write", issues: "write", metadata: "read", pull_requests: "write" } } : least);
    assert.equal(text.includes("Open a pull request"), via === "pr");
    assert.ok(text.includes("Read the issues, and add or take away a label on one, for the Brief."));
    await at.press();
    await at.run;
  }
});

test("a name longer than GitHub takes is cut to 34 letters", () => {
  const { name } = manifestFor({ origin: ADDRESS, owner: "a".repeat(39), port: 1 });
  assert.equal(name, `Lines for ${"a".repeat(24)}`);
  assert.equal(name.length, 34);
});

test("the form goes to the person's own account, or to the organization's, and waits for a press", async () => {
  for (const [org, where] of [[undefined, "https://github.com/settings/apps/new"], ["acme", "https://github.com/organizations/acme/settings/apps/new"]] as const) {
    const at = begin({ org });
    const { action, state, text } = await at.ask();
    assert.equal(action, `${where}?state=${state}`);
    assert.equal(state, at.drawn[0]);
    assert.ok(!/<script|\son\w+=|http-equiv/i.test(text));
    await at.press();
    await at.run;
  }
});

test("every page says not to keep it, frame it, or run anything on it", async () => {
  const at = begin();
  const pages = [await at.look("/"), await at.look("/nothing"), await at.look("/made"), await at.look("/", { method: "POST" }), await at.press()];
  assert.deepEqual(pages.map((p) => p.status), [200, 404, 403, 405, 200]);
  for (const { headers } of pages) {
    assert.equal(headers.get("cache-control"), "no-store");
    assert.equal(headers.get("referrer-policy"), "strict-origin");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("content-security-policy"), "default-src 'none'; style-src 'unsafe-inline'; form-action https://github.com; base-uri 'none'; frame-ancestors 'none'");
  }
  await at.run;
});

test("a wrong, missing, doubled, or late state does nothing, and the right one still works after", async () => {
  const at = begin();
  const { state } = await at.ask();
  for (const query of ["code=abc&state=wrong", `code=abc&state=${state}x`, `code=abc&state=${state.slice(0, -1)}`, "code=abc&state=", "code=abc", "", `code=abc&state=wrong&state=${state}`, `code=abc&state=${state}&state=${state}`]) {
    const { status, text } = await at.look(`/made?${query}`);
    assert.equal(status, 403, query);
    assert.ok(text.includes("Nothing was done with it"));
  }
  assert.equal(at.asked.length, 0);
  assert.equal(at.ran.length, 1);
  assert.equal((await at.press()).status, 200);
  await at.run;
  await at.closed();
});

test("a state works once, even while the first is still being saved", async () => {
  const gate = Promise.withResolvers<void>();
  const at = begin({}, { github: async () => (await gate.promise, json(APP)) });
  const { state } = await at.ask();
  const first = at.look(`/made?code=one&state=${state}`);
  while (at.asked.length === 0) await new Promise((r) => setTimeout(r, 5));
  assert.equal((await at.look(`/made?code=two&state=${state}`)).status, 403);
  gate.resolve();
  assert.equal((await first).status, 200);
  await at.run;
  assert.deepEqual(at.asked.map((a) => a.url), ["https://api.github.com/app-manifests/one/conversions"]);
});

test("a code that is not plain never goes in an address", async () => {
  for (const code of ["", "..%2F..%2Fuser", "a%2Fb", "a%20b", "a%3Fb", "a%0A", "a&code=b"]) {
    const at = begin();
    const { status, text } = await at.press(code);
    assert.equal(status, 500);
    assert.ok(text.includes("code could not be read"));
    at.clean(await thrown(at.run));
    assert.deepEqual([at.asked.length, at.ran.length], [0, 1]);
    await at.closed();
  }
});

test("GitHub saying no, or nothing that makes sense, saves nothing and says what to do", async () => {
  const echo = { message: "bad", ...APP };
  const cases: [string, () => Response | Promise<Response>, RegExp][] = [
    ["404", () => json(echo, 404), /does not know the code/],
    ["422", () => json(echo, 422), /would not take the code/],
    ["500", () => json(echo, 500), /answered 500/],
    ["200", () => json(echo, 200), /answered 200/],
    ["no answer", () => Promise.reject(new Error("made-up-client-secret")), /could not be reached/],
    ["not JSON", () => new Response(`<html>${PEM}`, { status: 201 }), /could not be read/],
    ["null", () => json(null), /could not be read/],
    ["a list", () => json([APP]), /could not be read/],
    ...Object.entries({ slug: "<b>hi</b>", client_id: "a\nb", client_secret: "", html_url: "https://evil.example/apps/x" }).flatMap(([key, bad]): [string, () => Response, RegExp][] => [
      [`a bad ${key}`, () => json({ ...APP, [key]: bad }), /could not be read/],
      [`no ${key}`, () => json({ ...APP, [key]: undefined }), /could not be read/],
    ]),
  ];
  for (const [name, github, words] of cases) {
    const at = begin({}, { github });
    const { status, text } = await at.press();
    const e = await thrown(at.run);
    assert.equal(status, 500, name);
    assert.match(e.message, words, name);
    assert.ok(text.includes("It did not finish") && e.message.includes("https://github.com/settings/apps"), name);
    assert.deepEqual([e.wrote, at.ran.length], [[], 1], name);
    at.clean(e);
    await at.closed();
  }
});

test("a key already on Vercel stops it before GitHub is opened, and is named", async () => {
  // As Vercel lists them, with colors. A value that reads like a name is not one.
  const out = " \u001b[1mname\u001b[22m               value        type\n \u001b[1mBETTER_AUTH_SECRET\u001b[22m  Hidden  Secret  Production  1d ago\n OTHER  LINES_GITHUB_CLIENT_ID  Config  Production  1d ago\n LINES_GITHUB_CLIENT_ID_OLD  5  Config\n";
  const opens: string[] = [];
  const at = begin({ open: (url) => opens.push(url) }, { vercel: () => ({ code: 0, out }) });
  const e = await thrown(at.run);
  assert.match(e.message, /^Already set in this Vercel project: BETTER_AUTH_SECRET\. .*Nothing was made on GitHub\.$/);
  assert.deepEqual([opens, at.said, at.ran.length, at.asked.length], [[], [], 1, 0]);
});

test("told to replace, it writes over each one", async () => {
  const at = begin({ replace: true }, { vercel: (args) => ({ code: 0, out: args[1] === "ls" ? NAMES.join("\n") : "" }) });
  await at.press();
  assert.deepEqual((await at.run).wrote, NAMES.slice(0, 4));
  for (const { args } of at.ran.slice(1)) assert.equal(args.at(-1), "--force");
});

test("with no Vercel, GitHub is never opened", async () => {
  const gone = async (): Promise<never> => {
    throw Object.assign(new Error("spawn vercel ENOENT made-up-client-secret"), { code: "ENOENT" });
  };
  for (const [vercel, words] of [[gone, /it could not be started/], [() => ({ code: 1, out: "made-up-client-secret" }), /exit code 1/], [() => ({ code: null }), /could not be started/]] as const)
    for (const replace of [false, true]) {
      const opens: string[] = [];
      const at = begin({ replace, open: (url) => opens.push(url) }, { vercel });
      const e = await thrown(at.run);
      assert.match(e.message, words);
      assert.match(e.message, /Nothing was made on GitHub/);
      assert.deepEqual([opens, at.asked], [[], []]);
      at.clean(e);
    }
});

test("Vercel failing partway: the rest are still tried, and the error names each, with its fix", async () => {
  const bad = ["LINES_GITHUB_CLIENT_SECRET", "BETTER_AUTH_SECRET"];
  const at = begin({ org: "acme" }, {
    vercel: (args, stdin) => {
      if (args[2] === bad[0]) return { code: 7, out: stdin ?? "" };
      if (args[2] === bad[1]) throw new Error(`could not add ${stdin}`);
      return { code: 0, out: "" };
    },
  });
  const { status, text } = await at.press();
  const e = await thrown(at.run);
  assert.deepEqual([e.missed, e.wrote], [bad, NAMES.filter((n) => !bad.includes(n))]);
  assert.equal(at.ran.length, 6);
  for (const words of ["LINES_GITHUB_CLIENT_SECRET (exit code 7)", "BETTER_AUTH_SECRET (it could not be started)", "Vercel saved LINES_GITHUB_CLIENT_ID, BETTER_AUTH_URL, LINES_ADMINS", "https://github.com/organizations/acme/settings/apps/lines-for-ada", "Make a new client secret"]) assert.ok(e.message.includes(words), words);
  assert.equal(status, 500);
  assert.ok(text.includes("exit code 7"));
  at.clean(e);
  await at.closed();
});

test("Vercel taking none says so, and how to make every key again", async () => {
  const at = begin({}, { vercel: (args) => ({ code: args[1] === "ls" ? 0 : 1 }) });
  await at.press();
  const e = await thrown(at.run);
  assert.deepEqual([e.wrote, e.missed], [[], NAMES]);
  for (const words of ["Vercel saved none of the keys", "new client secret"]) assert.ok(e.message.includes(words), words);
  at.clean(e);
  await at.closed();
});

/** One request by hand, since fetch will not send another name for this computer. */
const as = async (url: string, host: string) =>
  new Promise<number>((done, fail) => {
    request(url, { headers: { host }, agent: false }, (res) => (res.resume(), done(res.statusCode ?? 0))).on("error", fail).end();
  });

test("only this computer's own names are answered, and only on 127.0.0.1", async () => {
  const at = begin();
  const url = await at.opened;
  const { port } = new URL(url);
  const { state } = await at.ask();
  for (const host of ["evil.example", `evil.example:${port}`, "127.0.0.1", "localhost", "127.0.0.1:1", `127.0.0.1:${port}.evil.example`, `[::1]:${port}`])
    for (const path of ["", `made?code=abc&state=${state}`]) assert.equal(await as(`${url}${path}`, host), 403, host);
  assert.equal(at.asked.length, 0);
  assert.equal(await as(url, `localhost:${port}`), 200);
  // Nothing else on the machine's network can reach it: another of its addresses finds nothing there.
  await assert.rejects(fetch(`http://127.0.0.2:${port}/`, { signal: AbortSignal.timeout(2_000) }));
  await at.press();
  await at.run;
});

test("near an hour on, a code is too late to use", async () => {
  let now = 1_000;
  const at = begin({ now: () => now });
  const { state } = await at.ask();
  now += 55 * 60_000;
  const { status, text } = await at.look(`/made?code=abc&state=${state}`);
  const e = await thrown(at.run);
  assert.equal(status, 500);
  assert.match(e.message, /hour GitHub gives was nearly up/);
  assert.ok(text.includes("No key was saved"));
  assert.equal(at.asked.length, 0);
  await at.closed();
});

test("a minute before that, it still works", async () => {
  let now = 1_000;
  const at = begin({ now: () => now });
  const { state } = await at.ask();
  now += 54 * 60_000;
  assert.equal((await at.look(`/made?code=abc&state=${state}`)).status, 200);
  await at.run;
});

test("left alone near an hour, it stops by itself", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let now = 1_000;
  const at = begin({ now: () => now });
  await at.ask();
  t.mock.timers.tick(60_000);
  now += 55 * 60_000;
  t.mock.timers.tick(60_000);
  assert.match((await thrown(at.run)).message, /nearly up/);
  await at.closed();
});

test("the time running out while keys are saved stops there, and says which landed", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let now = 1_000;
  const gate = Promise.withResolvers<{ code: number }>();
  const at = begin({ now: () => now }, { vercel: (args) => (args[2] === "LINES_GITHUB_CLIENT_SECRET" ? gate.promise : { code: 0 }) });
  const pressed = at.press().catch(() => null);
  while (at.ran.length < 3) await new Promise((r) => setTimeout(r, 5));
  now += 55 * 60_000;
  t.mock.timers.tick(60_000);
  const e = await thrown(at.run);
  assert.deepEqual(e.wrote, NAMES.slice(0, 1));
  assert.deepEqual(e.missed, NAMES.slice(1));
  gate.resolve({ code: 0 });
  await pressed;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(at.ran.length, 3, "a key was written after it stopped");
  at.clean(e);
  await at.closed();
});

test("the time running out while GitHub answers saves nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let now = 1_000;
  const gate = Promise.withResolvers<Response>();
  const at = begin({ now: () => now }, { github: () => gate.promise });
  const pressed = at.press().catch(() => null);
  while (at.asked.length === 0) await new Promise((r) => setTimeout(r, 5));
  now += 55 * 60_000;
  t.mock.timers.tick(60_000);
  assert.match((await thrown(at.run)).message, /No key was saved/);
  gate.resolve(json(APP));
  await pressed;
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([at.ran.length, at.said.length], [1, 1]);
  await at.closed();
});

test("no timer is left when it ends, well or badly", async (t) => {
  const made = t.mock.method(globalThis, "setInterval");
  const cleared = t.mock.method(globalThis, "clearInterval");
  for (const github of [() => json(APP), () => json({}, 500)]) {
    const at = begin({}, { github });
    await at.press();
    await at.run.catch(() => {});
  }
  const timers = made.mock.calls.map((c) => c.result);
  assert.equal(timers.length, 2);
  for (const timer of timers) assert.ok(cleared.mock.calls.some((c) => c.arguments[0] === timer));
});

test("an address that is not plain https is refused before anything runs", async () => {
  for (const address of ["http://lines.example.com", "https://lines.example.com/app", "https://ada:pw@lines.example.com", "https://ada@lines.example.com", "https://lines.example.com?x=1", "https://lines.example.com/#x", "lines.example.com", "", "javascript:alert(1)", " https://lines.example.com", 'https://lines.example.com/"><script>']) {
    const at = begin({ address });
    const e = await thrown(at.run);
    assert.match(e.message, /The address must be https/, address);
    assert.ok(!e.message.includes("pw"));
    assert.deepEqual(at.ran, []);
  }
  const at = begin({ address: `${ADDRESS}/` });
  assert.equal((await at.ask()).manifest.url, ADDRESS);
  await at.press();
  await at.run;
});

test("an owner, an organization, or a way to save that is not one is refused before anything runs", async () => {
  const bad: Partial<SetUp>[] = [{ owner: '"><script>alert(1)</script>' }, { owner: "" }, { owner: "a b" }, { owner: "a".repeat(40) }, { org: "../x" }, { org: "" }, { via: "push" as "pr" }];
  for (const over of bad) {
    const at = begin(over);
    await thrown(at.run);
    assert.deepEqual(at.ran, []);
  }
});

test("nothing put in a page can add to it", () => {
  const nasty = `"><script>alert('x')</script>&`;
  const manifest = manifestFor({ origin: nasty, owner: nasty, port: 1 });
  for (const html of [askPage(manifest, nasty), madePage(nasty, nasty), saidPage(nasty, nasty)]) {
    assert.ok(!html.includes("<script"));
    assert.ok(!html.includes(nasty));
    assert.ok(html.includes("&quot;&gt;&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;&amp;"));
  }
  assert.ok(!/name="manifest" value="[^"]*[<>']/.test(askPage(manifest, nasty)));
});

test("an address with a mark HTML reads is kept whole in the manifest", async () => {
  const at = begin({ address: "https://it's.example.com" });
  assert.equal((await at.ask()).manifest.url, "https://it's.example.com");
  await at.press();
  await at.run;
});

test("a browser that will not open ends nothing", async () => {
  for (const fails of [() => { throw new Error("no browser"); }, () => Promise.reject(new Error("no browser"))]) {
    const at = begin({ open: fails });
    assert.equal((await at.press()).status, 200);
    await at.run;
  }
});

test("a port that is taken is said, and the port asked for is the one used", async () => {
  const other = createServer();
  await new Promise<void>((done) => other.listen(0, "127.0.0.1", done));
  const { port } = other.address() as AddressInfo;
  const refused = begin({ port });
  assert.match((await thrown(refused.run)).message, /could not be started/);
  await new Promise((done) => other.close(done));
  const at = begin({ port });
  assert.equal(await at.opened, `http://127.0.0.1:${port}/`);
  await at.press();
  await at.run;
});

test("an error Lines did not expect drops its words", async () => {
  let lines = 0;
  const at = begin({ say: () => { if (++lines > 1) throw new Error("made-up-client-secret"); } });
  const { status } = await at.press();
  const e = await thrown(at.run);
  assert.equal(status, 500);
  assert.match(e.message, /did not expect/);
  at.clean(e);
  await at.closed();
});

test("a real command runs, gives its exit code, and is heard only when it was given nothing", async () => {
  const { code, out } = await runCommand("node", ["--version"]);
  assert.deepEqual([code, out?.trim()], [0, process.version]);
  // Node runs what is on its input, so the key got there, and what it printed did not come back.
  assert.deepEqual(await runCommand("node", ["-"], "console.log('made-up-client-secret'); console.error('made-up-client-secret');\nprocess.exit(7);"), { code: 7 });
  const missing = await runCommand("no-such-command-here", ["x"]).catch(() => ({ code: null }));
  assert.notEqual(missing.code, 0);
});

test("a real command with a word a shell could read is refused, and runs nothing", async () => {
  for (const word of ["a&b", "a b", 'a"b', "a|b", "%PATH%", "$(x)", "a;b", "", "a\nb", "../x"]) {
    await assert.rejects(runCommand("node", ["--version", word]), /not plain/, word);
    await assert.rejects(runCommand(word, []), /not plain/, word);
  }
});

test("the set up never writes to the screen or a file itself", () => {
  for (const file of ["setup.ts", "page.ts"]) assert.ok(!/console\.|process\.std|node:fs/.test(readFileSync(new URL(file, import.meta.url), "utf8")), file);
});
