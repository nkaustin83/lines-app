// Lines' GitHub App key, as the owner's page reads it, C6: whether one is kept, the press that keeps one, and "own tokens only".
// The server never gives the key back, and this keeps nothing of it once it is sent.
export const APP_KEY = "/eve/v1/lines/app-key";
export type AppKey = { readonly kept: boolean; readonly keptAt: string | null; readonly ownTokensOnly: boolean };
export type AppKeyDoor = {
  look(): Promise<AppKey | { why: string }>;
  keep(key: string): Promise<AppKey | { why: string }>;
  ownTokensOnly(on: boolean): Promise<AppKey | { why: string }>;
};

const NO_ANSWER = "This Lines did not answer. Look again before you press again.";
const isKey = (b: unknown): b is AppKey => !!b && typeof b === "object" && typeof (b as AppKey).kept === "boolean" && typeof (b as AppKey).ownTokensOnly === "boolean";

export function appKeyDoor(get: typeof fetch): AppKeyDoor {
  const ask = async (body?: unknown): Promise<AppKey | { why: string }> => {
    try {
      const res = await get(APP_KEY, body === undefined ? { headers: { accept: "application/json" } } : { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
      const b: unknown = await res.json().catch(() => null);
      if (res.ok && isKey(b)) return { kept: b.kept, keptAt: typeof b.keptAt === "string" ? b.keptAt : null, ownTokensOnly: b.ownTokensOnly };
      return { why: b && typeof b === "object" && typeof (b as { why?: unknown }).why === "string" ? (b as { why: string }).why : NO_ANSWER };
    } catch {
      return { why: NO_ANSWER };
    }
  };
  return { look: () => ask(), keep: (key) => ask({ do: "keep", key }), ownTokensOnly: (on) => ask({ do: "own-tokens-only", on }) };
}
