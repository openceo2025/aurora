create table projects (
  id uuid primary key,
  user_id uuid not null,
  home_id uuid not null,
  recipe jsonb not null,
  quality text not null check (quality in ('standard','high')),
  title text not null,
  brief text not null,
  agent_ids jsonb not null,
  started_at timestamptz not null,
  first_session boolean not null,
  reserved_id uuid not null,
  price_milli_energy bigint not null check (price_milli_energy >= 0),
  state text not null check (state in ('running', 'waiting_answer', 'completed', 'failed')),
  work_id uuid
);
create index projects_active on projects (started_at, id) where state in ('running', 'waiting_answer');
create index projects_user on projects (user_id, home_id);

create table project_steps (
  project_id uuid not null references projects (id),
  step_id text not null,
  item_index integer not null check (item_index >= 0),
  attempt integer not null check (attempt between 1 and 3),
  state text not null check (state in ('running','done','failed')),
  input jsonb,
  result jsonb,
  primary key (project_id, step_id, item_index)
);

create table questions (
  project_id uuid primary key references projects (id),
  id uuid not null unique,
  view jsonb not null,
  choice text
);

create table works (
  project_id uuid primary key references projects (id),
  id uuid not null unique,
  user_id uuid not null,
  home_id uuid not null,
  view jsonb not null
);
create index works_user on works (user_id, home_id);
