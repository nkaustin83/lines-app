// The rule surface's words, at 4.5 to 1 or more in light and dark, read from the CSS it ships and Lines' look. Planned
// to fail on the old colors: system colors, which the Canvas's shadow root kept light then, so the labels drew black on the
// dark frame.
import assert from "node:assert/strict";
import { test } from "node:test";

import look from "../looks/lines-geist.json" with { type: "json" };
import { contrastProblems, ratio } from "./contrast.ts";
import { RULE_SURFACE_CSS } from "./rule-surface-css.ts";

// The surface's styles before Dec 9, copied by script from git, so the check is shown to fail on them.
const OLD_CSS = "\n.rule-draft { display: grid; gap: 14px; padding: 16px; max-width: 46rem; font: 15px/1.45 system-ui, sans-serif; color: CanvasText; }\n.rule-draft label { display: grid; gap: 6px; font-size: 13px; }\n.rule-draft input[type=text], .rule-draft textarea, .rule-draft select { font: inherit; font-size: 16px; padding: 8px 10px; border: 1px solid color-mix(in srgb, CanvasText 25%, transparent); border-radius: 6px; background: Canvas; color: CanvasText; min-width: 0; }\n.rule-draft textarea { min-height: 4.5rem; resize: vertical; }\n.rule-draft fieldset { border: 1px solid color-mix(in srgb, CanvasText 15%, transparent); border-radius: 8px; padding: 10px 12px; display: grid; gap: 10px; margin: 0; min-width: 0; }\n.rule-draft legend { font-size: 13px; padding: 0 4px; }\n.rule-draft .option { display: grid; grid-template-columns: minmax(0, 12rem) minmax(0, 1fr) auto; gap: 8px; align-items: end; }\n.rule-draft .row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; }\n.rule-draft .row label { display: flex; gap: 6px; align-items: center; }\n.rule-draft button { font: inherit; font-size: 14px; padding: 6px 10px; border-radius: 6px; border: 1px solid color-mix(in srgb, CanvasText 25%, transparent); background: Canvas; color: CanvasText; }\n.rule-draft .note { margin: 0; font-size: 13px; opacity: 0.75; }\n@media (max-width: 560px) { .rule-draft .option { grid-template-columns: minmax(0, 1fr); } }\n";

test("the formula: black on white is 21 to 1, and a color on itself is 1", () => {
  assert.equal(ratio("#000000", "#FFFFFF").toFixed(1), "21.0");
  assert.equal(ratio("#18191A", "#18191A"), 1);
});

test("every text on the rule surface is 4.5 to 1 or more, in light and in dark", () => {
  assert.deepEqual(contrastProblems(RULE_SURFACE_CSS, look), []);
});

test("planted: the old colors fail, the labels and the note in dark", () => {
  const got = contrastProblems(OLD_CSS, look);
  assert.ok(got.some((p) => p.startsWith("dark: the labels and the legend")), got.join("\n"));
  assert.ok(got.some((p) => p.startsWith("dark: the note under the form")), got.join("\n"));
  assert.ok(got.every((p) => p.startsWith("dark:")), got.join("\n"));
});
