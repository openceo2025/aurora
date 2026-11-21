create table homes (
  id uuid primary key,
  user_id uuid not null references users (id) on delete cascade,
  front text not null check (front in ('oshi', 'ceo')),
  lead_agent_id uuid not null,
  active boolean not null default false,
  unique (user_id, front)
);
create unique index homes_one_active on homes (user_id) where active;

create table agents (
  id uuid primary key,
  home_id uuid not null references homes (id) on delete cascade,
  look_id text not null,
  view jsonb not null,
  field text check (field in ('song', 'art', 'story')),
  unique (home_id, id)
);
create unique index secretary_by_look on agents (home_id, look_id) where view ->> 'role' = 'secretary';

alter table homes add constraint homes_lead_from_same_home
  foreign key (id, lead_agent_id) references agents (home_id, id) deferrable initially deferred;
