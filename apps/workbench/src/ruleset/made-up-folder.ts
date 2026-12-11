// A made-up folder in memory, with the same doors as the browser's, for the tests. Nothing here touches a disk.
import { type Rule, wordsFingerprint } from "@eve-lines/shapes";

import type { Dir, FileAt } from "./folder.ts";

/** rules/yeses.json with the yes each accepted rule needs. */
export async function yesesFor(...rules: string[]): Promise<Record<string, string>> {
  const all = rules.map((r) => JSON.parse(r) as Rule).filter((r) => r.acceptedBy !== null);
  const yeses = await Promise.all(all.map(async (r) => ({ kind: "accept", rule: r.id, by: r.acceptedBy, at: r.acceptedAt, words: await wordsFingerprint(r) })));
  return { "rules/yeses.json": JSON.stringify({ kind: "lines-yeses", version: 1, yeses }) };
}

const lost = () => Object.assign(new Error("not there"), { name: "NotFoundError" });

export function madeUpFolder(files: Record<string, string>, how: { refuses?: (path: string) => boolean } = {}): { dir: Dir; files: Record<string, string>; writes: string[]; made: string[] } {
  const writes: string[] = [];
  // Every folder or file asked to be made if it is not there, which is a write too.
  const made: string[] = [];
  const at = (here: string): Dir => ({
    kind: "directory",
    async getDirectoryHandle(name, opt) {
      const path = `${here}${name}/`;
      if (opt?.create) made.push(path);
      if (!opt?.create && !Object.keys(files).some((f) => f.startsWith(path))) throw lost();
      return at(path);
    },
    async getFileHandle(name, opt): Promise<FileAt> {
      const path = `${here}${name}`;
      if (opt?.create) made.push(path);
      if (!opt?.create && files[path] === undefined) throw lost();
      return {
        kind: "file",
        getFile: async () => ({ text: async () => files[path] ?? "" }),
        async createWritable() {
          if (how.refuses?.(path)) throw Object.assign(new Error("the folder said no"), { name: "NotAllowedError" });
          let next = "";
          return { write: async (t) => void (next += t), close: async () => void ((files[path] = next), writes.push(path)) };
        },
      };
    },
    async removeEntry(name, opt) {
      const path = `${here}${name}`;
      const inside = Object.keys(files).filter((f) => f === path || f.startsWith(`${path}/`));
      if (!inside.length) throw lost();
      if (how.refuses?.(path)) throw Object.assign(new Error("the folder said no"), { name: "NotAllowedError" });
      if (inside.some((f) => f !== path) && !opt?.recursive) throw Object.assign(new Error("not empty"), { name: "InvalidModificationError" });
      for (const f of inside) delete files[f];
    },
    async *entries() {
      const seen = new Set<string>();
      for (const f of Object.keys(files)) {
        if (!f.startsWith(here)) continue;
        const [name, ...more] = f.slice(here.length).split("/");
        if (!name || seen.has(name)) continue;
        seen.add(name);
        yield [name, { kind: more.length ? "directory" : "file" }];
      }
    },
  });
  return { dir: at(""), files, writes, made };
}
