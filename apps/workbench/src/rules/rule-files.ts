// The rule files, read as the page is built: rules/*/rule.json, the labels.json and lines.json beside one, and lists.json. Vite reads each one's text into
// the page, so the hosted page reads no file and calls nothing. vite.config.ts lets the dev server serve rules/.
// Only Vite runs this file. read-rules.ts holds the reading, where node can test it.
import { parseBriefOf } from "@eve-lines/shapes";

import type { Files } from "../ruleset/read.ts";
import { type ReadRule, readRules } from "./read-rules.ts";

/** When the page was built, or, in development, when its server started. vite.config.ts sets it. */
declare const __LINES_BUILT_AT__: string;

const files = import.meta.glob<string>("../../../../rules/*/rule.json", { eager: true, query: "?raw", import: "default" });
const beside = import.meta.glob<string>(["../../../../rules/*/labels.json", "../../../../rules/*/lines.json", "../../../../rules/lists.json", "../../../../rules/yeses.json", "../../../../rules/brief.json"], { eager: true, query: "?raw", import: "default" });

/** Every file of the ruleset, by its path from the repo's root. */
export const rulesetFiles: Files = Object.fromEntries(Object.entries({ ...files, ...beside }).map(([path, text]) => [path.slice(path.indexOf("rules/")), text]));

/** Whose issues these rules are for, as rules/brief.json names the project. */
export const project: string = (() => {
  try {
    return parseBriefOf(JSON.parse(rulesetFiles["rules/brief.json"] ?? "null")).project;
  } catch {
    return "";
  }
})();

export const builtAt: string = __LINES_BUILT_AT__;
export const rulesRead: { rules: ReadRule[]; readAt: string } = { rules: readRules(files), readAt: __LINES_BUILT_AT__ };
