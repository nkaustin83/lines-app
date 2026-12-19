// Where the rules are, and how a press is kept there. Rules reads and writes every place the same way, and knows nothing of
// which one it has:
//   - Nate's own checkout, which holds his answers: a press is saved as one of them, and the engine takes it in. folder.ts
//   - any other Lines folder, which holds rules/ alone: a press is the owner's yes, in rules/yeses.json, by packages/rules.
//   - the hosted workbench's repo on GitHub: the same yes, by the same package, on the server.
// Planning's word, Dec 10, 9:55 p.m.: "A folder is Lines' if it holds rules/", and "Nate's main checkout stays one such folder."
import type { Elsewhere } from "./elsewhere.ts";
import { type Ask, convert, giveYes, type Repo, type Result, saveDraft } from "@eve-lines/rules";
import { type Rule, wordsFingerprint } from "@eve-lines/shapes";

import type { ServerSplits } from "./convert-lap.ts";
import type { Answers, Files } from "./read.ts";
import type { LabelDoor, RaceDoor } from "./race.ts";
import type { Change, Labels, RuleState, Where as Runs } from "./ruleset.ts";

/** A rule a press is for: its id, whether its folder is there, and the words the owner's yes accepted, or its own. */
export type Pressed = { id: string; state: RuleState; words: string | null; rule: Rule };

/** A yes that waits in a pull request: whose, what it does, and where to merge it. The server's, server/pulls.ts. */
export type OpenPull = { readonly rule: string | null; readonly kind: string | null; readonly url: string };

/** Where a yes went, on GitHub: the commit, its page, and how, with what the server measured of its own work. Only a hosted place says. */
export type Went = { readonly at: string; readonly url: string | null; readonly via: "commit" | "pr"; readonly splits?: ServerSplits | undefined };
/** Where one commit's deploy is. `moved` is another build than the one running at the press: maybe a later commit's, which holds it too. */
export type DeployAt = "waits" | "live" | "moved" | "slow" | "unknown";

export type Place = {
  /** `behind` is each rule the running Lines does not hold yet, where that is known: live.ts. */
  read(): Promise<{ files: Files; answers: Answers | null; behind?: readonly string[] | null | undefined; /** The rules are kept in a repo that is not this Lines' own, so it runs none of them: elsewhere.ts. */ elsewhere?: Elsewhere | null; /** Lines' own pull requests still open, where a yes goes into one and GitHub said. */ pulls?: readonly OpenPull[] | undefined }>;
  /** Writes the rule and the owner's yes to it. Says what it did, once it is done. */
  convert(draft: { rule: Rule; labels: Labels }, at: string, went?: (w: Went) => void): Promise<string>;
  /** Keeps a press on record and does it. Says what it did, once it is done. */
  press(rule: Pressed, what: Change, at: string): Promise<string>;
  /** Where a rule runs, changed. It stays accepted, and its lines stay signed. Left out where it cannot be changed. */
  where?(id: string, to: Runs): Promise<string>;
  /** A yes here waits for something more, like a pull request, before it counts. So a draft stays until it does. */
  waits?(): boolean;
};

/** One of the bar's tags, and what it says of, for a person who points at it. */
export type BarTag = { words: string; about: string; tone?: "good" | "caution" };
/** Where the rules are: words to show, a button, and, where an admin is signed in, the slim bar at the top of Rules. */
export type Where = { says: string; press: string | null; bar?: readonly BarTag[] };

/** A place that is open from the start, with no folder to pick: the hosted workbench's repo. */
export type Host = { place: Place; line(trouble: string | null): Where; pressed(): Promise<void>; listen?(heard: () => void): void; race?: RaceDoor; labels?: LabelDoor; /** Which rules the running Lines does not hold yet, asked again: live.ts. */ behind?(): Promise<readonly string[] | null>; /** Where the deploy of one commit is, as last looked. A host that says has a fourth sector. */ deploy?(commit: string): DeployAt; /** The newest commit's rule is in the running build, so nothing is waited for any more. */ landed?(commit: string): void };

