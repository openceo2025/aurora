-- 0160_harbour_consults：汐灯港の社員との相談。T-091。
-- 相談は会社ごとに、画面が発行する番号で持つ。発言も画面が番号を発行し、同じ番号の再送は1回として扱う。
-- 会話は保存する（docs/harbour-service-plan.md の相談室）。ただし、止めた発言（審査で止めた・返事を作れなかった・危機）は
-- 文を消して、止めた事実だけを残す。危機は回数だけ数える（content/safety/crisis.md）。
create table harbour_consults (
  user_id uuid not null,
  id uuid not null,
  company_id text not null check (company_id in ('studio', 'west', 'quay', 'hill')),
  state text not null check (state in ('open', 'waiting', 'commissioned', 'crisis')),
  -- 直前の発言に返事ができなかった理由。
  notice text check (notice in ('blocked', 'failed')),
  -- 企画で頼んだ作品。
  work_id uuid,
  -- 危機の定型文を出した回数。内容は残さない。
  crises integer not null default 0 check (crises >= 0),
  started_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id),
  check ((state = 'commissioned') = (work_id is not null)),
  check (state <> 'crisis' or crises > 0)
);

create table harbour_consult_turns (
  user_id uuid not null,
  consult_id uuid not null,
  id uuid not null,
  -- 相談の中の順番。1から。
  seq integer not null check (seq > 0),
  -- waiting は返事を待つ。answered は返事まで済んだ。ほかは止めた発言。
  state text not null check (state in ('waiting', 'answered', 'blocked', 'failed', 'crisis')),
  say text not null check (char_length(say) <= 600),
  reply text not null default '' check (char_length(reply) <= 400),
  question jsonb,
  plan jsonb,
  suggest text check (
    suggest in ('easel', 'computer', 'portal', 'archive', 'gramophone', 'camera', 'sandbox', 'github', 'accounts')
  ),
  said_at timestamptz not null,
  replied_at timestamptz,
  primary key (user_id, consult_id, id),
  unique (user_id, consult_id, seq),
  foreign key (user_id, consult_id) references harbour_consults (user_id, id),
  -- 止めた発言は文を持たない。
  check ((state in ('waiting', 'answered')) = (char_length(say) > 0)),
  check ((state = 'answered') = (replied_at is not null)),
  check (state = 'answered' or (char_length(reply) = 0 and question is null and plan is null and suggest is null)),
  check (state <> 'answered' or char_length(reply) > 0)
);

create index harbour_consult_turns_waiting on harbour_consult_turns (said_at, user_id, consult_id, id)
  where state = 'waiting';
create index harbour_consults_user on harbour_consults (user_id, updated_at desc, id desc);
