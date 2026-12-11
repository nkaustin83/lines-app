// Where a ruleset is kept. Three adapters hold this shape: a disk, a browser's folder, and GitHub.
import { GENERATED, OWNER, type Files, type NewFiles } from "./files.ts";

export interface Repo {
  /** The ruleset's files, and a mark for how they are now. */
  read(): Promise<{ readonly files: Files; readonly at: string }>;
  /** Writes a yes's files, only when nothing moved since they were read at that mark. Throws `Moved` when something did. */
  write(result: { readonly files: NewFiles; readonly message: string }, at: string): Promise<{ readonly at: string; readonly url?: string }>;
}

/** Why a place could not be read or written, in plain words, fit to show. It never holds a token. */
export class RepoError extends Error {
  override readonly name: string = "RepoError";
  /** True only when the rules changed since they were read: read them again, and ask again. */
  readonly stale: boolean = false;
}

export class Moved extends RepoError {
  override readonly name = "Moved";
  override readonly stale = true;
  constructor() {
    super("The rules changed since you looked, so nothing was written. Look again, then give your yes.");
  }
}

/** Whether a path is one of a ruleset's files. Nothing outside these is ever read or written. */
export function isRulesetFile(path: string): boolean {
  if (path.split("/").some((p) => p === "" || p === "." || p === "..")) return false;
  return path === OWNER || path === GENERATED || /^rules\/[\w./-]+$/.test(path);
}

/** Refuses to write outside a ruleset, whatever asked. */
export function onlyRuleset(paths: readonly string[]): void {
  const bad = paths.find((p) => !isRulesetFile(p));
  if (bad !== undefined) throw new RepoError(`${bad} is not one of the ruleset's files, so nothing was written.`);
}
