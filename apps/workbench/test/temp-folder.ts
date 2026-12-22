// A temp folder for a check's own files, and its removal, so whoever runs the checks is not left with a folder from each run.
// It goes when the file's checks are done. What a check that broke off left behind goes when the process ends.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** What still goes when this process ends: whole paths handed in here, never a name's pattern, and never the folder they stand in. */
const left = new Set<string>();
process.on("exit", () => {
  for (const path of left) dropFolder(path);
});

/** Removes one folder now. One that Windows still holds a file in fails nothing: it is tried once more when the process ends. */
export function dropFolder(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true });
    left.delete(path);
  } catch {
    // Left where it is.
  }
}

/** Removes a folder when this process ends, after a failure too. */
export function dropAtEnd(path: string): void {
  left.add(path);
}

/** A new folder in the machine's temp folder, its name starting so, which goes when this process ends if it has not gone before. */
export function tempFolder(start: string): string {
  const path = mkdtempSync(join(tmpdir(), start));
  dropAtEnd(path);
  return path;
}
