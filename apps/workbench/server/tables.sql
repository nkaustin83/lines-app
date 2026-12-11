-- The hosted workbench's tables, for the admin's own Postgres. Running it again changes nothing.
--
-- The sign-in's five, as Better Auth 1.7.30 makes them, by npx auth@latest migrate. sign-in.test.ts holds the two the same.
-- A person's role is null while their account waits for the owner's yes.

create table if not exists "lines_user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null, "login" text not null, "githubId" text not null, "role" text);

alter table "lines_user" add column if not exists "role" text;

create table if not exists "lines_session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "lines_user" ("id") on delete cascade);

create table if not exists "lines_account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "lines_user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);

create table if not exists "lines_verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table if not exists "lines_rate_limit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);

create index if not exists "lines_session_userId_idx" on "lines_session" ("userId");

create index if not exists "lines_account_userId_idx" on "lines_account" ("userId");

create index if not exists "lines_verification_identifier_idx" on "lines_verification" ("identifier");

-- The hosted races, each kept whole: numbers, picks, and each case's name, and never a case's words. One runs at a time: the
-- index lets only one be unended.
create table if not exists "lines_races" ("id" text not null primary key, "rule" text not null, "by" text not null, "started_at" timestamptz default CURRENT_TIMESTAMP not null, "ended_at" timestamptz, "cap_usd" double precision not null, "why" text, "run" jsonb);

create unique index if not exists "lines_races_one" on "lines_races" ((true)) where "ended_at" is null;

create index if not exists "lines_races_started" on "lines_races" ("started_at");
