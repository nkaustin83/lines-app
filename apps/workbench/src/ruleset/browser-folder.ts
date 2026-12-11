// The browser's folder grant: one press, then the folder is remembered, as the sheet's Save does it. Only on Nate's machine:
// main.tsx takes it only in development, and scripts/check-hosted.mjs fails a built page that holds it.
import type { Dir } from "./folder.ts";

type Granting = Dir & { queryPermission?(how: { mode: string }): Promise<string>; requestPermission?(how: { mode: string }): Promise<string> };
const HOW = { mode: "readwrite" };

export type FolderDoor = {
  /** The folder picked before, or null. */
  kept(): Promise<Dir | null>;
  /** Whether it may be read and written now, with no press. */
  open(dir: Dir): Promise<boolean>;
  /** Asks, in the browser's own box. It needs a press. */
  ask(dir: Dir): Promise<boolean>;
  /** Picks one, in the browser's own box. Null when the person closed it. It needs a press. */
  pick(): Promise<Dir | null>;
  keep(dir: Dir): Promise<void>;
  can: boolean;
};

const idb = <T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  new Promise((done, fail) => {
    const opening = indexedDB.open("lines-workbench", 1);
    opening.onupgradeneeded = () => void opening.result.createObjectStore("handles");
    opening.onerror = () => fail(opening.error);
    opening.onsuccess = () => {
      const r = use(opening.result.transaction("handles", mode).objectStore("handles"));
      r.onsuccess = () => done(r.result);
      r.onerror = () => fail(r.error);
    };
  });

export function browserFolder(): FolderDoor {
  const picker = (window as unknown as { showDirectoryPicker?: (how: { id: string; mode: string }) => Promise<Dir> }).showDirectoryPicker;
  return {
    can: typeof picker === "function",
    kept: () => idb("readonly", (s) => s.get("main") as IDBRequest<Dir | undefined>).then((d) => d ?? null, () => null),
    // A folder with no grant to ask about is one the browser keeps for the page itself.
    open: async (dir) => (await (dir as Granting).queryPermission?.(HOW)) !== "prompt" && (await (dir as Granting).queryPermission?.(HOW)) !== "denied",
    ask: async (dir) => ((await (dir as Granting).requestPermission?.(HOW)) ?? "granted") === "granted",
    async pick() {
      try {
        return (await picker?.call(window, { id: "lines-repo", mode: "readwrite" })) ?? null;
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return null;
        throw e;
      }
    },
    keep: (dir) => idb("readwrite", (s) => s.put(dir, "main")).then(() => undefined, () => undefined),
  };
}
