// A folder of a test's own, in the machine's temp folder, which goes when the test's process ends, whether its tests passed or
// failed. Without this, every run leaves its folders behind.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const made: string[] = [];
// At the process's end, not after the last test, so a database a test closes last has let go of its files.
process.on("exit", () => {
  for (const dir of made) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows may still hold a file in it. Then it stays, and no test fails for it.
    }
  }
});

/** Only the very path mkdtemp gave back is ever removed: never a name's pattern, and never the folder it stands in. */
export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}
