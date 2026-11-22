create table work_applause (
  user_id uuid not null references users(id),
  work_id uuid not null references works(id),
  sent_at timestamptz not null,
  primary key (user_id, work_id)
);
create index work_applause_day on work_applause (user_id, sent_at);
