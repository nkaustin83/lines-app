-- The Brief's tables in Postgres. Lines runs this itself on a deploy's first boot, by agent/lib/tables.ts. Safe to run again.
CREATE TABLE IF NOT EXISTS lines_tickets (seq bigint GENERATED ALWAYS AS IDENTITY, id text PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS lines_calls (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS lines_briefs (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS lines_cases (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS lines_tries (visitor text NOT NULL, hour text NOT NULL, n integer NOT NULL, PRIMARY KEY (visitor, hour));
CREATE TABLE IF NOT EXISTS lines_chats (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), most_usd double precision NOT NULL, cost_usd double precision);
CREATE INDEX IF NOT EXISTS lines_calls_at ON lines_calls (((body ->> 'at') COLLATE "C"));

-- The hosted workbench's tables, as apps/workbench/server/tables.sql has them.
-- The sign-in's five, as Better Auth 1.7.30 makes them, by npx auth@latest migrate. sign-in.test.ts holds the two the same.
-- A person's role is null while their account waits for the owner's yes. Their GitHub login and number are null when they came
-- another way, by Nate's order of Dec 16, Phase C: a code by email, or Google.

create table if not exists "lines_user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null, "login" text, "githubId" text, "role" text);

alter table "lines_user" add column if not exists "role" text;

alter table "lines_user" alter column "login" drop not null;

alter table "lines_user" alter column "githubId" drop not null;

create table if not exists "lines_session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "lines_user" ("id") on delete cascade);

create table if not exists "lines_account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "lines_user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);

create table if not exists "lines_verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table if not exists "lines_rate_limit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);

create index if not exists "lines_session_userId_idx" on "lines_session" ("userId");

create index if not exists "lines_account_userId_idx" on "lines_account" ("userId");
-- Ways in, Phase K. The address Google proved, for a Google that was added to an account. And an address that was added: a row whose
-- "providerId" is "email" and whose "accountId" is the address: one for each address, and one for each account. Both indexes are for
-- those rows alone.
alter table "lines_account" add column if not exists "address" text;
create unique index if not exists "lines_account_email" on "lines_account" ("accountId") where "providerId" = 'email';
create unique index if not exists "lines_account_one_email" on "lines_account" ("userId") where "providerId" = 'email';

create index if not exists "lines_verification_identifier_idx" on "lines_verification" ("identifier");

-- The codes asked for each address in the last 10 minutes, at most 3, C3: each a numbered place, 1 to 3. The address is never kept,
-- only a keyed hash of it. Better Auth's own count, for each network, is in lines_rate_limit.
create table if not exists "lines_codes" ("key" text not null, "n" integer not null, "at" timestamptz default CURRENT_TIMESTAMP not null, primary key ("key", "n"));

-- Lines' own GitHub App, for one with no GitHub, C6: its private key, sealed with a key made from BETTER_AUTH_SECRET, kept by the
-- owner's own press and never read back; and "own tokens only", which keeps every write to a person's own GitHub token.
create table if not exists "lines_app" ("id" text not null primary key, "sealed" text, "kept_at" timestamptz, "own_tokens_only" boolean default false not null);

-- What the setup page saves, by Nate's order of Dec 16, Phase D: each value sealed under a key from BETTER_AUTH_SECRET, and read
-- when asked, so nothing waits on a redeploy. A Vercel variable that is set always wins over one here. With no BETTER_AUTH_SECRET
-- on Vercel, Lines makes one and keeps it here, plain, as the key the rest are sealed under: then a seal guards against a copy of
-- one table, not a copy of the whole database.
create table if not exists "lines_settings" ("name" text not null primary key, "value" text not null, "at" timestamptz default CURRENT_TIMESTAMP not null);

-- Drafts a member sent to the owner, each by who sent it and their own browser's key for it: a draft sent again takes its place.
-- Never accepted here. The owner takes one as their own draft, and it goes.
create table if not exists "lines_drafts" ("id" text not null primary key, "by" text not null, "key" text not null, "rule" jsonb not null, "labels" jsonb not null, "sent_at" timestamptz default CURRENT_TIMESTAMP not null, unique ("by", "key"));

-- wb-14: a person's labels on a rule's cases, the closed issues of LINES_CASES_REPO, by each issue's name, owner/name#12. Never
-- an issue's words. One label for each rule and issue: a later one takes its place.
create table if not exists "lines_labels" ("rule" text not null, "subject" text not null, "label" text not null, "by" text not null, "at" timestamptz default CURRENT_TIMESTAMP not null, primary key ("rule", "subject"));

-- The hosted races, each kept whole: numbers, picks, and each case's name, and never a case's words. One runs at a time: the
-- index lets only one be unended.
create table if not exists "lines_races" ("id" text not null primary key, "rule" text not null, "by" text not null, "started_at" timestamptz default CURRENT_TIMESTAMP not null, "ended_at" timestamptz, "cap_usd" double precision not null, "why" text, "run" jsonb, "progress" jsonb);

-- A race as it goes, numbers only, for the page to draw: each model's calls planned, back, right, and spent.
alter table "lines_races" add column if not exists "progress" jsonb;

create unique index if not exists "lines_races_one" on "lines_races" ((true)) where "ended_at" is null;

create index if not exists "lines_races_started" on "lines_races" ("started_at");

-- What a person keeps for themselves, so it follows them to each device, shell Part 5: their pins, their notes, and what they opened,
-- pinned and unpinned, the newest 500, which Suggested is ranked from. One row for each person and each kind, under their account's
-- own row: seen by that person alone, and deleted with their account.
create table if not exists "lines_kept" ("userId" text not null references "lines_user" ("id") on delete cascade, "what" text not null, "value" jsonb not null, "at" timestamptz default CURRENT_TIMESTAMP not null, primary key ("userId", "what"));

-- Comments, shell Part 6: one channel for each rule. Each line names who said it as they were written then, so a removed person's
-- lines stay, named as they were. A line its author removed keeps only that it was removed, by whom and when. touched is when a
-- line was said, changed or removed, which the page polls for. A rule the owner deleted takes its lines with it.
create table if not exists "lines_comments" ("id" text not null primary key, "rule" text not null, "by" jsonb not null, "at" timestamptz default CURRENT_TIMESTAMP not null, "touched" timestamptz default CURRENT_TIMESTAMP not null, "words" jsonb, "names" jsonb not null, "replyTo" text, "was" jsonb not null, "removed" timestamptz);

create index if not exists "lines_comments_rule" on "lines_comments" ("rule", "at");

create index if not exists "lines_comments_touched" on "lines_comments" ("touched");

-- When each person last read each rule's comments, for unread and Needs you: under their own row, and deleted with their account.
create table if not exists "lines_comments_seen" ("userId" text not null references "lines_user" ("id") on delete cascade, "rule" text not null, "at" timestamptz not null, primary key ("userId", "rule"));

-- The sign-in server for agents, G2 redone: Better Auth's jwt plugin and its MCP plugin's tables, under Lines' names, as Better Auth
-- 1.7.30's own migration makes them with @better-auth/mcp and @better-auth/cimd 1.7.30. Each person's Allow and tokens go with
-- their account. An agent's client row is its own metadata, as its address named it; the keys the tokens are signed with are
-- kept here, the private one sealed by Better Auth.
create table if not exists "lines_jwks" ("id" text not null primary key, "publicKey" text not null, "privateKey" text not null, "createdAt" timestamptz not null, "expiresAt" timestamptz, "alg" text, "crv" text);

create table if not exists "lines_oauth_client" ("id" text not null primary key, "clientId" text not null unique, "clientSecret" text, "clientDiscoveryId" text, "disabled" boolean, "skipConsent" boolean, "enableEndSession" boolean, "subjectType" text, "scopes" jsonb, "clientCredentialsScopes" jsonb, "userId" text references "lines_user" ("id") on delete cascade, "createdAt" timestamptz, "updatedAt" timestamptz, "name" text, "uri" text, "icon" text, "contacts" jsonb, "tos" text, "policy" text, "softwareId" text, "softwareVersion" text, "softwareStatement" text, "redirectUris" jsonb not null, "postLogoutRedirectUris" jsonb, "backchannelLogoutUri" text, "backchannelLogoutSessionRequired" boolean, "tokenEndpointAuthMethod" text, "applicationType" text, "jwks" text, "jwksUri" text, "grantTypes" jsonb, "responseTypes" jsonb, "requirePKCE" boolean, "dpopBoundAccessTokens" boolean, "referenceId" text, "metadata" jsonb);

create table if not exists "lines_oauth_resource" ("id" text not null primary key, "identifier" text not null unique, "name" text not null, "accessTokenTtl" integer, "refreshTokenTtl" integer, "signingAlgorithm" text, "signingKeyId" text, "allowedScopes" jsonb, "customClaims" jsonb, "dpopBoundAccessTokensRequired" boolean, "disabled" boolean, "createdAt" timestamptz, "updatedAt" timestamptz, "policyVersion" integer, "metadata" jsonb);

create table if not exists "lines_oauth_client_resource" ("id" text not null primary key, "clientId" text not null references "lines_oauth_client" ("clientId") on delete cascade, "resourceId" text not null references "lines_oauth_resource" ("identifier") on delete cascade, "metadata" jsonb, "createdAt" timestamptz);

create table if not exists "lines_oauth_refresh_token" ("id" text not null primary key, "token" text not null unique, "clientId" text not null references "lines_oauth_client" ("clientId") on delete cascade, "sessionId" text references "lines_session" ("id") on delete set null, "userId" text not null references "lines_user" ("id") on delete cascade, "referenceId" text, "authorizationCodeId" text, "resources" jsonb, "requestedUserInfoClaims" jsonb, "expiresAt" timestamptz not null, "createdAt" timestamptz not null, "revoked" timestamptz, "rotatedAt" timestamptz, "rotationReplayResponse" text, "rotationReplayExpiresAt" timestamptz, "authTime" timestamptz, "confirmation" jsonb, "scopes" jsonb not null);

create table if not exists "lines_oauth_access_token" ("id" text not null primary key, "token" text not null unique, "clientId" text not null references "lines_oauth_client" ("clientId") on delete cascade, "sessionId" text references "lines_session" ("id") on delete set null, "userId" text references "lines_user" ("id") on delete cascade, "referenceId" text, "authorizationCodeId" text, "resources" jsonb, "requestedUserInfoClaims" jsonb, "refreshId" text references "lines_oauth_refresh_token" ("id") on delete cascade, "expiresAt" timestamptz not null, "createdAt" timestamptz not null, "revoked" timestamptz, "confirmation" jsonb, "scopes" jsonb not null);

create table if not exists "lines_oauth_consent" ("id" text not null primary key, "clientId" text not null references "lines_oauth_client" ("clientId") on delete cascade, "userId" text references "lines_user" ("id") on delete cascade, "referenceId" text, "resources" jsonb, "requestedUserInfoClaims" jsonb, "scopes" jsonb not null, "createdAt" timestamptz not null, "updatedAt" timestamptz not null);

create table if not exists "lines_oauth_client_assertion" ("id" text not null primary key, "expiresAt" timestamptz not null);

create index if not exists "lines_oauth_client_userId_idx" on "lines_oauth_client" ("userId");

create index if not exists "lines_oauth_client_resource_clientId_idx" on "lines_oauth_client_resource" ("clientId");

create index if not exists "lines_oauth_client_resource_resourceId_idx" on "lines_oauth_client_resource" ("resourceId");

create index if not exists "lines_oauth_refresh_token_clientId_idx" on "lines_oauth_refresh_token" ("clientId");

create index if not exists "lines_oauth_refresh_token_sessionId_idx" on "lines_oauth_refresh_token" ("sessionId");

create index if not exists "lines_oauth_refresh_token_userId_idx" on "lines_oauth_refresh_token" ("userId");

create index if not exists "lines_oauth_refresh_token_authorizationCodeId_idx" on "lines_oauth_refresh_token" ("authorizationCodeId");

create index if not exists "lines_oauth_access_token_clientId_idx" on "lines_oauth_access_token" ("clientId");

create index if not exists "lines_oauth_access_token_sessionId_idx" on "lines_oauth_access_token" ("sessionId");

create index if not exists "lines_oauth_access_token_userId_idx" on "lines_oauth_access_token" ("userId");

create index if not exists "lines_oauth_access_token_authorizationCodeId_idx" on "lines_oauth_access_token" ("authorizationCodeId");

create index if not exists "lines_oauth_access_token_refreshId_idx" on "lines_oauth_access_token" ("refreshId");

create index if not exists "lines_oauth_consent_clientId_idx" on "lines_oauth_consent" ("clientId");

create index if not exists "lines_oauth_consent_userId_idx" on "lines_oauth_consent" ("userId");

create unique index if not exists "lines_oauth_client_resource_clientId_resourceId_uidx" on "lines_oauth_client_resource" ("clientId", "resourceId");

-- A key for each application, Phase J, by Nate's order of Dec 19: Better Auth's key plugin's table, under Lines' name, as its own
-- migration makes it with @better-auth/api-key 1.7.30. "key" is the key's hash, never the key, and "start" its first characters. The
-- plugin ties a key to no one, so the foreign key is Lines' own: a person's keys go with their account.
create table if not exists "lines_api_key" ("id" text not null primary key, "configId" text not null, "name" text, "start" text, "referenceId" text not null references "lines_user" ("id") on delete cascade, "prefix" text, "key" text not null, "refillInterval" integer, "refillAmount" integer, "lastRefillAt" timestamptz, "enabled" boolean, "rateLimitEnabled" boolean, "rateLimitTimeWindow" integer, "rateLimitMax" integer, "requestCount" integer, "remaining" integer, "lastRequest" timestamptz, "expiresAt" timestamptz, "createdAt" timestamptz not null, "updatedAt" timestamptz not null, "permissions" text, "metadata" text);

create index if not exists "lines_api_key_configId_idx" on "lines_api_key" ("configId");

create index if not exists "lines_api_key_referenceId_idx" on "lines_api_key" ("referenceId");

create index if not exists "lines_api_key_key_idx" on "lines_api_key" ("key");

-- Who ended a key, and when: its own person, or the owner. One the owner ended stays in its person's list for 30 days, to say so.
create table if not exists "lines_keys_ended" ("key" text not null primary key references "lines_api_key" ("id") on delete cascade, "by" text not null, "at" timestamptz default CURRENT_TIMESTAMP not null);

-- How many asks each key has made in its newest minute, for the one guard against a loop that runs away.
create table if not exists "lines_ask_minutes" ("key" text not null primary key references "lines_api_key" ("id") on delete cascade, "minute" timestamptz not null, "n" integer not null);

-- Every ask an application made: when, which application by its name then, whose it is, the rule, the model, how it ended and what it
-- cost. Never a word of what was asked; a name that is no rule that is on is not kept. These stay when a key is ended or its person is
-- gone, as races do, so nothing here is tied to their rows.
create table if not exists "lines_asks" ("id" text not null primary key, "at" timestamptz default CURRENT_TIMESTAMP not null, "way" text not null, "connection" text not null, "userId" text not null, "name" text, "rule" text, "model" text, "outcome" text not null, "costUsd" double precision);

create index if not exists "lines_asks_connection" on "lines_asks" ("connection", "userId", "at");

-- The asks in the order they came, for an application that only reads. One is enough, measured on Dec 20 over 100,000 made-up rows: a
-- second one, by person, made no read faster.
create index if not exists "lines_asks_at" on "lines_asks" ("at", "id");

-- When this Lines began to count asks: the day this table is first made. One that connected before it may have asked already.
create table if not exists "lines_asks_since" ("id" integer not null primary key, "at" timestamptz default CURRENT_TIMESTAMP not null);

insert into "lines_asks_since" ("id") values (1) on conflict ("id") do nothing;
