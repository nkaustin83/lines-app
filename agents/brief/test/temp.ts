// A folder of this process's own in the machine's temp folder, which goes when the process ends, after a test that failed as after one
// that passed, so running the tests leaves nothing behind on your machine. A process that is killed, or stopped by Ctrl+C where nothing
// listens for it, runs no last step, so its folder stays.
import { mkdtempSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const made: { dir: string; keep: boolean }[] = [];
// At the process's end, not after the last test, so a server or a database closed last has let go of its files.
process.on("exit", () => {
  for (const { dir, keep } of made) {
    try {
      if (keep) rmdirSync(dir);
      else rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Windows may still hold a file in it, after three more tries inside a second. Then it stays, and nothing fails for it.
    }
  }
});

/**
 * Only the very path mkdtemp gave back is ever removed: never a name's pattern, and never the folder it stands in. `keep` is for a
 * folder a person may look in afterwards: whatever is in it stays, and it goes only if it is empty.
 */
export function tempFolder(prefix: string, { keep = false } = {}): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push({ dir, keep });
  return dir;
}
