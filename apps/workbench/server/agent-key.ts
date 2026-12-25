// Who a key's call is from, Phase J, by Nate's order of Dec 19, items 4 to 6: for the runs lane's channel at KEY_MCP_PATH, beside
// agentCaller for one that signed in. On every call it reads, fresh, that the key has not been ended, that its person is still here, and
// that their role may connect. So a Disconnect, a person taken off, or one set back to waiting ends it at the next call, and one let in
// again has their keys again, as their sign-ins do.
//
// The key plugin keeps a key as a hash, and ties it to no person's row, so its own check is half of it: the person is read here. It also
// says of a database that gave no answer what it says of a bad key. So where it says no, what went wrong at its questions is looked at,
// server/heard.ts, and the database is asked one small thing more.
// It imports nothing of Better Auth's: the plugin is handed in through sign-in.ts's kit, by the channel that serves it.
import { mayConnect } from "./agent-access.ts";
import { KEY_SHAPE } from "./agent-plugins.ts";
import { hearing, hears } from "./heard.ts";
import type { PeoplePool } from "./people.ts";
import { personOf } from "./person.ts";
import { authOf, type Outside, roleOf, type Role, signerOf } from "./sign-in.ts";

/** `name` is what its person called it. */
export type KeyCaller = { userId: string; handle: string; role: Role; keyId: string; name: string };

type Checked = { valid: boolean; key: Record<string, unknown> | null };
export type KeyDeps = {
  pool: () => PeoplePool;
  /** The plugin's own check: whether a key is one of this Lines' and is on, and whose it is. */
  check: (key: string) => Promise<Checked>;
  /** The longest the small read waits, in milliseconds: SMALL_READ_MS where it is not given. */
  most?: number;
};
/**
 * The plugin's check has waited out the pool's own 10 seconds by then, where the database is silent. With this, whoever calls hears within 15,
 * and not after 10 more.
 */
export const SMALL_READ_MS = 4_000;

/** The key a request carries, from the Authorization header alone, or null for anything not shaped like one. */
export function keyOf(request: Request): string | null {
  const key = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  return KEY_SHAPE.test(key) ? key : null;
}

/** Asks the database the least there is to ask, of the pool the plugin asks. It throws where there is no answer, or none in time. */
async function smallRead({ pool, most = SMALL_READ_MS }: KeyDeps): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new Error("The database gave no answer in time.")), most);
  });
  try {
    await Promise.race([pool().query("select 1"), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Who calls with a key. "ended": no key, or none of this Lines'; one that was ended; or the person gone, waiting, or not one who may connect.
 * All one word, so a stranger learns nothing from it. "unread": Lines could not look, whatever went wrong, and that is said of a good key, a
 * bad one and an ended one alike. An application throws its key away at "ended", so that is said only where Lines has looked. It never
 * throws. What is not shaped like a key is refused before the database is asked, and a good key asks it nothing more than it did.
 */
export async function keyCallerAt(request: Request, outside: Pick<Outside, "env">, deps: KeyDeps): Promise<KeyCaller | "ended" | "unread"> {
  try {
    const sent = keyOf(request);
    if (!sent) return "ended";
    const heard = hears();
    const { valid, key } = await hearing(heard, () => deps.check(sent));
    if (!valid) {
      if (heard.was !== null) return "unread";
      await smallRead(deps);
      return "ended";
    }
    const [keyId, userId] = [key?.["id"], key?.["referenceId"]];
    if (typeof keyId !== "string" || typeof userId !== "string") return "ended";
    const user = await personOf(deps.pool(), userId);
    if (!user) return "ended";
    const role = roleOf(outside as Outside, user);
    const handle = signerOf(user);
    if (!handle || role === "waiting" || !mayConnect(role)) return "ended";
    return { userId, handle, role, keyId, name: String(key?.["name"] ?? "") };
  } catch {
    return "unread";
  }
}

/** The person, the role and the application behind a key's call, or null for every reason there is not to let it in. It never throws. */
export async function keyCaller(request: Request, outside: Pick<Outside, "env">, deps: KeyDeps): Promise<KeyCaller | null> {
  const who = await keyCallerAt(request, outside, deps);
  return typeof who === "string" ? null : who;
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

/** What keyCallerAt needs, made from Lines' own sign-in, for the runs lane's channel. */
export function keyCallerDeps(outside: Outside & { pool?: () => PeoplePool }): KeyDeps | null {
  const api = keyApi(outside);
  return api && outside.pool ? { pool: outside.pool, check: (key) => api.verifyApiKey({ body: { key } }) } : null;
}
