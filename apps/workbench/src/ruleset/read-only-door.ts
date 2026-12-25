// Rules for a visitor: the rules as the page was built, to read. It holds no way to write: no folder, no draft, no Convert,
// no Undo, Off, On, or Delete, and no code that could. A press that reached it all the same is refused in words.
import type { Converted } from "./convert.ts";
import { leftIn } from "./left.ts";
import { type Read, rulesOf } from "./read.ts";
import type { RulesDoor } from "./rules-door.ts";

const ONLY_READS: Converted = { outcome: "refused", why: "This page only reads. Nothing changed." };

type Given = { built: Read; owner: string; store: Pick<Storage, "getItem" | "setItem">; person: string; /** Where an admin signs in, for a page on the web. It is here and at the rail's foot, which a phone and a hidden rail put out of sight. */ signIn?: () => void };
export function readOnlyDoor({ built, owner, store, person, signIn }: Given): RulesDoor {
  // A rule no one has accepted is Nate's own business, so a visitor is not shown one.
  const items = rulesOf(built, owner).filter((i) => i.state !== "draft" && i.state !== "gone");
  const ids = new Set(items.map((i) => i.rule.id));
  const now = { items, lists: built.lists, briefOf: built.briefOf ?? null, problems: [], folder: signIn ? { says: "You can read these rules here. Only this Lines' owner can change one.", press: "Sign in" } : null };
  return {
    now: () => now,
    listen: () => () => {},
    readOnly: true,
    may: () => false,
    start: () => "",
    edit: (key) => key,
    save: () => {},
    remove: () => {},
    add: () => {},
    convert: async () => ONLY_READS,
    change: async () => ONLY_READS,
    openFolder: async () => signIn?.(),
    left: leftIn(store, `wx.lines.rules-left.${person}`),
    viewKey: `wx.lines.rules-view.${person}`,
    // No yeses: a visitor's page gets no trail and finds no rule by its signer, so it holds nothing it did not hold before Part 4.
    rulesNow: () => ({ readAt: null, items, brief: built.briefOf ?? null, yeses: [], rules: built.rules.filter((r) => ids.has(r.folder)) }),
    refresh: async () => {},
    draftsElsewhere: () => {},
  };
}
