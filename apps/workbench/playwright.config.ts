// The mount's kit of checks, its half for a page, by the base's 0.5.0 note. Playwright starts the workbench's own dev
// server, where the base's door for a planted failure is wired, and runs browser/kit.spec.ts against it, in the machine's
// own Chrome, as WX's own checks do, so no browser is downloaded.
// The port is LINES_KIT_PORT, which scripts/workbench-checks.mjs picks free, so two checkouts can run their checks at once.
import { freemem } from "node:os";
import { defineConfig, devices } from "@playwright/test";

import { CHROME } from "./test/chrome.ts";

const port = Number(process.env["LINES_KIT_PORT"] ?? 4331);

export default defineConfig({
  testDir: "browser",
  outputDir: "test-results/out",
  fullyParallel: true,
  // At most two at once, by Nate's pick of Dec 15, 2 A: the join queue runs on his laptop, and memory is shared. And one alone when less
  // than 12 GB is free at the start: on Dec 21 two took the machine from 10.0 GB free to 4.35 GB, and the run was stopped. Every check
  // runs either way.
  workers: freemem() < 12 * 1024 ** 3 ? 1 : 2,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/kit.json" }]],
  // A failed check keeps its trace, so a hang names its step: kept only on failure, and timed at no cost on hosted.spec.ts.
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: CHROME.channel, launchOptions: { args: CHROME.args } } }],
  webServer: {
    // Its own port, so a person's own dev server may run beside it: Vite refuses a second dev server without --bypass-lock.
    command: `pnpm exec vite --port ${port} --strictPort --bypass-lock`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
