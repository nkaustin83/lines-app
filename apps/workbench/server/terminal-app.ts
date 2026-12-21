// Lines' own app in the terminal, known to every Lines: the orchestrator's yes of Dec 20 to one client that ships with it. Nothing is
// published for it and no file is fetched, so a stranger's Lines hangs on nobody's site, and one at home on http://localhost works too.
//
// Its row and its link to the address for reading are Lines' to keep. Before each request in its name they are put as they are written
// here, whatever was done to them: made where they are missing, mended where they were changed, and linked to this copy's address alone.
import { ASKED_TO_READ } from "./agent-plugins.ts";
import { OAUTH } from "./agent-access.ts";
import { TERMINAL_ID, TERMINAL_NAME } from "./kinds.ts";
import type { PeoplePool } from "./people.ts";

export const TERMINAL = {
  id: TERMINAL_ID,
  name: TERMINAL_NAME,
  /** This computer, at whatever port is free: the plugin takes any port for one that names none. */
  back: "http://localhost/callback",
  scopes: ASKED_TO_READ,
} as const;

/**
 * Puts it right, in the order its foreign keys need, for this copy's address for reading. Each statement may be run twice at once, and
 * writes nothing where nothing is wrong. It throws where the database does not answer.
 */
export async function keepTerminal(pool: PeoplePool, reading: string): Promise<void> {
  const scopes = JSON.stringify(TERMINAL.scopes);
  // The plugin makes this row as it starts, and brings it up to date. It is here first only on a copy where it has not yet.
  await pool.query(`insert into "lines_oauth_resource" ("id", "identifier", "name", "allowedScopes", "createdAt", "updatedAt") values ($1, $2, 'Read this Lines', $3::jsonb, now(), now()) on conflict ("identifier") do nothing`, [crypto.randomUUID(), reading, scopes]);
  await pool.query(
    `insert into "${OAUTH.client}" as c ("id", "clientId", "name", "redirectUris", "tokenEndpointAuthMethod", "grantTypes", "responseTypes", "scopes", "requirePKCE", "disabled", "skipConsent", "createdAt", "updatedAt")
     values ($1, $1, $2, $3::jsonb, 'none', '["authorization_code","refresh_token"]'::jsonb, '["code"]'::jsonb, $4::jsonb, true, false, false, now(), now())
     on conflict ("clientId") do update set "name" = excluded."name", "redirectUris" = excluded."redirectUris", "tokenEndpointAuthMethod" = excluded."tokenEndpointAuthMethod", "grantTypes" = excluded."grantTypes",
       "responseTypes" = excluded."responseTypes", "scopes" = excluded."scopes", "requirePKCE" = true, "disabled" = false, "skipConsent" = false, "clientSecret" = null, "clientDiscoveryId" = null, "userId" = null, "updatedAt" = now()
     where (c."name", c."redirectUris", c."tokenEndpointAuthMethod", c."grantTypes", c."responseTypes", c."scopes", c."requirePKCE", c."disabled", c."skipConsent", c."clientSecret", c."clientDiscoveryId", c."userId")
       is distinct from (excluded."name", excluded."redirectUris", excluded."tokenEndpointAuthMethod", excluded."grantTypes", excluded."responseTypes", excluded."scopes", true, false, false, null::text, null::text, null::text)`,
    [TERMINAL.id, TERMINAL.name, JSON.stringify([TERMINAL.back]), scopes],
  );
  // Linked to the one address, and to no other: not the ask address, and not the one this copy had before its own address changed.
  await pool.query(`delete from "lines_oauth_client_resource" where "clientId" = $1 and "resourceId" <> $2`, [TERMINAL.id, reading]);
  await pool.query(`insert into "lines_oauth_client_resource" ("id", "clientId", "resourceId", "createdAt") values ($1, $2, $3, now()) on conflict ("clientId", "resourceId") do nothing`, [crypto.randomUUID(), TERMINAL.id, reading]);
}
