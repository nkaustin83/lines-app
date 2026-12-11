// A ruleset in a folder the browser was given, for a workbench on the owner's own machine. Nothing here asks for the
// grant: the page does.
import { GENERATED, OWNER, type Files } from "./files.ts";
import { isRulesetFile, Moved, onlyRuleset, type Repo } from "./repo.ts";

/** What this uses of a file and a folder the browser gave. */
export interface FileHandle {
  readonly kind: string;
  getFile(): Promise<{ text(): Promise<string> }>;
  createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void> }>;
}
export interface DirHandle {
  readonly kind: string;
  getDirectoryHandle(name: string, how?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, how?: { create?: boolean }): Promise<FileHandle>;
  entries(): AsyncIterable<[string, { readonly kind: string }]>;
  removeEntry(name: string, how?: { recursive?: boolean }): Promise<void>;
}

const gone = (e: unknown) => e instanceof Error && (e.name === "NotFoundError" || e.name === "TypeMismatchError");

async function folderAt(dir: DirHandle, path: readonly string[], create = false): Promise<DirHandle> {
  let d = dir;
  for (const p of path) d = await d.getDirectoryHandle(p, { create });
  return d;
}

async function readAll(dir: DirHandle): Promise<Files> {
  const files: Record<string, string> = {};
  const keep = async (d: DirHandle, name: string, path: string) => {
    if (isRulesetFile(path)) files[path] = await (await (await d.getFileHandle(name)).getFile()).text();
  };
  const walk = async (d: DirHandle, at: string): Promise<void> => {
    for await (const [name, h] of d.entries()) {
      if (h.kind === "directory") await walk(await d.getDirectoryHandle(name), `${at}/${name}`);
      else await keep(d, name, `${at}/${name}`);
    }
  };
  // Only what is not there is passed over. Any other trouble is thrown, so it is never read as missing.
  const ifThere = async (what: () => Promise<void>) => {
    try {
      await what();
    } catch (e) {
      if (!gone(e)) throw e;
    }
  };
  for (const path of [OWNER, GENERATED]) {
    const parts = path.split("/");
    await ifThere(async () => keep(await folderAt(dir, parts.slice(0, -1)), parts.at(-1) as string, path));
  }
  await ifThere(async () => walk(await dir.getDirectoryHandle("rules"), "rules"));
  return files;
}

const markOf = (files: Files) => JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));

async function isEmpty(dir: DirHandle): Promise<boolean> {
  for await (const _ of dir.entries()) return false;
  return true;
}

/** Takes a file out, and each folder it leaves empty, up to rules/ itself. */
async function takeOut(dir: DirHandle, path: string): Promise<void> {
  const parts = path.split("/");
  try {
    await (await folderAt(dir, parts.slice(0, -1))).removeEntry(parts.at(-1) as string);
    for (let n = parts.length - 1; n > 1; n--) {
      if (!(await isEmpty(await folderAt(dir, parts.slice(0, n))))) return;
      await (await folderAt(dir, parts.slice(0, n - 1))).removeEntry(parts[n - 1] as string);
    }
  } catch (e) {
    if (!gone(e)) throw e;
  }
}

export function folderRepo(dir: DirHandle): Repo {
  return {
    async read() {
      const files = await readAll(dir);
      return { files, at: markOf(files) };
    },
    async write(result, at) {
      onlyRuleset(Object.keys(result.files));
      if (markOf(await readAll(dir)) !== at) throw new Moved();
      for (const [path, text] of Object.entries(result.files)) {
        if (text === null) continue;
        const parts = path.split("/");
        const d = await folderAt(dir, parts.slice(0, -1), true);
        const w = await (await d.getFileHandle(parts.at(-1) as string, { create: true })).createWritable();
        await w.write(text);
        await w.close();
      }
      for (const [path, text] of Object.entries(result.files)) if (text === null) await takeOut(dir, path);
      return { at: markOf(await readAll(dir)) };
    },
  };
}
