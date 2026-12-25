// Which rules the Lines that is running does not hold yet. A yes on the web is a commit, and the next deploy carries it, so for a moment
// the repo knows more than the Brief and the ask tool do. The orchestrator's call, Dec 18, dec18-h-updating: the page says Lines is
// updating until this is done, and a race waits for it, since nothing in Vercel's docs says a running request outlives a deploy.
//
// Whether the build holds a rule is the engine's buildHolds, in packages/rules. This server answers for itself alone, so a page that
// asks again after the deploy hears the new one.
import { answer, elsewhereOf, type Route, repoDoor, type Rules, type Texts } from "./hosted.ts";
import type { RaceKit } from "./race.ts";
import { admin, AT, type Outside } from "./sign-in.ts";
import { READ_AGAIN, stepOf, trouble } from "./trouble.ts";

export const RUNNING = `${AT}/running`;

/** The rules, by name, that this build does not hold as the repo has them, or null where it cannot say: on a laptop, or in a test. */
export type Behind = (files: Texts, at: string) => Promise<readonly string[] | null>;

const MOST_KEPT = 20;
export function behindOf(kit: Pick<RaceKit, "readRuleset" | "running"> | undefined, rules: Rules): Behind & { known(at: string): readonly string[] | undefined } {
  // This build never changes, so what it holds of one commit never does. Names alone are kept.
  const kept = new Map<string, readonly string[]>();
  const behind = async (files: Texts, at: string) => {
    if (!kit?.running || !rules.buildHolds) return null;
    const was = kept.get(at);
    if (was) return was;
    const build = kit.running();
    const set = await kit.readRuleset(files);
    const ids = new Set([...set.rules.map((r) => r.id), ...build.ruleFiles.flatMap((r) => (typeof (r as { id?: unknown } | null)?.id === "string" ? [(r as { id: string }).id] : []))]);
    const out = [...ids].filter((id) => !rules.buildHolds!(build, id, set.rules.find((r) => r.id === id) ?? null)).sort();
    while (kept.size >= MOST_KEPT) kept.delete(kept.keys().next().value as string);
    kept.set(at, out);
    return out;
  };
  return Object.assign(behind, { known: (at: string) => kept.get(at) });
}

/** GET running?at=<commit>: the page asks of the commit it read. Where this server knows that one, GitHub is not asked again. */
export function runningRoutes(behind: ReturnType<typeof behindOf>, rules: Rules, outside: Outside): Route[] {
  const { at } = repoDoor(rules, outside.env);
  const look = admin(async (request, a) => {
    const asked = new URL(request.url).searchParams.get("at") ?? "";
    // Rules kept in another repo never come into a build of this one, so there is nothing to wait for.
    if (elsewhereOf(outside.env)) return answer(200, { behind: null, at: asked });
    const known = behind.known(asked);
    if (known) return answer(200, { behind: known, at: asked });
    const step = stepOf(request, READ_AGAIN);
    const repo = await at(a, step);
    if (repo instanceof Response) return repo;
    try {
      const got = await repo.door.read();
      return answer(200, { behind: await behind(got.files, got.at), at: got.at });
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);
  return [{ method: "GET", path: RUNNING, handler: look }];
}
