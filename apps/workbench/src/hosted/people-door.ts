// People, as the owner's page reads them: who is in, who waits, and the owner's presses. server/people.ts decides all of it.
export const PEOPLE = "/eve/v1/lines/people";
/** A person with no GitHub has no login: they came by email or Google, and the server sends the address they came by, for the owner. */
export type Person = { id: string; login: string | null; name: string; email?: string | null; role: "owner" | "admin" | "member" | "waiting"; since: string; named: boolean };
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
