#!/usr/bin/env node
// Nate's rule, Dec 10, 9:59 p.m.: "For anything needed of me with regards to design or workflow, I need an HTML with either the
// design + variants, a workflow to test, a model, or a diagram that visualizes." This makes the workbench's two, each one file
// that opens by itself, with nothing real in it and nothing asked of the web.
//   node scripts/review.mjs <the folder to put them in> [variants or flow, for one]
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const bench = fileURLToPath(new URL("..", import.meta.url));
const [, , to, only] = process.argv;
if (!to) {
  console.error("Say which folder to put them in.");
  process.exit(1);
}
mkdirSync(to, { recursive: true });
const PAGES = { variants: "workbench-sign-in-variants.html", flow: "workbench-flow.html" };
for (const [mode, name] of Object.entries(PAGES)) {
  if (only && mode !== only) continue;
  const dir = mkdtempSync(join(tmpdir(), "lines-review-"));
  const built = spawnSync(`pnpm exec vite build --mode ${mode} --outDir "${dir}" --emptyOutDir`, { cwd: bench, shell: true, encoding: "utf8" });
  if (built.status !== 0) {
    console.error(`${built.stdout}${built.stderr}`);
    process.exit(1);
  }
  let html = readFileSync(join(dir, "review", `${mode}.html`), "utf8");
  // Each script and sheet, put in the page. A function in place of the words, since they hold dollar signs.
  html = html.replace(/<script type="module"[^>]*src="[./]*\/?(assets\/[^"]+)"[^>]*><\/script>/g, (_, f) => `<!--script ${f}-->`);
  html = html.replace(/<link rel="stylesheet"[^>]*href="[./]*\/?(assets\/[^"]+)"[^>]*>/g, (_, f) => `<style>${readFileSync(join(dir, f), "utf8").replaceAll("</style", "<\\/style")}</style>`);
  const scripts = [...html.matchAll(/<!--script (.*?)-->/g)].map(([, f]) => readFileSync(join(dir, f), "utf8").replaceAll("</script", "<\\/script"));
  html = html.replace(/<!--script .*?-->/g, "").replace("</body>", () => `${scripts.map((s) => `<script type="module">${s}</script>`).join("")}</body>`);
  const left = [...html.matchAll(/(?:src|href)="(?:\.{0,2}\/)?assets\/[^"]+"/g)].map(([m]) => m);
  if (left.length || readdirSync(join(dir, "assets")).some((f) => !/\.(js|css|woff2|svg|ico)$/.test(f))) {
    console.error(`${mode} is not one file: ${left.join(", ")}`);
    process.exit(1);
  }
  writeFileSync(join(resolve(to), name), html);
  rmSync(dir, { recursive: true, force: true });
  console.log(`${join(resolve(to), name)}, ${(html.length / 1e6).toFixed(1)} MB`);
}
