// The pages, built for a browser check. Vite builds one at a time in a project, and the checks run side by side, so a build that
// finds another running waits for it and tries again.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const BENCH = fileURLToPath(new URL("..", import.meta.url));

/** Runs a build, waiting out another in the same project. Throws, with its output, when it fails for any other reason. */
export function build(command: string): void {
  for (let tries = 0; ; tries++) {
    const r = spawnSync(command, { cwd: BENCH, shell: true, encoding: "utf8" });
    if (r.status === 0) return;
    const said = `${r.stdout}${r.stderr}`;
    if (!/Found another Vite build process/.test(said) || tries >= 90) throw new Error(said);
    spawnSync(process.execPath, ["-e", "setTimeout(() => {}, 2000)"]);
  }
}
