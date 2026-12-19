// Who a key's call is from, Phase J, by Nate's order of Dec 19, items 4 to 6: for the runs lane's channel at KEY_MCP_PATH, beside
// agentCaller for one that signed in. On every call it reads, fresh, that the key has not been ended, that its person is still here, and
// that their role may connect. So a Disconnect, a person taken off, or one set back to waiting ends it at the next call, and one let in
// again has their keys again, as their sign-ins do.
//
// The key plugin keeps a key as a hash, and ties it to no person's row, so its own check is half of it: the person is read here.
// It imports nothing of Better Auth's: the plugin is handed in through sign-in.ts's kit, by the channel that serves it.
import { mayConnect } from "./agent-access.ts";
import { KEY_SHAPE } from "./agent-plugins.ts";
import type { PeoplePool } from "./people.ts";
import { authOf, type Outside, roleOf, type Role, signerOf } from "./sign-in.ts";

/** `name` is what its person called it. */
export type KeyCaller = { userId: string; handle: string; role: Role; keyId: string; name: string };

type Checked = { valid: boolean; key: Record<string, unknown> | null };
export type KeyDeps = {
  pool: () => PeoplePool;
  /** The plugin's own check: whether a key is one of this Lines' and is on, and whose it is. */
  check: (key: string) => Promise<Checked>;
};

/** The key a request carries, from the Authorization header alone, or null for anything not shaped like one. */
export function keyOf(request: Request): string | null {
  const key = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  return KEY_SHAPE.test(key) ? key : null;
}

/**
 * The person, the role and the application behind a key's call, or null: no key, or none of this Lines'; one that was ended; the person
 * gone, waiting, or not one who may connect; or a database that does not answer. It never says which, and it never throws. What is not
 * shaped like a key is refused before the database is asked.
 */
export async function keyCaller(request: Request, outside: Pick<Outside, "env">, deps: KeyDeps): Promise<KeyCaller | null> {
  try {
    const sent = keyOf(request);
    if (!sent) return null;
    const { valid, key } = await deps.check(sent);
    const [keyId, userId] = [key?.["id"], key?.["referenceId"]];
    if (!valid || typeof keyId !== "string" || typeof userId !== "string") return null;
    const [user] = (await deps.pool().query(`select "id", "login", "githubId", "name", "email", "emailVerified", "role" from "lines_user" where "id" = $1`, [userId])).rows;
    if (!user) return null;
    const role = roleOf(outside as Outside, user);
    const handle = signerOf(user);
    if (!handle || role === "waiting" || !mayConnect(role)) return null;
    return { userId, handle, role, keyId, name: String(key?.["name"] ?? "") };
  } catch {
    return null;
  }
}

/** The key plugin's two server calls that Lines uses. Its others, and all of its web routes, are never reached. */
export type KeyApi = {
  createApiKey(a: { body: { userId: string; name: string } }): Promise<{ id: string; key: string; start: string | null; createdAt: Date | string }>;
  verifyApiKey(a: { body: { key: string } }): Promise<Checked>;
};
/** The plugin's server calls, or null where this Lines has no sign-in, or was made without the plugin. */
export function keyApi(outside: Outside): KeyApi | null {
  const api = authOf(outside)?.api as Partial<KeyApi> | undefined;
  return api?.createApiKey && api.verifyApiKey ? (api as KeyApi) : null;
}

/** What keyCaller needs, made from Lines' own sign-in, for the runs lane's channel. */
export function keyCallerDeps(outside: Outside & { pool?: () => PeoplePool }): KeyDeps | null {
  const api = keyApi(outside);
  return api && outside.pool ? { pool: outside.pool, check: (key) => api.verifyApiKey({ body: { key } }) } : null;
}
