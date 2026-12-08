-- 0180_harbour_records：航海記録（名前と進み、会社と社員、家具）。T-098。
-- ログインした利用者ごとに1つ。コインはサーバーの台帳。決まりの数は packages/contracts の harbour.ts。
create table harbour_records (
  user_id uuid primary key,
  player text not null check (char_length(player) between 1 and 20),
  phase text not null check (phase in ('arrival', 'partners', 'founding', 'harbour')),
  -- founding のときの相棒。
  partner text check (partner in ('mio', 'kai', 'ritsu', 'nagi', 'ren')),
  -- 会社を開いた直後の、歓迎のあいさつを出すか。
  welcome boolean not null default false,
  -- new：サーバーで始めた。device：端末の記録を取り込んだ。
  source text not null check (source in ('new', 'device')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  check ((phase = 'founding') = (partner is not null))
);

-- 会社と、その会社の社員。
create table harbour_companies (
  user_id uuid not null references harbour_records (user_id),
  id text not null check (id in ('studio', 'west', 'quay', 'hill')),
  name text not null check (char_length(name) between 1 and 42),
  -- 社員の名前・顔・口調・利用者との約束・あいさつ。
  agent text not null check (char_length(agent) between 1 and 42),
  face text not null check (face in ('mio', 'kai', 'ritsu', 'nagi', 'ren')),
  tone text not null check (tone in ('穏やか', '気さく', '端的')),
  preference text not null default '' check (char_length(preference) <= 180),
  greeting text check (char_length(greeting) <= 150),
  -- 利用者が選んだ立ち絵（webp の data URL）。写しには版だけを入れ、絵は経路で読む。
  portrait text check (char_length(portrait) <= 650000),
  portrait_version integer not null default 0 check (portrait_version >= 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);

-- 置いた家具。机は最初からあるので入れない。
create table harbour_furniture (
  user_id uuid not null references harbour_records (user_id),
  item text not null check (item in ('archive', 'telescope')),
  placed_at timestamptz not null,
  primary key (user_id, item)
);

-- 社員の作品を街に出した時刻。お祝いのコインは台帳（staff:<作品>:release）。
alter table staff_works add column released_at timestamptz;
create index staff_works_released on staff_works (user_id) where released_at is not null;

-- 頼んだときの社員の人格（社員の名前・会社の名前・口調・約束）。1回の頼みの間は変えない。
-- ない行（T-098 より前の頼み）は、最初の制作室の澪。
alter table staff_runs add column persona jsonb;

-- 端末の記録から取り込んだファイルは、書いた頼みがない。
alter table staff_files alter column run_id drop not null;
