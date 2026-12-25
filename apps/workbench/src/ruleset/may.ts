// What a person may press in Rules: one question, which the door answers, asked by every press that does something. A press the server would
// refuse from them is not drawn, so nothing is offered that they may not do. It guards nothing: the server refuses by itself, as before, in
// server/hosted.ts, server/race.ts, and server/drafts.ts, and may.test.ts holds this to what it refuses.
import type { Change, RulesetItem } from "./ruleset.ts";

/** Who looks at Rules: this Lines' owner, one of its admins, one of its members, or anyone else. */
export type Standing = "owner" | "admin" | "member" | "visitor";
/** What a press does. `race` opens a rule's race, to read; `run` prices and starts one. Undo and the like are a Change. */
export type Press = Change | "new" | "write" | "copy" | "send" | "convert" | "label" | "race" | "run" | "sign" | "missed" | "where";
/**
 * Whether this person may make a press, on this rule. It also says who a sentence speaks to. What only the owner may do is said to the owner as
 * "you", and to anyone else as "the owner": `mine` is may("sign"), handed to whatever writes the sentence.
 */
export type May = (press: Press, item?: Pick<RulesetItem, "key" | "state" | "rule">) => boolean;

/** A draft on this device alone: not one in the repo, nor one that another person sent. */
const here = (item: Parameters<May>[1]): boolean => item?.state === "draft" && !/^(rule|sent):/.test(item.key);

type Given = {
  standing: Standing;
  /** What this page has a way to do at all: a server that labels and races, an owner to send to. */
  can: { label?: boolean; race?: boolean; where?: boolean; send?: boolean };
  /** Whether a race of a rule is known of, so one who may only read it is offered no empty panel. */
  raced?: (rule: string) => boolean;
};

export const mayOf = ({ standing, can, raced = () => false }: Given): May => {
  const owner = standing === "owner";
  const admin = owner || standing === "admin";
  const letIn = admin || standing === "member";
  return (press, item) => {
    switch (press) {
      // On their own device. Nothing of it reaches the repo.
      case "new":
      case "write":
      case "copy":
        return letIn;
      case "send":
        return letIn && !owner && can.send === true && here(item);
      case "label":
        return admin && can.label === true;
      case "run":
        return admin && can.race === true;
      case "race":
        return can.race === true && (admin || (letIn && item !== undefined && raced(item.rule.id)));
      case "where":
        return owner && can.where === true;
      // A person's own draft is theirs to delete. Anything in the repo is the owner's.
      case "delete":
        return owner || (letIn && here(item));
      // A yes, or what is read of one.
      case "convert":
      case "sign":
      case "missed":
      case "off":
      case "on":
      case "reopen":
      case "undo":
        return owner;
    }
  };
};
