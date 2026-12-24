// What a browser may keep of the workbench: its built files for a year, and never a page, nor a "not found".
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { tempFolder } from "./temp.ts";

const here = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const work = tempFolder("lines-keep-");

const KEEP = "public, max-age=31536000, immutable";
const AS_VERCEL_SAYS = "public, max-age=0, must-revalidate";
const FONTS = ["/assets/geist-mono-variable-BoRIzn25.woff2", "/assets/geist-variable-CrgPqtmy.woff2"];
const page = (name: string) => `<link rel="icon" href="/brand/lines/favicon.svg"><link rel="stylesheet" href="/assets/${name}-Dqjt4217.css">${FONTS.map((f) => `<link rel="preload" href="${f}">`).join("")}<script type="module" src="/assets/${name}-_AaT-rsq.js"></script>`;
const PAGES = { "/": "index.html", "/admin": "admin.html", "/admin.html": "admin.html", "/setup.html": "setup.html" };
const NAMES = ["index", "admin", "setup"];
/** Every file the made-up build holds that is named by what is in it. */
const BUILT = [...FONTS, ...NAMES.flatMap((name) => [`/assets/${name}-Dqjt4217.css`, `/assets/${name}-_AaT-rsq.js`])];

type Route = { src?: string; dest?: string; headers?: Record<string, string>; continue?: boolean; handle?: string };
type Config = { version: number; routes: Route[]; schedules?: object };

/** What eve and then into-brief.mjs leave for Vercel, made up: eve's routes, the two pages' own before them, and the pages' files. */
function build(name: string, pages = true): string {
  const output = join(work, name);
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(output, path)), { recursive: true });
    writeFileSync(join(output, path), text);
  };
  const ours = [{ src: "^/$", dest: "/index.html" }, { src: "^/admin/?$", dest: "/admin.html" }];
  const eves = [{ handle: "filesystem" }, { src: "^\\/eve\\/v1\\/health\\/?$", dest: "/eve/v1/health" }, { src: "/(.*)", dest: "/__server" }];
  put("config.json", JSON.stringify({ version: 3, routes: [...(pages ? ours : []), ...eves], schedules: { "eve.morning-brief": { schedule: "0 8 * * 1-5" } } }));
  if (!pages) return output;
  for (const one of NAMES) put(`static/${one}.html`, page(one));
  for (const file of BUILT) put(`static${file}`, "made up");
  for (const file of ["brand/lines/favicon.svg", "third-party-notices.txt", "assets/plain.txt"]) put(`static/${file}`, "made up");
  return output;
}
const read = (output: string) => JSON.parse(readFileSync(join(output, "config.json"), "utf8")) as Config;
const keep = (output: string) => spawnSync(process.execPath, [here("scripts/keep-files.mjs"), output], { encoding: "utf8" });

/** Vercel, as its documentation says a config.json is read: the routes in order up to the files, headers gathered on the way. */
function asVercel(output: string) {
  return async (url: string, init: { method?: string } = {}) => {
    let path = new URL(url).pathname;
    let says = AS_VERCEL_SAYS;
    for (const route of read(output).routes) {
      if (route.handle !== undefined) break;
      if (!new RegExp(route.src!).test(path)) continue;
      says = route.headers?.["Cache-Control"] ?? says;
      path = route.dest ?? path;
      if (route.continue !== true) break;
    }
    const file = join(output, "static", path);
    const found = statSync(file, { throwIfNoEntry: false })?.isFile() === true;
    return new Response(found && init.method !== "HEAD" ? readFileSync(file, "utf8") : null, { status: found ? 200 : 404, headers: { "cache-control": says } });
  };
}
const said = async (output: string, path: string) => (await asVercel(output)(`https://app.example${path}`)).headers.get("cache-control");
const checkKept = async (send: unknown) => ((await import(new URL("../scripts/check-deploy.mjs", import.meta.url).href)) as { checkKept: (base: string, send: unknown) => Promise<{ ok: boolean; status: number; why: string }> }).checkKept("https://app.example", send);

