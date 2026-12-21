#!/usr/bin/env node
// Copies the circuits from the workbench, byte for byte, so the race in the terminal is driven on the web's own tracks. test/copied.test.ts fails when one differs: run this, and never edit a file in src/copied by hand.
//   node packages/watch/copy.mjs
import { copyFileSync } from "node:fs";

export const COPIED = ["lap-tracks.json", "lap-tracks.ts"];
export const FROM = new URL("../../apps/workbench/src/ruleset/", import.meta.url);
export const TO = new URL("./src/copied/", import.meta.url);

if (import.meta.main) {
  for (const name of COPIED) copyFileSync(new URL(name, FROM), new URL(name, TO));
  console.log(`Copied: ${COPIED.join(", ")}.`);
}
