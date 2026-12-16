// The sign-in page's two presses for a code by email, by Nate's order of Dec 16, Phase C, C9: ask for a code, and give it. Each
// answers in words the page shows as they are, from the server, which alone knows why. Nothing here keeps the address or the code.
import { AT } from "./hosted-place.ts";

export type Sent = { readonly ok: true } | { readonly ok: false; readonly why: string };
export type Entered = { readonly ok: true; readonly to: string } | { readonly ok: false; readonly why: string; readonly noAccount?: boolean; readonly spent?: boolean };
export type CodeDoor = {
  /** Asks for a code for this address. With create, it is Create an account. */
  send(email: string, create: boolean): Promise<Sent>;
  /** Gives the code. With a name, for Create an account, that is the name they go by. */
  enter(email: string, code: string, name?: string): Promise<Entered>;
};

const OFFLINE = "Lines could not be reached. Check your connection, and try again.";
const ODD = "Lines answered in a way it should not. Try again.";
/** Only this Lines' own pages, never an address the answer names elsewhere. */
const ownPage = (to: unknown): string | null => (typeof to === "string" && /^\/[^/\\]/.test(to) ? to : null);

export function codeDoor(get: typeof fetch): CodeDoor {
  const post = async (path: string, body: unknown): Promise<{ status: number; b: Record<string, unknown> } | null> => {
    try {
      const res = await get(path, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
      const b: unknown = await res.json().catch(() => null);
      return { status: res.status, b: b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {} };
    } catch {
      return null;
    }
  };
  const why = (b: Record<string, unknown>) => (typeof b["why"] === "string" && b["why"] ? b["why"] : ODD);
  return {
    async send(email, create) {
      const got = await post(AT.code, { email: email.trim(), ...(create ? { create: true } : {}) });
      if (!got) return { ok: false, why: OFFLINE };
      return got.status === 200 && got.b["sent"] === true ? { ok: true } : { ok: false, why: why(got.b) };
    },
    async enter(email, code, name) {
      const got = await post(AT.enter, { email: email.trim(), code: code.replace(/\s+/g, ""), ...(name?.trim() ? { name: name.trim() } : {}) });
      if (!got) return { ok: false, why: OFFLINE };
      const to = ownPage(got.b["to"]);
      if (got.status === 200 && got.b["in"] === true && to) return { ok: true, to };
      return { ok: false, why: why(got.b), ...(got.b["noAccount"] === true ? { noAccount: true } : {}), ...(got.b["spent"] === true ? { spent: true } : {}) };
    },
  };
}
