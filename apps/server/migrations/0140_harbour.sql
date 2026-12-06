-- 0140_harbour：汐灯港の本（依頼・原稿・刊行）。T-081。
-- 本の番号は画面が発行するので、利用者ごとに主キーを分ける。別の利用者が同じ番号を使っても交差しない。
-- 字数は文字数（char_length）で守る。画面の検査（UTF-16の長さ）のほうが厳しい。
-- projects・works と同じく、users への外部キーは付けない（利用者の削除は、各表を利用者で消す）。
create table harbour_books (
  user_id uuid not null,
  id uuid not null,
  company_id text not null check (company_id in ('studio', 'west', 'quay', 'hill')),
  format text not null check (format in ('小冊子', '謎解き', '絵札')),
  brief text not null check (char_length(brief) between 1 and 1600),
  state text not null check (state in ('drafting', 'drafted', 'shelved', 'failed')),
  title text not null default '' check (char_length(title) <= 42),
  body text not null default '' check (char_length(body) <= 1600),
  answer text not null default '' check (char_length(answer) <= 80),
  requested_at timestamptz not null,
  drafted_at timestamptz,
  shelved_at timestamptz,
  primary key (user_id, id),
  check ((state in ('drafted', 'shelved')) = (drafted_at is not null)),
  check (state not in ('drafted', 'shelved') or (char_length(title) > 0 and char_length(body) > 0)),
  check ((state = 'shelved') = (shelved_at is not null))
);

create index harbour_books_drafting on harbour_books (requested_at, user_id, id) where state = 'drafting';
create index harbour_books_user on harbour_books (user_id, requested_at desc, id desc);
