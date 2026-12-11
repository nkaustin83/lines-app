#!/usr/bin/env node
// Puts the workbench's two pages where the Brief's own Vercel deployment serves them, so there is one project and one address:
//   eve build && node ../../apps/workbench/scripts/into-brief.mjs
// On Vercel, eve build writes .vercel/output, and what is in its static folder is served before any of eve's own routes.
//   node apps/workbench/scripts/into-brief.mjs [the .vercel/output folder]
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { getBase } from "./get-base.mjs";

const bench = fileURLToPath(new URL("..", import.meta.url));
const output = resolve(process.argv[2] ?? join(bench, "..", "..", "agents", "brief", ".vercel", "output"));
const stop = (why) => {
  console.error(why);
  process.exit(1);
};

// It only adds to what eve made, and knows where a file of its own would be met first.
if (!existsSync(join(output, "config.json"))) stop(`There is no build of the Brief at ${output}. Run eve build first, on Vercel or with VERCEL=1.`);
const config = JSON.parse(readFileSync(join(output, "config.json"), "utf8"));
const { routes = [] } = config;
const files = routes.findIndex((r) => r.handle === "filesystem");
const catchAll = routes.findIndex((r) => typeof r.src === "string" && new RegExp(r.src).test("/admin.html") && r.dest && !r.continue);
if (files < 0 || (catchAll >= 0 && catchAll < files)) stop("eve's build no longer serves files before its own routes, so the workbench would never be met. Nothing was added.");

// The base's copy is not in git, so on Vercel it is fetched, at the commit the lock names.
try {
  if ((await getBase(bench, console.log)) === "nowhere") {
    console.log("No workbench page in this deployment: there is no copy of the base, and its lock does not say where one is. The Brief goes out as it is.");
    process.exit(0);
  }
} catch (e) {
  stop(e instanceof Error ? e.message : String(e));
}
const run = (command) => {
  const r = spawnSync(command, { cwd: bench, shell: true, stdio: "inherit" });
  if (r.status !== 0) stop(`${command} failed, with exit code ${r.status}.`);
};
// With what it is built with, whatever the machine says of production.
if (!existsSync(join(bench, "node_modules"))) run("pnpm install --frozen-lockfile --prod=false");
run("pnpm run build");

const dist = join(bench, "dist");
const to = join(output, "static");
const taken = readdirSync(dist).filter((n) => existsSync(join(to, n)));
if (taken.length) stop(`eve's build already has ${taken.join(", ")}, so the workbench would write over it. Nothing was added.`);
cpSync(dist, to, { recursive: true });
// eve has a page of its own at /, and whose would win is not said anywhere, so it is said here.
const OURS = [{ src: "^/$", dest: "/index.html" }, { src: "^/admin/?$", dest: "/admin.html" }];
writeFileSync(join(output, "config.json"), `${JSON.stringify({ ...config, routes: [...OURS, ...routes] }, null, 2)}\n`);
console.log(`The workbench's pages are in the Brief's deployment: ${readdirSync(dist).join(", ")}.`);
