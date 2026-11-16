-- 0001_init：印の表だけ。ほかの表は、それぞれの票が、自分の番号の移行ファイルで足す。
--   0010 users（T-002）、0020 ledger（T-003）、0030 jobs（T-004）、0040 events（T-005）、0050 projects（T-012）
-- 規則：適用したあとの移行ファイルは、書き換えない（検査で落ちる）。直したいときは、新しい番号で足す。
create table aurora_meta (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

insert into aurora_meta (key, value) values ('schema_family', 'aurora');
