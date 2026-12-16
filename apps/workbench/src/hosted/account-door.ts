// Your account's two presses, C5: link GitHub, and unlink it. The server decides all of it.
import { AT } from "./hosted-place.ts";

export type Me = { readonly name: string; readonly handle: string; readonly github: string | null; readonly role: string };
export type AccountDoor = {
  /** Where to send the browser to link GitHub, or why not. */
  link(): Promise<{ to: string } | { why: string }>;
  /** Null when it is done, or why not. */
  unlink(): Promise<string | null>;
};

const NO_ANSWER = "This Lines did not answer. Look again before you press again.";

export function accountDoor(get: typeof fetch): AccountDoor {
  const post = async (path: string) => {
    try {
      const res = await get(path, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: "{}" });
      return { ok: res.ok, b: ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
    } catch {
      return null;
    }
  };
  return {
    async link() {
      const got = await post(AT.link);
      if (got?.ok && typeof got.b["to"] === "string" && got.b["to"].startsWith("https://github.com/login/oauth/authorize?")) return { to: got.b["to"] };
      return { why: typeof got?.b["why"] === "string" ? got.b["why"] : NO_ANSWER };
    },
    async unlink() {
      const got = await post(AT.unlink);
      if (got?.ok && got.b["unlinked"] === true) return null;
      return typeof got?.b["why"] === "string" ? got.b["why"] : NO_ANSWER;
    },
  };
}

/** One who came another way is written as their Lines account; one who came by GitHub, as their login. */
export const cameByGitHub = (me: Me): boolean => me.github !== null && !me.handle.startsWith("lines:");
