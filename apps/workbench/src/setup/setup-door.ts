// The setup page's presses, Phase D: each answers in the server's own words, which the page shows as they are.
export const SETUP = "/eve/v1/lines/setup";
export const SETUP_REPOS = `${SETUP}/repos`;

export type Ways = { github: boolean; google: boolean; email: boolean };
export type SetupState =
  | { locked: boolean; needsCode: true }
  | { locked: true; needsCode: false; owner?: undefined }
  | {
      locked: boolean;
      needsCode: false;
      owner: boolean;
      signedIn: { name: string; role: string } | null;
      ways: Ways;
      secretMade: boolean;
      email: boolean;
      app: { slug: string | null; installUrl: string | null } | null;
      repos: { rules: string | null; brief: string | null; /** This Lines' own, whose rules are the ones it runs. Null where Vercel does not say. */ own?: string | null; /** The branch that goes live, where Vercel says it. */ branch?: string | null };
      slack: { link: string | null; token: boolean; secret: boolean; channel: string | null };
      slackOwner: boolean;
      morning: { on: boolean; zone: string };
    };
export type Full = Extract<SetupState, { owner: boolean }>;
export const isFull = (s: SetupState): s is Full => "owner" in s && typeof s.owner === "boolean";

export type Said<T = Record<string, unknown>> = { ok: true; body: T } | { ok: false; why: string };
const NO_ANSWER = "This Lines did not answer. Look again before you press again.";

export function setupDoor(get: typeof fetch) {
  const ask = async <T>(path: string, body?: unknown): Promise<Said<T>> => {
    try {
      const res = await get(path, body === undefined ? { headers: { accept: "application/json" } } : { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json().catch(() => null)) as (T & { why?: unknown }) | null;
      if (res.ok && b) return { ok: true, body: b };
      return { ok: false, why: b && typeof b.why === "string" ? b.why : NO_ANSWER };
    } catch {
      return { ok: false, why: NO_ANSWER };
    }
  };
  return {
    state: () => ask<SetupState>(SETUP),
    press: <T = Record<string, unknown>>(body: Record<string, unknown>) => ask<T>(SETUP, body),
    repos: () => ask<{ repos: { name: string; branch: string }[] }>(SETUP_REPOS),
  };
}
export type SetupDoor = ReturnType<typeof setupDoor>;

/** Sends the browser to GitHub with the App's manifest, as GitHub asks: a form POST, with the manifest as one field. */
export function postManifest(doc: Document, to: string, manifest: unknown): void {
  if (!to.startsWith("https://github.com/")) return;
  const form = doc.createElement("form");
  form.method = "post";
  form.action = to;
  const field = doc.createElement("input");
  field.type = "hidden";
  field.name = "manifest";
  field.value = JSON.stringify(manifest);
  form.append(field);
  doc.body.append(form);
  form.submit();
}
