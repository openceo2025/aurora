-- 0210_staff_trials：社員が作ったものを、動かして確かめる（道具 try_page）。T-103。
-- サーバーでは動かさない。利用者が開いている画面が動かして、結果を返す。期限までに来なければ「確かめられなかった」。
create table staff_trials (
  user_id uuid not null,
  run_id uuid not null,
  -- この頼みで何回目か。1回の頼みで3回まで。
  trial integer not null check (trial between 1 and 3),
  -- どの返事（seq）の何番目の呼び出しか。
  reply_to integer not null,
  call_index integer not null check (call_index >= 0),
  path text not null check (char_length(path) between 1 and 120),
  version integer not null check (version > 0),
  asked_at timestamptz not null,
  expires_at timestamptz not null,
  -- running：結果を待っている。tried：画面が動かして結果を返した。unseen：期限までに来なかったか、様子を返さずに止まった。
  state text not null default 'running' check (state in ('running', 'tried', 'unseen')),
  -- 出たエラーの数。
  errors integer not null default 0 check (errors >= 0),
  -- 社員に返す文。作品の中のコードが作った文字を含む。
  result text,
  finished_at timestamptz,
  primary key (user_id, run_id, trial),
  foreign key (user_id, run_id) references staff_runs (user_id, id),
  check ((state = 'running') = (finished_at is null)),
  check ((state = 'running') = (result is null))
);
-- 同じ道具の呼び出しで、二度動かさない。
create unique index staff_trials_call on staff_trials (user_id, run_id, reply_to, call_index);
