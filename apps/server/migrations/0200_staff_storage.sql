-- 0200_staff_storage：アプリに書いたこと（作品のコードが localStorage に入れたもの）。T-119。
-- 作品ごと、本人ごとに1行。作品の版が変わっても同じ行を使う。出来事の記録には入れない。
create table staff_storage (
  user_id uuid not null,
  work_id uuid not null,
  -- 鍵と値の組の並び（JSON の文字）。中身は読まず、枠に渡すだけ。jsonb は持てない文字（NUL など）があるので text。
  entries text not null check (char_length(entries) <= 2000000),
  -- 最後に書いた画面の番号と、その画面の中の順番。同じ画面から順番を違えて届いた、古い中身で上書きしない。
  opening uuid not null,
  seq integer not null check (seq > 0),
  updated_at timestamptz not null,
  primary key (user_id, work_id),
  foreign key (user_id, work_id) references staff_works (user_id, id)
);
