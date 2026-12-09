-- 0190_staff_talk：社員と話す画面（口を挟む・質問）。T-099。

-- 頼みの「出した呼び出しの数」。ワーカーは、呼び出しを出す前に、頼みの行を押さえてこの数を進める。
-- 口を挟んだ言葉は、受けたときの「出した数＋1」回目の呼び出しで渡す（すでに出した呼び出しの依頼は変えない）。
alter table staff_runs add column started_calls integer not null default 0 check (started_calls >= 0);

-- 作業中に口を挟んだ言葉（利用者の発言）は、渡す呼び出しの番号を持つ。最初の頼みの発言は空。
alter table staff_messages add column for_call integer check (for_call > 0);
alter table staff_messages add constraint staff_messages_for_call check (for_call is null or role = 'user');

-- 社員の質問（道具 ask_question）。1作品に1回まで。
-- 答え（owner：利用者が選んだ・書いた、omakase：おまかせ、timeout：期限までに答えがなかった）は、
-- ワーカーが道具の返事にして社員に返す。
create table staff_questions (
  user_id uuid not null,
  run_id uuid not null,
  work_id uuid not null,
  -- どの返事（seq）の何番目の呼び出しか。
  reply_to integer not null,
  call_index integer not null check (call_index >= 0),
  question text not null check (char_length(question) between 1 and 200),
  -- 選択肢（2〜4つの文字列の配列）。
  choices jsonb not null,
  recommended text not null check (char_length(recommended) between 1 and 60),
  asked_at timestamptz not null,
  expires_at timestamptz not null,
  answer text check (char_length(answer) between 1 and 200),
  answered_by text check (answered_by in ('owner', 'omakase', 'timeout')),
  answered_at timestamptz,
  primary key (user_id, run_id, reply_to, call_index),
  foreign key (user_id, run_id) references staff_runs (user_id, id),
  foreign key (user_id, work_id) references staff_works (user_id, id),
  check ((answer is null) = (answered_by is null)),
  check ((answer is null) = (answered_at is null))
);
-- 1作品に1回まで。
create unique index staff_questions_work on staff_questions (user_id, work_id);
