// Packs the eve extension the way npm would, and publishes nothing. The lane and the shapes it needs are copied into
// it, so it installs with nothing else of Lines.
//
//   node agents/brief/scripts/pack-mount.mjs <a folder to pack into> [--to-publish]
//
// mount/package.json stays private, so no one can publish it by mistake. --to-publish packs the one copy that is not, for
// npm publish, on Nate's typed word alone, by his answer on runs-mount: "You say when it publishes." It publishes nothing.
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const source = join(root, "agents/brief/mount");

const sources = (dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => join(dir, f)).filter((f) => f.endsWith(".ts"));

export function packMount(into, { toPublish = false } = {}) {
  const build = join(resolve(into), "build");
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  cpSync(source, build, { recursive: true, filter: (f) => !/node_modules|[\\/]dist([\\/]|$)/.test(relative(source, f)) });
  cpSync(join(root, "LICENSE"), join(build, "LICENSE"));
  if (toPublish) {
    const pack = JSON.parse(readFileSync(join(build, "package.json"), "utf8"));
    delete pack.private;
    writeFileSync(join(build, "package.json"), `${JSON.stringify(pack, null, 2)}\n`);
  }

  const lib = join(build, "extension/lib");
  for (const [from, name, leave] of [["packages/lane/src", "lane", "measure.ts"], ["packages/shapes/src", "shapes", "freeze.ts"]]) {
    cpSync(join(root, from), join(lib, name), { recursive: true, filter: (f) => !f.endsWith(leave) });
  }
  // A package name becomes a path inside, and a path drops its .ts, as eve's build wants.
  for (const file of sources(join(build, "extension"))) {
    const to = (name) => {
      const path = relative(dirname(file), join(lib, name, "index")).replace(/\\/g, "/");
      return path.startsWith(".") ? path : `./${path}`;
    };
    const text = readFileSync(file, "utf8")
      .replace(/"@eve-lines\/(lane|shapes)"/g, (_, name) => `"${to(name)}"`)
      .replace(/(from "\.{1,2}\/[^"]+)\.ts"/g, '$1"');
    writeFileSync(file, text);
  }

  const run = (command) => execSync(command, { cwd: build, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  run("pnpm install --ignore-workspace");
  run("pnpm exec tsc");
  run("pnpm exec eve extension build");
  run(`pnpm pack --pack-destination "${resolve(into)}"`);
  return join(resolve(into), readdirSync(into).find((f) => f.endsWith(".tgz")));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const into = process.argv[2];
  if (!into) {
    console.error("Say where to pack it: node agents/brief/scripts/pack-mount.mjs <a folder>");
    process.exitCode = 1;
  } else {
    mkdirSync(into, { recursive: true });
    console.log(`Packed, and nothing published: ${packMount(into, { toPublish: process.argv.includes("--to-publish") })}`);
  }
}
