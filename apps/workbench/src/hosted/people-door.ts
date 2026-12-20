// People, as the owner's page reads them: who is in, who waits, and the owner's presses. server/people.ts decides all of it.
export const PEOPLE = "/eve/v1/lines/people";
/** A person with no GitHub has no login: they came by email or Google, and the server sends the address they came by, for the owner. */
export type Person = { id: string; login: string | null; name: string; email?: string | null; role: "owner" | "admin" | "member" | "waiting"; since: string; named: boolean; /** How they may come in, and since when. */ ways?: readonly { way: "github" | "google" | "email"; at: string | null }[] };
export type People = { people: readonly Person[]; trouble: string | null; read: boolean };
export type Press = "admin" | "member" | "remove";
export type PeopleDoor = {
  /** The same one until something changes. */
  now(): People;
  listen(heard: () => void): () => void;
  refresh(): Promise<void>;
  /** True when it was done. When it was not, why is in trouble. */
  press(what: Press, id: string): Promise<boolean>;
};

export const waitingIn = (p: People): readonly Person[] => p.people.filter((x) => x.role === "waiting");

const WAY = { github: "GitHub", google: "Google", email: "Email" } as const;
/** Their ways in, each with the day it was added, the first to be theirs first. */
export const waysSaid = (p: Pick<Person, "ways">): string => (p.ways ?? []).map(({ way, at }) => `${WAY[way]}${at ? `, ${new Date(at).toLocaleDateString("en", { month: "short", day: "numeric" })}` : ""}.`).join(" ");
/** What Remove does, said before it is done. What they said and sent is kept by their name, and is not their account's. */
export const removingThem = (p: Pick<Person, "named">, name: string): string =>
  `This signs ${name} out everywhere, and deletes their pins, notes, keys, connected applications and ways in. That cannot be undone. What they said in comments and the drafts they sent you stay. ${p.named ? "LINES_ADMINS names them, so they may sign in again, as someone new." : "To come back, they would ask again."}`;

const NO_ANSWER = "This Lines did not answer. Look again before you press again.";

export function peopleDoor(get: typeof fetch): PeopleDoor {
  let now: People = { people: [], trouble: null, read: false };
  const ears = new Set<() => void>();
  const ask = async (body?: unknown): Promise<boolean> => {
    let people: Person[] | null = null;
    let trouble: string | null = NO_ANSWER;
    try {
      const res = await get(PEOPLE, body === undefined ? { headers: { accept: "application/json" } } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const b = (await res.json()) as { people?: Person[]; why?: string };
      if (res.ok && b.people) [people, trouble] = [b.people, null];
      else if (typeof b.why === "string") trouble = b.why;
    } catch {
      // No answer, said below.
    }
    now = { people: people ?? now.people, trouble, read: now.read || people !== null };
    for (const e of ears) e();
    return people !== null;
  };
  return {
    now: () => now,
    listen: (e) => {
      ears.add(e);
      return () => void ears.delete(e);
    },
    refresh: async () => void (await ask()),
    press: (what, id) => ask({ do: what, id }),
  };
}
