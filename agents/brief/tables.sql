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
