create table event_heads (
  user_id uuid primary key,
  last_seq bigint not null check (last_seq > 0)
);
create table events (
  user_id uuid not null,
  seq bigint not null check (seq > 0),
  id uuid not null unique,
  envelope jsonb not null,
  primary key (user_id, seq)
);

create table command_results (
  user_id uuid not null,
  command_id uuid not null,
  request_hash text not null,
  result jsonb not null,
  primary key (user_id, command_id)
);

-- agent_key は個別のつくり手のID、空文字は全員への呼び方。
create table profile_call_names (
  user_id uuid not null,
  agent_key text not null,
  call_name text not null check (char_length(call_name) between 1 and 20),
  primary key (user_id, agent_key)
);
