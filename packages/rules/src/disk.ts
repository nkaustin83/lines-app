// A ruleset on this machine's disk, for the command line.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { briefListOf } from "./brief.ts";
import { GENERATED, OWNER, type Files } from "./files.ts";
import { isRulesetFile, Moved, onlyRuleset, RepoError, type Repo } from "./repo.ts";

function readAll(root: string): Files {
  const files: Record<string, string> = {};
  const keep = (path: string) => {
    if (isRulesetFile(path) && existsSync(join(root, path))) files[path] = readFileSync(join(root, path), "utf8");
  };
  keep(OWNER);
  keep(GENERATED);
  if (existsSync(join(root, "rules"))) {
    for (const e of readdirSync(join(root, "rules"), { recursive: true, withFileTypes: true })) {
      if (e.isFile()) keep(relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"));
    }
  }
  return files;
}

const markOf = (files: Files) => createHash("sha256").update(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)))).digest("hex");

/** Writes through a file beside it, so a stop halfway never leaves half a file. */
function writeWhole(root: string, path: string, text: string) {
  const at = join(root, path);
  try {
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(`${at}.new`, text);
    renameSync(`${at}.new`, at);
  } catch (error) {
    rmSync(`${at}.new`, { force: true });
    throw new RepoError(`${path} could not be written (${(error as NodeJS.ErrnoException).code ?? "unknown"}). It may be open somewhere else. Give your yes again once it can be.`);
  }
}

export function diskRepo(root: string): Repo {
  return {
    async read() {
      const files = readAll(root);
      return { files, at: markOf(files) };
    },
    async write(result, at) {
      onlyRuleset(Object.keys(result.files));
      if (markOf(readAll(root)) !== at) throw new Moved();
      // In order: the record of the yes comes first, so a stop halfway never loses it.
      for (const [path, text] of Object.entries(result.files)) if (text !== null) writeWhole(root, path, text);
      for (const [path, text] of Object.entries(result.files)) {
        if (text !== null) continue;
        rmSync(join(root, path), { force: true });
        // A folder left empty goes too, up to rules/ itself.
        for (let dir = dirname(path); dir.startsWith("rules/"); dir = dirname(dir)) {
          if (!existsSync(join(root, dir)) || readdirSync(join(root, dir)).length > 0) break;
          rmdirSync(join(root, dir));
        }
      }
      return { at: markOf(readAll(root)) };
    },
  };
}

/** What the build did to the Brief's list: whether it wrote it, the rules in it, and what the list in git ran, when that can be read. */
export interface BuildList {
  readonly wrote: boolean;
  readonly runs: readonly string[];
  readonly asked: readonly string[];
  readonly was: { readonly runs: readonly string[] } | null;
}

/**
 * The Brief's list, for the app's build, before anything else in it: written from the rules/ of the copy at `root` when it is not
 * current, so that no one has to remember it. It throws a RepoError that names the file, with nothing written, when rules/ is not there
 * or cannot be read: the build must stop then, and what is live stays as it is. It commits nothing.
 */
export async function listForBuild(root: string): Promise<BuildList> {
  const repo = diskRepo(root);
  const { files, at } = await repo.read();
  const list = await briefListOf(files);
  if (!list.ok) throw new RepoError(list.why);
  const old = /^export const briefRules: readonly string\[\] = (\[.*\]);$/m.exec(files[GENERATED] ?? "")?.[1];
  let was: BuildList["was"] = null;
  try {
    if (old !== undefined) was = { runs: JSON.parse(old) as string[] };
  } catch {
    // The list in git holds a conflict. It is written again whole, and what it ran is not known.
  }
  if (!list.current) await repo.write({ files: { [GENERATED]: list.source }, message: "The Brief's list of rules" }, at);
  return { wrote: !list.current, runs: list.runs, asked: list.asked, was };
}