/** A press that was refused for a reason, in words fit to show as they are. Nothing changed. */
export class Refused extends Error {
  override readonly name = "Refused";
}

/** A press, as packages/rules takes it. An undo and a delete name the words the owner sees now, so one over words that moved is refused. */
export async function askOf({ id, rule }: Pressed, what: Change): Promise<Exclude<Ask, { kind: "sign" }>> {
  if (what === "undo" || what === "delete") return { kind: what, rule: id, words: await wordsFingerprint(rule) };
  return { kind: what, rule: id };
}

/** A rule's labels, as labels.json holds them: where it runs is said only for one that runs when asked. */
export const asLabels = (l: Labels) => ({ kind: "lines-rule-labels", version: 1, project: l.project, workflow: l.workflow, type: l.type, ...(l.runs ? { runs: l.runs } : {}), tags: l.tags });

/** What a press did, for a person. `saved` is where it went, in words. */
export const DID: Record<Change | "convert" | "sign" | Runs, (id: string, saved: string) => string> = {
  brief: (id, saved) => `${id} runs in the Brief, on new GitHub issues, and that is saved in ${saved}. It stays accepted.`,
  asked: (id, saved) => `${id} runs only when asked, and that is saved in ${saved}. It stays accepted.`,
  convert: (id, saved) => `${id} is in Rules, accepted, and saved in ${saved}.`,
  off: (id, saved) => `${id} is off, and that is saved in ${saved}.`,
  on: (id, saved) => `${id} is on, and that is saved in ${saved}.`,
  reopen: (id, saved) => `${id}'s file line is open again, and that is saved in ${saved}. Your Brief takes it when it is next deployed.`,
  undo: (id, saved) => `${id} is a draft again, and that is saved in ${saved}. Your yes and the undo are both on record.`,
  sign: (id, saved) => `${id}'s lines are signed, and that is saved in ${saved}.`,
  delete: (id, saved) => `${id} is deleted, and that is saved in ${saved}. Your yes and the Delete are both on record.`,
};

/** Any Lines folder that is not Nate's own checkout: every yes goes through packages/rules. */
export function ownPlace(repo: Repo, by: string): Place {
  const give = async (ask: (files: Files) => Promise<Result>): Promise<void> => {
    const { files, at } = await repo.read();
    const result = await ask(files);
    if (!result.ok) throw new Refused(result.why);
    try {
      await repo.write(result, at);
    } catch (e) {
      // Its own words say whether anything was written.
      if ((e as { stale?: unknown } | null)?.stale === true) throw new Refused("The rules changed since you looked. Look again, then press again.");
      throw e;
    }
  };
  return {
    read: async () => ({ files: (await repo.read()).files, answers: null }),
    async convert(draft, at) {
      await give((files) => convert(files, { rule: draft.rule, labels: asLabels(draft.labels) }, { by, at }));
      return DID.convert(draft.rule.id, "your Lines folder");
    },
    async press(rule, what, at) {
      const ask = await askOf(rule, what);
      await give((files) => giveYes(files, ask, { by, at }));
      return DID[what](rule.id, "your Lines folder");
    },
    async where(id, to) {
      await give(async (files) => {
        const [rule, labels, brief] = [`rules/${id}/rule.json`, `rules/${id}/labels.json`, "rules/brief.json"].map((p) => JSON.parse(files[p] ?? "null") as Record<string, unknown> | null);
        if (!rule || !labels) return { ok: false, why: `There is no rule ${id} here that can be read.` };
        if (to === "brief" && !brief) return { ok: false, why: "rules/brief.json does not say which project and workflow the Brief runs." };
        const { runs: _was, ...rest } = labels;
        return saveDraft(files, { rule, labels: to === "asked" ? { ...rest, runs: "asked" } : { ...rest, project: brief?.["project"], workflow: brief?.["workflow"] } });
      });
      return DID[to](id, "your Lines folder");
    },
  };
}
