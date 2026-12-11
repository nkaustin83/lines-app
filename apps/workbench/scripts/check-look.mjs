// Lines' own check of its look, as the base's README asks: "Check the file in your own checks with lookProblems."
// 1. The base's check: lookProblems finds nothing, and lookSet takes it.
// 2. Lines' rule: no text or status color in Lines' look reads fainter against its ground than vanilla's same pair,
//    by the WCAG contrast ratio, in light and in dark. WX checks contrast only for its own looks.
//
//   node scripts/check-look.mjs
// The base's tokens are TypeScript that imports JSON, so Vite loads them, with no plugins and no server.
import { readFileSync } from "node:fs";
import { createServer } from "vite";

const own = JSON.parse(readFileSync(new URL("../src/looks/lines-geist.json", import.meta.url), "utf8"));

const vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true, hmr: false }, appType: "custom" });
let failed = false;
try {
  const { lookProblems, lookSet, looks } = await vite.ssrLoadModule("/wxbase/packages/tokens/src/index.ts");

  const problems = lookProblems(own);
  for (const p of problems) console.error(`The base's check: ${p}`);
  if (problems.length === 0) lookSet([own]);
  failed ||= problems.length > 0;

  const vanilla = looks.find((t) => t.id === "vanilla");
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const grounds = ["bg", "bg2", "surface"];
  const pairs = [
    ...["text", "text2", "text3"].flatMap((ink) => grounds.map((g) => [ink, g])),
    ...["attn", "attnDot", "yours", "good", "bad", "info", "mark"].flatMap((ink) => ["bg", "surface"].map((g) => [ink, g])),
    ["onAccent", "accent"],
    ["railText", "railBg"],
    ["railText2", "railBg"],
  ];
  let count = 0;
  for (const mode of ["light", "dark"]) {
    for (const [ink, ground] of pairs) {
      const mine = ratio(own[mode][ink], own[mode][ground]);
      const base = ratio(vanilla[mode][ink], vanilla[mode][ground]);
      count++;
      if (mine + 1e-9 < base) {
        failed = true;
        console.error(`${mode}: ${ink} on ${ground} is ${mine.toFixed(2)}:1 in Lines' look, fainter than vanilla's ${base.toFixed(2)}:1.`);
      }
    }
  }
  if (!failed) console.log(`Lines' look passes the base's check, and none of its ${count} pairs is fainter than vanilla's.`);
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
