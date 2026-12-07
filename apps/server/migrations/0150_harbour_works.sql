-- 0150_harbour_works：汐灯港の「本」を「作品」にする。T-088。
-- 2026-12-07のオーナー決定で、作ったものを本に見立てない。作品は種類（いまは文章）で持ち、
-- 刊行（shelved）は「街に出した」（released）と呼ぶ。形式と謎解きの答えはなくす。
-- 0140 の表から移して、古い表を消す。本番のデータベースはまだない。ローカルの試用の本を失わないために移す。
--   - 形式（小冊子・謎解き・絵札）は、どれも文章（text）にする。
--   - 謎解きの答えは、港の画面の読み替え（T-087）と同じく、本文の末尾に「答え：…」として残す（1600字に収める）。
--   - 出来事（harbour.book_changed）は追記だけなので書き換えない。画面は読めない出来事を読み飛ばす。
--   - 台帳の行もそのまま。街に出したお祝いの冪等キーは harbour:<作品>:release に変わるが、
--     移した作品は released なので、お祝いは二度付かない。
create table harbour_works (
  user_id uuid not null,
  id uuid not null,
  company_id text not null check (company_id in ('studio', 'west', 'quay', 'hill')),
  kind text not null check (kind in ('text')),
  brief text not null check (char_length(brief) between 1 and 1600),
  state text not null check (state in ('drafting', 'drafted', 'released', 'failed')),
  title text not null default '' check (char_length(title) <= 42),
  body text not null default '' check (char_length(body) <= 1600),
  requested_at timestamptz not null,
  drafted_at timestamptz,
  released_at timestamptz,
  primary key (user_id, id),
  check ((state in ('drafted', 'released')) = (drafted_at is not null)),
  check (state not in ('drafted', 'released') or (char_length(title) > 0 and char_length(body) > 0)),
  check ((state = 'released') = (released_at is not null))
);

insert into harbour_works
  (user_id, id, company_id, kind, brief, state, title, body, requested_at, drafted_at, released_at)
select
  user_id,
  id,
  company_id,
  'text',
  brief,
  case state when 'shelved' then 'released' else state end,
  title,
  case
    when answer = '' then body
    else left(body, 1600 - char_length(E'\n\n答え：' || answer)) || E'\n\n答え：' || answer
  end,
  requested_at,
  drafted_at,
  shelved_at
from harbour_books;

drop table harbour_books;

create index harbour_works_drafting on harbour_works (requested_at, user_id, id) where state = 'drafting';
create index harbour_works_user on harbour_works (user_id, requested_at desc, id desc);
