create table generation_jobs (
  id uuid primary key,
  user_id uuid not null,
  idempotency_key text not null,
  request_hash text not null,
  kind text not null check (kind in ('text', 'image', 'music', 'speech', 'video', 'moderation')),
  request text not null,
  quote jsonb not null,
  estimate_micro_usd bigint not null check (estimate_micro_usd >= 0),
  charged_micro_usd bigint not null default 0 check (charged_micro_usd >= 0),
  budget_at timestamptz,
  active_port text check (active_port in ('text', 'image', 'music', 'speech', 'video', 'moderation')),
  artifact_key uuid not null unique,
  progress jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  result jsonb,
  error_code text,
  created_at timestamptz not null,
  deadline timestamptz not null,
  available_at timestamptz not null,
  finished_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  lease_token uuid,
  lease_until timestamptz,
  unique (user_id, idempotency_key),
  check (deadline > created_at),
  check ((status = 'running') = (lease_token is not null and lease_until is not null))
);

create index generation_jobs_ready on generation_jobs (available_at, id) where status = 'queued';
create index generation_jobs_leases on generation_jobs (kind, lease_until) where status = 'running';
create index generation_jobs_budget on generation_jobs (budget_at) where budget_at is not null;
