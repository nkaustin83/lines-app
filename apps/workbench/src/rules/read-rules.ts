// Rules, read only. Each rules/<folder>/rule.json, read as the page is built, through rule.json's own parser in
// packages/shapes, never the engine's code. Planning's word, passed on by Nate, Dec 9: "Read only rules/*/rule.json, as
// the page is built, through the package's parser. A rule that fails shows its problem in words." Nothing else in
// rules/ is read: later files, like lines.json, wait for their own frozen shape.
import type { Rule } from "@eve-lines/shapes";

import { parseRuleDraft } from "../drafts/rule-draft.ts";

/** One rule file as read: its folder and path, and the rule, or its problem in plain words. */
export type ReadRule = { folder: string; file: string } & ({ rule: Rule } | { problem: string });

const RULE_FILE = /(?:^|\/)rules\/([^/]+)\/rule\.json$/;

/**
 * Reads the rule files, each by its path and its text, in its folder's order. A path that is not rules/<folder>/rule.json
 * is not read. A file that is not JSON, does not fit the shape, or names an id that is not its folder's says why.
 */
export function readRules(files: Readonly<Record<string, string>>): ReadRule[] {
  const out: ReadRule[] = [];
  for (const [path, text] of Object.entries(files)) {
    const folder = RULE_FILE.exec(path.replaceAll("\\", "/"))?.[1];
    if (!folder) continue;
    const file = `rules/${folder}/rule.json`;
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      out.push({ folder, file, problem: "It is not JSON that can be read." });
      continue;
    }
    const got = parseRuleDraft(json);
    if ("problem" in got) out.push({ folder, file, problem: `It does not fit rule.json's shape: ${got.problem}.` });
    else if (got.value.id !== folder) out.push({ folder, file, problem: `Its id, ${got.value.id}, is not its folder's name, ${folder}.` });
    else out.push({ folder, file, rule: got.value });
  }
  return out.sort((a, b) => (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0));
}
