// Lines' own pull requests that are still open, where a yes goes into one, LINES_RULES_VIA=pr. Two open at once always clash: both start
// from the same branch, and both change rules/yeses.json and the Brief's list of rules, so once one is merged GitHub cannot merge the
// other without a hand edit. So Rules shows the open one on its rule's row, whoever opened it and after any reload, and a second press
// waits for it. The orchestrator's order of Dec 18. GitHub is asked each time, since only it knows what was merged or closed.
import { no } from "./hosted.ts";

/** `rule` and `kind` are as the yes's own first line names them: rules/is-bug: accepted. Null where it names no rule. */
export type OpenPull = { readonly rule: string | null; readonly kind: string | null; readonly url: string };
type Place = { readonly owner: string; readonly repo: string; readonly branch: string };

const YES = /^rules\/([a-z0-9-]+): ([a-z]+)/;

/**
 * The open ones, newest first, or null where GitHub did not say: then nothing is shown, and no press waits. Only Lines' own branches of
 * this same repo count. A fork's do not, or a stranger could hold the owner's presses by what they name a branch.
 */
export async function openPulls({ owner, repo, branch }: Place, token: string, send: typeof fetch): Promise<OpenPull[] | null> {
  try {
    const r = await send(`https://api.github.com/repos/${owner}/${repo}/pulls?state=open&per_page=100`, {
      redirect: "error",
      headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", authorization: `Bearer ${token}` },
    });
    if (!r.ok) return null;
    const all = (await r.json()) as unknown;
    if (!Array.isArray(all)) return null;
    const ours = (all as { title?: unknown; html_url?: unknown; base?: { ref?: unknown }; head?: { ref?: unknown; repo?: { full_name?: unknown } | null } }[]).flatMap((p) => {
      const mine = p.base?.ref === branch && typeof p.head?.ref === "string" && p.head.ref.startsWith("lines/") && String(p.head.repo?.full_name).toLowerCase() === `${owner}/${repo}`.toLowerCase();
      if (!mine || typeof p.html_url !== "string" || !p.html_url.startsWith("https://github.com/")) return [];
      const said = YES.exec(String(p.title));
      return [{ rule: said?.[1] ?? null, kind: said?.[2] ?? null, url: p.html_url }];
    });
    // A full page may leave out an older one of Lines' own, so none on it is not known, and never none open.
    return ours.length === 0 && all.length >= 100 ? null : ours;
  } catch {
    return null;
  }
}

/** Why a press waits, naming the one to merge first: the oldest. Null when none is open, or GitHub did not say. */
export function clashOf(open: readonly OpenPull[] | null, rule: string): Response | null {
  const first = open?.at(-1);
  if (!first) return null;
  const why = first.rule === rule ? `A pull request for ${rule} is open already. Merge it, or close it, before you press again: ${first.url} .` : `${first.rule ? `${first.rule}'s pull request` : "A pull request from Lines"} is still open, and a second one would clash with it. Merge that one first, or close it: ${first.url} .`;
  return no(409, `${why} Nothing changed.`, { open: first });
}
