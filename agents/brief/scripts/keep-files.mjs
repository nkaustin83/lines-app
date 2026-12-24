#!/usr/bin/env node
// Lets a browser keep the workbench's built files, so that a second visit asks for none of them again.
//   node scripts/keep-files.mjs [the .vercel/output folder]        vercel.json's buildCommand runs it last
//
// The build puts eight letters in each file's name that change with what is in it, admin-B07LLN-8.js, so what a browser holds under
// a name is never out of date. Each such file gets one rule in the config.json that Vercel reads. The pages get none: a browser asks
// for a page every time, so a new release is seen at once.
//
// Each file is named, and not the whole folder: a rule for the folder also holds for a file that is not there, and a browser would
// keep that "not found" for a year.
//
// https://vercel.com/docs/build-output-api/configuration: a route in config.json may "attach response headers to paths".
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const KEEP = "public, max-age=31536000, immutable";
/** A name with the build's own eight letters in it, before its ending. */
const NAMED = /^[\w.-]+-[\w-]{8}\.[a-z0-9]+$/;

/** Writes the rules, and gives back the files that have one and the files left as they were. */
export function keepFiles(output) {
  const at = join(output, "config.json");
  if (!existsSync(at)) throw new Error(`There is no build of the Brief at ${output}. Run eve build first, on Vercel or with VERCEL=1.`);
  const folder = join(output, "static", "assets");
  const files = existsSync(folder) ? readdirSync(folder).toSorted() : [];
  const kept = files.filter((file) => NAMED.test(file));
  if (kept.length > 0) {
    const config = JSON.parse(readFileSync(at, "utf8"));
    // First, so that each is met before the files are looked for. `continue` goes on to the file itself.
    const rules = kept.map((file) => ({ src: `^/assets/${file.replaceAll(".", "\\.")}$`, headers: { "Cache-Control": KEEP }, continue: true }));
    writeFileSync(at, `${JSON.stringify({ ...config, routes: [...rules, ...(config.routes ?? [])] }, null, 2)}\n`);
  }
  return { kept, left: files.filter((file) => !NAMED.test(file)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { kept, left } = keepFiles(resolve(process.argv[2] ?? fileURLToPath(new URL("../.vercel/output", import.meta.url))));
    console.log(kept.length > 0 ? `A browser may keep ${kept.length} of the workbench's built files for a year.` : "No built file of the workbench is here for a browser to keep.");
    if (left.length > 0) console.log(`Asked for on every visit, since the build put no letters of its own in the name: ${left.join(", ")}.`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  }
}
