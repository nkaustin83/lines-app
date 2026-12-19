// A Lines folder, through the browser's own folder grant. Nothing here asks for the grant: browser-folder.ts does.
//
// Nate's main checkout holds sheets/data/answers.json, and a press there is saved as one of his answers, as the sheet's Save
// saves one. Planning's word, Dec 9: "Convert writes, and Rules reads, the same folder: the main checkout, as every lane does with
// answers.json. Rules reads it live through my folder grant." Any other folder keeps its yeses in rules/: place.ts.
import { doesOf, type Labels as LabelsFile, parseLabels, parseRule, type Rule, wordsFingerprint } from "@eve-lines/shapes";

import { type Answers, answersOf, type Ends, type Files, type OffOn, type Reopen, type Yes } from "./read.ts";
import { asLabels, type Place } from "./place.ts";
import type { Labels } from "./ruleset.ts";

/** What this reads and writes of a folder the browser gave. */
export type FileAt = { readonly kind: string; getFile(): Promise<{ text(): Promise<string> }>; createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void> }> };
export type Dir = {
  readonly kind: string;
  getDirectoryHandle(name: string, how?: { create?: boolean }): Promise<Dir>;
  getFileHandle(name: string, how?: { create?: boolean }): Promise<FileAt>;
  entries(): AsyncIterable<[string, { readonly kind: string }]>;
  removeEntry(name: string, how?: { recursive?: boolean }): Promise<void>;
};

const ANSWERS = ["sheets", "data", "answers.json"];
const gone = (e: unknown) => e instanceof Error && (e.name === "NotFoundError" || e.name === "TypeMismatchError");

async function at(dir: Dir, path: readonly string[], create = false): Promise<FileAt> {
  let d = dir;
  for (const p of path.slice(0, -1)) d = await d.getDirectoryHandle(p, { create });
  return d.getFileHandle(path.at(-1) ?? "", { create });
}
/** A file's text, or null when it is not there. Any other trouble is thrown, so it is never read as missing. */
async function textAt(dir: Dir, path: readonly string[]): Promise<string | null> {
  try {
    return await (await (await at(dir, path)).getFile()).text();
  } catch (e) {
    if (gone(e)) return null;
    throw e;
  }
}
async function writeAt(dir: Dir, path: readonly string[], value: unknown): Promise<void> {
  const w = await (await at(dir, path, true)).createWritable();
  await w.write(`${JSON.stringify(value, null, 2)}\n`);
  await w.close();
}

/** Whether a folder has another in it. */
async function holds(dir: Dir, ...path: string[]): Promise<boolean> {
  try {
    let d = dir;
    for (const p of path) d = await d.getDirectoryHandle(p);
    return true;
  } catch (e) {
    if (gone(e)) return false;
    throw e;
  }
}

/**
 * Where a folder's rules are, or why it is not one to use, in plain words. A folder is Lines' if it holds rules/. One with
 * Nate's sheet in it and none of his answers is a lane's worktree, or his own with the answers harmed: a yes kept there
 * would be one the engine never finds, so it is refused.
 */
export async function placeOf(dir: Dir, own: (dir: Dir) => Place): Promise<Place | string> {
  if (!(await holds(dir, "rules"))) return "That is not a Lines folder: it has no rules in it. Pick the one with a folder named rules.";
  if (answersOf(await textAt(dir, ANSWERS))) return answersPlace(dir);
  if (await holds(dir, "sheets", "data")) return "That is not your main Lines folder: it holds none of your answers. Pick the main one, with rules and sheets in it.";
  return own(dir);
}

/** Nate's main checkout. Every press is one of his answers, and is not committed until the engine takes it in. */
function answersPlace(dir: Dir): Place {
  return {
    read: () => readFolder(dir),
    async convert(draft, at) {
      await writeConverted(dir, draft, at);
      return `${draft.rule.id} is in Rules, accepted, and not committed yet.`;
    },
    async press({ id, state, words }, what, at) {
      if (what === "off" || what === "on") {
        await writePress(dir, id, what, at);
        return `${id} is ${what}, and not committed yet.`;
      }
      if (what === "reopen") {
        await writePress(dir, id, "reopen", at);
        return `${id}'s Reopen is saved, and not committed yet. Your Brief takes it when it is next deployed.`;
      }
      if (!words) throw new Error("there is no yes of yours for it to take back");
      if (what === "undo") {
        await writePress(dir, id, { undo: words }, at);
        return `${id} is a draft again, and not committed yet. Your yes and the undo are both on record.`;
      }
      // The press first: it is what ends the yes. A folder that will not go then shows as a draft, with Delete on it.
      await writePress(dir, id, { delete: words }, at);
      if (state !== "gone") await removeRule(dir, id);
      return `${id} is deleted. Your yes and the Delete are both on record.`;
    },
  };
}

