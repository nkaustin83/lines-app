// The mount's kit of checks against Lines' workbench, by the base's 0.5.0 note: a failure planted in each region says so
// in its own place, the rest keeps working, and Try again draws it fresh; and a value kept under an old key arrives under
// Lines' name. The surface is Rules, Lines' own Canvas place, at ?layout=canvas.
//
// The float opens from Rules too: a rule's id, read from rules/*/rule.json as the page was built, opens its float. Until Rules had a row, the float was reported as
// "Not run: no record yet", never as a pass.
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { mountKit } from "@wxbase/kit/browser";

const owner = JSON.parse(readFileSync(new URL("../../../config/owner.json", import.meta.url), "utf8")) as { github: string };

mountKit(test, expect, {
  url: (query) => `/${query ? `?${query}` : ""}`,
  app: "lines",
  person: owner.github,
  float: {
    query: "layout=canvas",
    open: async (page) => {
      const row = page.locator("[data-rule-row] [data-mention]").first();
      await expect(row, "Rules has a rule to open").toBeVisible();
      await row.click();
    },
  },
  surface: "layout=canvas",
});
