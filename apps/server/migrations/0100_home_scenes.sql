create table home_scenes (
  home_id uuid not null references homes(id),
  scene text not null check (scene in ('intro', 'debut')),
  seen_at timestamptz not null,
  primary key (home_id, scene)
);
