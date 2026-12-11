// A ruleset is a map of files: each path from the repo's root, with forward slashes, and its text. Nothing here reads a
// disk, a page, or a network, so every place a yes is given from runs the same code.

export type Files = Readonly<Record<string, string>>;
/** What changes: a path and its new text, or null for a file to take out. */
export type NewFiles = Readonly<Record<string, string | null>>;

export const OWNER = "config/owner.json";
export const YESES = "rules/yeses.json";
export const LISTS = "rules/lists.json";
export const ORDER = "rules/order.json";
export const BRIEF_OF = "rules/brief.json";
/** The Brief's list of rules, as code, since the Brief is bundled and rules/ sits outside it. */
export const GENERATED = "agents/brief/agent/lib/brief-rules.generated.ts";

export const ruleFile = (id: string, name: string): string => `rules/${id}/${name}`;
export const isId = (id: string): boolean => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id);

/** A value as the file it is kept in. */
export const asText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** Whether two texts are the same but for how their lines end: git on Windows may change that. */
export const sameText = (a: string | undefined, b: string | undefined): boolean => a?.replaceAll("\r\n", "\n") === b?.replaceAll("\r\n", "\n");

/** A file's text, or undefined. Only the map's own: a path is never read as one of an object's built-in names. */
export const textOf = (files: Files, path: string): string | undefined => (Object.hasOwn(files, path) ? files[path] : undefined);

/** Reads a file through its shape. Null when there is none. Throws when it does not fit, naming the file. */
export function readAs<T>(files: Files, path: string, shape: (value: unknown) => T): T | null {
  const text = textOf(files, path);
  if (text === undefined) return null;
  try {
    // Windows may put a byte-order mark first.
    return shape(JSON.parse(text.replace(/^\uFEFF/, "")));
  } catch (error) {
    throw new NotItsShape(path, error);
  }
}

export class NotItsShape extends Error {
  override readonly name = "NotItsShape";
  readonly path: string;
  constructor(path: string, cause: unknown) {
    super(`${path} cannot be read: it does not fit its shape.`, { cause });
    this.path = path;
  }
}

/** The files with a change made to them. */
export function withChange(files: Files, change: NewFiles): Files {
  const next: Record<string, string> = { ...files };
  for (const [path, text] of Object.entries(change)) {
    if (text === null) delete next[path];
    else next[path] = text;
  }
  return next;
}