/** The folder's rule files and Nate's answers, as they are now. */
export async function readFolder(dir: Dir): Promise<{ files: Files; answers: Answers | null }> {
  const files: Record<string, string> = {};
  const keep = async (...path: string[]) => {
    const text = await textAt(dir, path);
    if (text !== null) files[path.join("/")] = text;
  };
  const rules = await dir.getDirectoryHandle("rules");
  for await (const [name, h] of rules.entries()) {
    if (h.kind !== "directory") continue;
    for (const f of ["rule.json", "labels.json", "lines.json"]) await keep("rules", name, f);
  }
  await keep("rules", "lists.json");
  await keep("rules", "yeses.json");
  await keep("rules", "brief.json");
  return { files, answers: answersOf(await textAt(dir, ANSWERS)) };
}

const MANY = { project: "projects", workflow: "workflows", type: "types" } as const;

/**
 * Convert's write: the rule, its labels, any new entry on Nate's lists, and, last, his yes. The yes is what accepts it, so
 * a write that stops before it leaves a draft. The rule's file never says who accepted it: only accept-rule.mjs marks it.
 */
export async function writeConverted(dir: Dir, { rule, labels }: { rule: Rule; labels: Labels }, when: string): Promise<void> {
  const draft = parseRule({ ...rule, acceptedBy: null, acceptedAt: null });
  const beside: LabelsFile = parseLabels(asLabels(labels));
  // Read before anything is written, so a folder that lost its answers is left as it was.
  if (!answersOf(await textAt(dir, ANSWERS))) throw new Error("your answers file could not be read");
  const listsText = await textAt(dir, ["rules", "lists.json"]);
  const lists = listsText === null ? null : (JSON.parse(listsText) as Record<string, unknown>);
  await writeAt(dir, ["rules", draft.id, "rule.json"], draft);
  await writeAt(dir, ["rules", draft.id, "labels.json"], beside);
  if (lists) {
    const picked = { project: beside.project, workflow: beside.workflow, type: beside.type };
    let added = false;
    for (const name of Object.keys(MANY) as (keyof typeof MANY)[]) {
      const list = lists[MANY[name]];
      // "flag" on a list from before Dec 18, 2026 is "mark", so neither is added beside the other.
      const named = (x: unknown) => (name === "type" && typeof x === "string" ? doesOf(x) : x);
      if (!Array.isArray(list) || list.map(named).includes(named(picked[name]))) continue;
      lists[MANY[name]] = [...list, picked[name]];
      added = true;
    }
    if (added) await writeAt(dir, ["rules", "lists.json"], lists);
  }
  const words = await wordsFingerprint(draft);
  const yes: Yes = { question: `convert-${draft.id}`, kind: "convert", rule: draft.id, words, shown: words, choice: "accept", choiceText: "Convert", notes: "", answeredAt: when, via: "save" };
  await addAnswer(dir, yes, "your answers file could not be read, so it is in Rules as a draft");
}

/** Adds one answer at the end. The file is read again right before, so one saved on the sheet a moment ago is never lost. */
async function addAnswer(dir: Dir, answer: Yes | Ends | OffOn | Reopen, else_: string): Promise<void> {
  const doc = answersOf(await textAt(dir, ANSWERS));
  if (!doc) throw new Error(else_);
  await writeAt(dir, ANSWERS, { ...doc, answers: [...doc.answers, answer] });
}

/** Nate's press of Off or On, Reopen, Undo, or Delete, saved as Convert saves his yes, in the engine's shapes. */
export async function writePress(dir: Dir, id: string, what: "off" | "on" | "reopen" | { undo: string } | { delete: string }, when: string): Promise<void> {
  const saved = { notes: "", answeredAt: when, via: "save" } as const;
  const answer: Ends | OffOn | Reopen =
    what === "reopen"
      ? { question: `reopen-${id}`, kind: "reopen", rule: id, choice: "reopen", choiceText: "Reopen", ...saved }
      : typeof what === "string"
      ? { question: `state-${id}`, kind: "state", rule: id, choice: what, choiceText: what === "off" ? "Off" : "On", ...saved }
      : "undo" in what
        ? { question: `undo-convert-${id}`, kind: "undo-convert", rule: id, words: what.undo, choice: "undo", choiceText: "Undo", ...saved }
        : { question: `delete-convert-${id}`, kind: "delete-convert", rule: id, words: what.delete, choice: "delete", choiceText: "Delete", ...saved };
  await addAnswer(dir, answer, "your answers file could not be read. Nothing changed");
}

/** Takes one rule's folder out of rules/, for a Delete Nate pressed and that is saved. Nothing when it is not there. */
export async function removeRule(dir: Dir, id: string): Promise<void> {
  // One folder, by a rule's own name, so nothing else in rules/ can ever be named here.
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error("that is not a rule's id");
  try {
    await (await dir.getDirectoryHandle("rules")).removeEntry(id, { recursive: true });
  } catch (e) {
    if (!gone(e)) throw e;
  }
}
