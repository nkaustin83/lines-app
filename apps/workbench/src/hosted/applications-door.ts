// What the Applications panel asks this Lines' own server, server/agent-routes.ts: the list, a key made, one ended, and the first ask a
// page waits for. A key comes back from makeKey alone, and nothing here keeps it.
import type { Application } from "../../server/agent-routes.ts";
import { AT } from "./hosted-place.ts";

/** An agent as the Allow page shows it, by its own claims. */
export type Agent = { clientId: string; name: string; from: string | null; sentTo: readonly string[]; elsewhere: boolean; since: string | null };

export type Listing = {
  applications: readonly Application[];
  /** The first rule that is on here. Null: none is. Undefined: the server does not say. */
  rule?: string | null;
  /** Whether a key can be made here. */
  keys: boolean;
  /** When this Lines began to count asks. */
  began: string | null;
  /** The server's own time, for what comes after it. */
  now: string;
  /** The rules are kept in a repo that is not this Lines' own, so no application can ask them. */
  elsewhere?: boolean;
  /** What this Lines lacks, in words. */
  missing?: string;
};
/** `at`: when it was made, by the server. */
export type Made = { id: string; name: string; key: string; at?: string | null };
export type FirstAsk = { id: string; name: string | null; rule: string | null; at: string };
export type Waits = { readonly key?: string; readonly since?: string };
export type ApplicationsDoor = {
  list(): Promise<Listing | string>;
  makeKey(name: string): Promise<Made | string>;
  /** Null when it is done, or why not. */
  end(a: Pick<Application, "way" | "id" | "person">): Promise<string | null>;
  /** The first ask, or null for none yet, or no answer. */
  first(waits: Waits): Promise<FirstAsk | null>;
};

const NO_ANSWER = "This Lines did not answer. Look again before you press again.";

export function applicationsDoor(get: typeof fetch): ApplicationsDoor {
  type Body = Record<string, unknown>;
  const ask = async (query = "", body?: object): Promise<{ ok: boolean; b: Body }> => {
    try {
      const res = await get(`${AT.agents}${query}`, body ? { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) } : { headers: { accept: "application/json" } });
      return { ok: res.ok, b: ((await res.json().catch(() => ({}))) ?? {}) as Body };
    } catch {
      return { ok: false, b: {} };
    }
  };
  const why = (b: Body): string => (typeof b["why"] === "string" ? b["why"] : NO_ANSWER);
  return {
    async list() {
      const { ok, b } = await ask();
      return ok && Array.isArray(b["applications"]) ? (b as unknown as Listing) : why(b);
    },
    async makeKey(name) {
      const { ok, b } = await ask("", { do: "make-key", name });
      return ok && typeof b["key"] === "string" ? (b as Made) : why(b);
    },
    async end({ way, id, person }) {
      const { ok, b } = await ask("", { ...(way === "key" ? { do: "end-key", id } : { do: "disconnect", clientId: id }), ...(person ? { person } : {}) });
      return ok && b["disconnected"] === true ? null : why(b);
    },
    async first({ key, since }) {
      const all = await Promise.all([...(key ? [`?waits&key=${encodeURIComponent(key)}`] : []), ...(since ? [`?waits&since=${encodeURIComponent(since)}`] : [])].map((q) => ask(q)));
      return all.map(({ b }) => b["asked"] as FirstAsk | null | undefined).find((a) => a) ?? null;
    },
  };
}
