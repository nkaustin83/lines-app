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

/** What GitHub is asked to make. It asks for the least that saves a rule. */
export function manifestFor({ origin, owner, via, port, back, installed }: { origin: string; owner: string; via?: "commit" | "pr" | undefined; port: number; /** Where GitHub sends the browser with the code: the laptop's own, or the hosted page's, Phase D. */ back?: string; /** Where GitHub sends the browser once the app is installed. */ installed?: string }): Manifest {
  return {
    // GitHub takes 34 characters and no more.
    name: `Lines for ${owner}`.slice(0, 34),
    url: origin,
    redirect_url: back ?? `http://127.0.0.1:${port}/made`,
    ...(installed ? { setup_url: installed } : {}),
    // Where Better Auth takes a sign-in back: sign-in.ts holds the same, and setup.test.ts holds the two together.
    callback_urls: [`${origin}/eve/v1/lines/auth/callback/github`],
    // GitHub lets only a private app's own account sign in through it, so a second person could not create an account. Public, anyone
    // may try, and the owner says who gets in: sign-in.ts.
    public: true,
    hook_attributes: { url: origin, active: false },
    // No email address: Lines keeps none.
    default_permissions: { contents: "write", metadata: "read", ...(via === "pr" ? { pull_requests: "write" as const } : {}) },
    default_events: [],
    request_oauth_on_install: false,
  };
}
