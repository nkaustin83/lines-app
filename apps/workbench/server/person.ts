// A person as everything here must read them before it asks what they may do: their row, and each way in they have. One reader for all,
// by the orchestrator's order of Dec 19, Phase K. Twice a file picked its own columns of a person and left one out, so an admin named by
// address was let in by one door and refused by another. Now roleOf takes only what this file made, and the type check holds that.
//
// It imports nothing.
export type Row = Record<string, unknown>;
export type WayName = "github" | "google" | "email";
/** One way in. `address` is what Google proved, or the address a code goes to. It is kept for a way that was added, and for no other. */
export type Way = { readonly id: string; readonly way: WayName; readonly address: string | null; readonly at: string | null };
declare const READ: unique symbol;
export type Person = Row & { readonly ways: readonly Way[]; readonly [READ]: true };
type Pool = { query(sql: string, values?: unknown[]): Promise<{ rows: Row[] }> };

const NAMES: ReadonlySet<unknown> = new Set(["github", "google", "email"]);
const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const when = (v: unknown): string | null => {
  const at = v instanceof Date ? v : typeof v === "string" ? new Date(v) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
};

/** A row and its ways' rows, as Better Auth or the database gives them, made one person. An added address is a row named "email", and its accountId is the address. */
export function personFrom(row: Row, accounts: readonly Row[]): Person {
  const ways = accounts
    .filter((a) => NAMES.has(a["providerId"]))
    .map((a): Way => ({ id: String(a["id"]), way: a["providerId"] as WayName, address: a["providerId"] === "email" ? text(a["accountId"]) : text(a["address"]), at: when(a["createdAt"]) }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return { ...row, ways } as unknown as Person;
}

// to_jsonb(a) ->> 'address' is null, and no error, in the moment before a new deploy has made the column.
const SELECT = `select u."id", u."login", u."githubId", u."name", u."email", u."emailVerified", u."role", u."createdAt",
  coalesce((select jsonb_agg(jsonb_build_object('id', a."id", 'providerId', a."providerId", 'accountId', case when a."providerId" = 'email' then a."accountId" end, 'address', to_jsonb(a) ->> 'address', 'createdAt', a."createdAt"))
    from "lines_account" a where a."userId" = u."id"), '[]'::jsonb) as "accounts"
  from "lines_user" u`;
const read = ({ accounts, ...row }: Row): Person => personFrom(row, (typeof accounts === "string" ? JSON.parse(accounts) : accounts) as Row[]);

/** One person, or null where there is none by that id. */
export async function personOf(pool: Pool, id: string): Promise<Person | null> {
  const [row] = (await pool.query(`${SELECT} where u."id" = $1`, [id])).rows;
  return row ? read(row) : null;
}
/** Everyone, the first to come first. */
export const everyone = async (pool: Pool): Promise<Person[]> => (await pool.query(`${SELECT} order by u."createdAt", u."id"`)).rows.map(read);

/** The address an account is kept by, where this one was added to it, or null. A person types theirs, and Better Auth knows the kept one. */
export async function keptBy(pool: Pool, address: string): Promise<string | null> {
  const [row] = (await pool.query(`select u."email" from "lines_account" a join "lines_user" u on u."id" = a."userId" where a."providerId" = 'email' and a."accountId" = $1`, [address])).rows;
  return text(row?.["email"]);
}
/** The address that was added to the account kept by this one, or null. */
export async function addedTo(pool: Pool, kept: string): Promise<string | null> {
  const [row] = (await pool.query(`select a."accountId" from "lines_account" a join "lines_user" u on u."id" = a."userId" where a."providerId" = 'email' and u."email" = $1`, [kept])).rows;
  return text(row?.["accountId"]);
}
