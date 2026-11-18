create table director_states (
  user_id uuid not null,
  agent_id uuid not null,
  revision bigint not null check (revision > 0),
  state jsonb not null,
  primary key (user_id, agent_id)
);

create table director_receipts (
  user_id uuid not null,
  agent_id uuid not null,
  cue_id uuid not null,
  primary key (user_id, agent_id, cue_id)
);