test("the build hands Vercel a rule for each built file, and none that a page, a brand file, a door or a missing file meets", async () => {
  const output = build("pages");
  const before = read(output);
  const ran = keep(output);
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /^A browser may keep 8 of the workbench's built files for a year\.\nAsked for on every visit, since the build put no letters of its own in the name: plain\.txt\.\n$/);
  const config = read(output);
  const rules = config.routes.slice(0, BUILT.length);
  // Before eve's own routes and the pages', which are as they were, each in its order.
  assert.deepEqual({ ...config, routes: config.routes.slice(BUILT.length) }, before);
  assert.ok(rules.every((rule) => rule.src!.startsWith("^/assets/") && rule.src!.endsWith("$") && rule.continue === true && rule.dest === undefined));
  for (const file of BUILT) assert.equal(await said(output, file), KEEP, file);
  const others = [...Object.keys(PAGES), "/index.html", "/brand/lines/favicon.svg", "/third-party-notices.txt", "/eve/v1/health", "/eve/v1/lines/who", "/assets/", "/assets/plain.txt", "/assets/admin-AAAAAAAA.js", `${BUILT[0]}/more`, `/eve${BUILT[0]}`, BUILT[0]!.replace(".", "x")];
  for (const path of others) assert.equal(await said(output, path), AS_VERCEL_SAYS, path);
  // And each page is still served from its own file.
  for (const [path, file] of Object.entries(PAGES)) assert.equal(await (await asVercel(output)(`https://app.example${path}`)).text(), page(file.replace(".html", "")), path);
});

test("the live check fails a deploy with no rule, and one that keeps a page or a file that is not there", async () => {
  const output = build("live");
  const today = await checkKept(asVercel(output));
  assert.equal(today.ok, false);
  for (const file of BUILT) assert.ok(today.why.includes(`${file} says "${AS_VERCEL_SAYS}"`), file);
  assert.equal(keep(output).status, 0);
  assert.deepEqual(await checkKept(asVercel(output)), { name: "Each page's built files are kept for a year, and the page is not", status: 200, ok: true, why: "" });
  const good = asVercel(output);
  const but = (paths: string[], says: string | null, status = 200, body?: string) => async (url: string, init: { method?: string }) => {
    const answer = await good(url, init);
    return paths.includes(new URL(url).pathname) ? new Response(body ?? (await answer.text()), { status, headers: says === null ? {} : { "cache-control": says } }) : answer;
  };
  for (const file of BUILT) for (const says of [AS_VERCEL_SAYS, "public, max-age=3600, immutable", "public, max-age=31536000", null]) assert.equal((await checkKept(but([file], says))).ok, false, `${file} ${says}`);
  for (const path of ["/", "/admin", "/setup.html"]) for (const says of [KEEP, "public, max-age=60", null]) assert.equal((await checkKept(but([path], says))).ok, false, `${path} ${says}`);
  assert.equal((await checkKept(but([BUILT[0]!], KEEP, 404))).ok, false, "a built file that is not there");
  assert.equal((await checkKept(but(["/assets/made-up-AAAAAAAA.js"], KEEP, 404))).ok, false, "a missing file, kept for a year");
  assert.equal((await checkKept(but(["/"], AS_VERCEL_SAYS, 200, "<p>eve's own page</p>"))).ok, false, "a page that names no built file proves nothing");
});

test("with no page of the workbench there, nothing changes, and with no build at all it stops in words", () => {
  const output = build("no-pages", false);
  const before = readFileSync(join(output, "config.json"), "utf8");
  const ran = keep(output);
  assert.deepEqual([ran.status, ran.stdout], [0, "No built file of the workbench is here for a browser to keep.\n"]);
  assert.equal(readFileSync(join(output, "config.json"), "utf8"), before);
  const none = keep(join(work, "nothing"));
  assert.equal(none.status, 1);
  assert.match(none.stderr, /^There is no build of the Brief at .*Run eve build first/);
});

test("the build runs it last, once the pages are in, and every file it finds is one the build named", () => {
  const { buildCommand } = JSON.parse(readFileSync(here("vercel.json"), "utf8")) as { buildCommand: string };
  assert.deepEqual(buildCommand.split(" && ").slice(-2), ["node ../../apps/workbench/scripts/into-brief.mjs", "node scripts/keep-files.mjs"]);
  // A file in public/ keeps its own name, whatever is in it, and geist-variable.woff2 ends in eight letters as a built one does.
  assert.equal(existsSync(here("../../apps/workbench/public/assets")), false, "a file there would be kept for a year under a name that never changes: put it in another folder");
  assert.doesNotMatch(readFileSync(here("../../apps/workbench/vite.config.ts"), "utf8"), /(asset|chunk|entry)FileNames|assetsDir/, "the build's own names are what a year rests on");
});
