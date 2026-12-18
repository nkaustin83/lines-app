export const TOKEN: string;
export const CLIENT_SECRET: string;
export type MadeUpGitHub = {
  says: { login?: unknown; id?: unknown; name?: string; email?: string | null; verified?: boolean; expires?: number; status?: number; refreshes?: boolean; avatar?: string };
  challenge: string;
  calls: string[];
  breaks: string | null;
  token: string | null;
  sent?: URLSearchParams;
  fetch: typeof fetch;
};
export function madeUpGitHub(): MadeUpGitHub;
export function poolOver(db: unknown): unknown;
export function madeUpAuth(deps: Record<string, unknown>, env: Readonly<Record<string, string | undefined>>, kit?: Record<string, unknown>): Promise<{ db: { query(sql: string, values?: unknown[]): Promise<{ rows: any[] }>; close(): Promise<void> }; pool: unknown; auth: import("./sign-in.ts").Auth; rows(table: string): Promise<any[]> }>;
