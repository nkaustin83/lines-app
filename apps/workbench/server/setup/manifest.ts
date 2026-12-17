// The manifest that asks GitHub to make Lines' App: from a laptop, by setup.ts, and from the hosted setup page, Phase D. A file of its
// own, so the hosted page's routes take it without the laptop's server.

export type Manifest = {
  name: string;
  url: string;
  redirect_url: string;
  /** Where GitHub sends the browser once the App is installed: the hosted setup page, Phase D. */
  setup_url?: string;
  callback_urls: string[];
  public: boolean;
  hook_attributes: { url: string; active: boolean };
  default_permissions: Record<string, "read" | "write">;
  default_events: string[];
  request_oauth_on_install: boolean;
};

/** GitHub takes an App's name 34 characters long and no more. */
export const APP_NAME_MAX = 34;

/** The hosted page's App name, one per press: "Lines ", the copy's host without ".vercel.app", its dots made hyphens and cut so the
 *  whole fits GitHub's 34, a space, and the 4 letters or digits it is given. An App's name is unique across all of GitHub, so a name
 *  made from the owner alone was taken after the first copy: Nate's order of Dec 17, planning's call. */
export function hostedAppName(origin: string, tail: string): string {
  let host = "";
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    host = "";
  }
  host = host.replace(/\.vercel\.app$/, "").replace(/\./g, "-");
  const room = APP_NAME_MAX - "Lines ".length - " ".length - tail.length;
  host = host.slice(0, Math.max(0, room)).replace(/-+$/, "");
  return host ? `Lines ${host} ${tail}` : `Lines ${tail}`;
}

/** What GitHub is asked to make. It asks for the least that saves a rule. */
export function manifestFor({ origin, owner, name, via, port, back, installed }: { origin: string; owner: string; /** The hosted page's name, made by hostedAppName; the laptop's is the owner's. */ name?: string; via?: "commit" | "pr" | undefined; port: number; /** Where GitHub sends the browser with the code: the laptop's own, or the hosted page's, Phase D. */ back?: string; /** Where GitHub sends the browser once the app is installed. */ installed?: string }): Manifest {
  return {
    name: (name ?? `Lines for ${owner}`).slice(0, APP_NAME_MAX),
    url: origin,
    redirect_url: back ?? `http://127.0.0.1:${port}/made`,
    ...(installed ? { setup_url: installed } : {}),
    // Where Better Auth takes a sign-in back: sign-in.ts holds the same, and setup.test.ts holds the two together.
    callback_urls: [`${origin}/eve/v1/lines/auth/callback/github`],
    // GitHub lets only a private app's own account sign in through it, so a second person could not create an account. Public, anyone
    // may try, and the owner says who gets in: sign-in.ts.
    public: true,
    hook_attributes: { url: origin, active: false },
    // No email address: Lines keeps none. Contents, to save a rule. Issues, because the Brief uses this same App: it reads the open
    // issues and adds or takes away a label, and GitHub answers 403 to an App not given issues (C12 break 6, copy 2, Dec 17).
    // Pull requests only when rules go that way. manifest.test.ts holds every GitHub path the Brief and the rules writer call to these.
    default_permissions: { contents: "write", issues: "write", metadata: "read", ...(via === "pr" ? { pull_requests: "write" as const } : {}) },
    default_events: [],
    request_oauth_on_install: false,
  };
}
