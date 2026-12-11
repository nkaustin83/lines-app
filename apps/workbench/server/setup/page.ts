// The pages a person sees in their own browser while `lines setup` makes their GitHub App. No script on any of them, and
// every value goes through `escapeHtml`, so a handle or an address can never add to the page.

/** What GitHub is asked to make, as its manifest names it. */
export type Manifest = {
  name: string;
  url: string;
  redirect_url: string;
  callback_urls: string[];
  public: boolean;
  hook_attributes: { url: string; active: boolean };
  default_permissions: Record<string, "read" | "write">;
  default_events: string[];
  request_oauth_on_install: boolean;
};

const MARKS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => MARKS[c] ?? "");

// `title` and `body` are HTML here: each caller below escapes what it puts in.
const page = (title: string, body: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
:root { color-scheme: light dark; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 36rem; margin: 4rem auto; padding: 0 1.25rem; }
h1 { font-size: 1.5rem; line-height: 1.25; }
button { font: inherit; padding: 0.5rem 1rem; cursor: pointer; }
</style>
</head>
<body>
<main>
<h1>${title}</h1>
${body}
</main>
</body>
</html>
`;

/** The first page: what will be made, what it may do, and the one button. It sends nothing until it is pressed. */
export function askPage(manifest: Manifest, action: string): string {
  const pulls = manifest.default_permissions["pull_requests"] === "write";
  return page(
    "Set up Sign in with GitHub",
    `<p>GitHub will make an app named <strong>${escapeHtml(manifest.name)}</strong>. It is yours. People use it to sign in to Lines at ${escapeHtml(manifest.url)}, and to save a rule.</p>
<p>It may do this, and on no repositories but the ones you pick:</p>
<ul>
<li>Read and write the files, to save a rule.</li>
${pulls ? "<li>Open a pull request, so a person can look at a rule first.</li>\n" : ""}<li>Read the repository's name and basic details. GitHub gives every app this.</li>
</ul>
<p>GitHub calls it public, so a person other than you can sign in through it. You say who gets in: until you do, they can do nothing here.</p>
<p>Its keys go straight to your own Vercel project. They are never shown, and never saved on this computer.</p>
<form method="post" action="${escapeHtml(action)}">
<input type="hidden" name="manifest" value="${escapeHtml(JSON.stringify(manifest))}">
<button type="submit">Make it on GitHub</button>
</form>`,
  );
}

/** The last page: what was made, and the two things left to do. */
export function madePage(slug: string, installUrl: string): string {
  return page(
    "Your GitHub App is made",
    `<p>GitHub made <strong>${escapeHtml(slug)}</strong>, and its keys are in your Vercel project. Two things are left.</p>
<ol>
<li><a href="${escapeHtml(installUrl)}">Install it on your repository</a>. Pick only the one that holds your rules.</li>
<li>Deploy Lines again. It reads the new keys only when it is deployed.</li>
</ol>
<p>You can close this window.</p>`,
  );
}

/** A page that only says something, in plain words. */
export const saidPage = (title: string, words: string): string => page(escapeHtml(title), `<p>${escapeHtml(words)}</p>`);
