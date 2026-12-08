-- 0170_staff：社員（AIエージェント）の作品・頼み・発言・ファイルの版。T-096。
-- 作業場は（利用者、会社、作品）ごと。どの表も利用者で分ける。発言とファイルの版は追記だけ。
-- 社員は、モデルが選んだ道具をサーバーが確かめて実行し、結果をモデルに返す。発言は、その繰り返しの記録。
create table staff_works (
  user_id uuid not null,
  id uuid not null,
  company_id text not null check (company_id in ('studio', 'west', 'quay', 'hill')),
  -- 最初の頼みの1行目（40字まで）。
  title text not null check (char_length(title) between 1 and 40),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);
create index staff_works_user on staff_works (user_id, updated_at desc, id desc);

create table staff_runs (
  user_id uuid not null,
  id uuid not null,
  work_id uuid not null,
  company_id text not null check (company_id in ('studio', 'west', 'quay', 'hill')),
  state text not null check (state in ('working', 'done', 'stopped', 'failed')),
  -- 利用者の頼み。
  ask text not null check (char_length(ask) between 1 and 2000),
  -- 社員の報告。終わるまでは空。
  reply text not null default '' check (char_length(reply) <= 4000),
  stop_reason text check (stop_reason in ('user', 'limit')),
  -- failed の理由の符号。
  failure text check (char_length(failure) between 1 and 40),
  started_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id),
  foreign key (user_id, work_id) references staff_works (user_id, id),
  check ((state = 'stopped') = (stop_reason is not null)),
  check ((state = 'failed') = (failure is not null))
);
-- 社員（会社）ごとに、進める頼みは1つ。
create unique index staff_runs_working on staff_runs (user_id, company_id) where state = 'working';
create index staff_runs_queue on staff_runs (updated_at, user_id, id) where state = 'working';
create index staff_runs_user on staff_runs (user_id, started_at desc, id desc);

create table staff_messages (
  user_id uuid not null,
  run_id uuid not null,
  -- 頼みの中の順番。1から。1は利用者の頼み。
  seq integer not null check (seq > 0),
  role text not null check (role in ('user', 'assistant', 'tool')),
  content text not null,
  -- assistant：呼んだ道具（id、name、arguments の配列）。
  tool_calls jsonb,
  -- tool：どの返事（seq）の何番目の呼び出しの結果か、モデルに返す呼び出しの番号、道具の名前、触ったファイル、成功か。
  reply_to integer,
  call_index integer check (call_index >= 0),
  tool_call_id text,
  tool text,
  path text,
  ok boolean,
  created_at timestamptz not null,
  primary key (user_id, run_id, seq),
  foreign key (user_id, run_id) references staff_runs (user_id, id),
  check (role = 'assistant' or tool_calls is null),
  check (
    (role = 'tool') = (reply_to is not null and call_index is not null and tool_call_id is not null and tool is not null and ok is not null)
  )
);
-- 同じ道具の呼び出しを二度実行しない。
create unique index staff_messages_call on staff_messages (user_id, run_id, reply_to, call_index) where role = 'tool';

create table staff_files (
  user_id uuid not null,
  work_id uuid not null,
  path text not null check (char_length(path) between 1 and 120),
  version integer not null check (version > 0),
  content text not null check (char_length(content) <= 20000),
  -- 書いた頼み。
  run_id uuid not null,
  created_at timestamptz not null,
  primary key (user_id, work_id, path, version),
  foreign key (user_id, work_id) references staff_works (user_id, id),
  foreign key (user_id, run_id) references staff_runs (user_id, id)
);
