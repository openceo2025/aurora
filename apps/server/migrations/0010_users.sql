-- UTC の時刻を保持し、認証の値は照合用の指紋だけを残す。
create table users (
  id uuid primary key,
  google_sub text not null unique,
  display_name text not null,
  handle text unique,
  monthly_spend_cap_yen integer not null default 10000 check (monthly_spend_cap_yen >= 0),
  created_at timestamptz not null
);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index sessions_expiry on sessions (expires_at);

create table invites (
  code_hash text primary key,
  uses_remaining integer not null check (uses_remaining >= 0)
);

create table consents (
  user_id uuid not null references users(id) on delete cascade,
  consent_version text not null,
  processing_countries text[] not null check (cardinality(processing_countries) > 0),
  adult boolean not null check (adult),
  accepted_at timestamptz not null,
  primary key (user_id, consent_version, processing_countries)
);

-- OAuth の一回限りのやりとり。短時間だけ PKCE の照合に必要な値を持つ。
create table auth_attempts (
  browser_hash text primary key,
  state_hash text not null,
  verifier text not null,
  nonce text not null,
  used boolean not null default false,
  expires_at timestamptz not null
);

create table auth_registrations (
  ticket_hash text primary key,
  google_sub text not null,
  display_name text not null,
  expires_at timestamptz not null
);
