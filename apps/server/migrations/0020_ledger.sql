-- 台帳の残高は記録から計算する。position は同じ時刻の記録の順序を決める。
create table energy_ledger (
  position bigint generated always as identity primary key,
  id uuid not null unique,
  user_id uuid not null,
  kind text not null,
  milli_energy bigint not null,
  cost_micro_usd bigint,
  ref text not null,
  idempotency_key text not null,
  request text not null,
  related_id uuid,
  expires_at timestamptz,
  at timestamptz not null,
  unique (user_id, idempotency_key),
  unique (user_id, id),
  foreign key (user_id, related_id) references energy_ledger (user_id, id),
  check (case kind
    when 'grant_gift' then milli_energy > 0
    when 'grant_daily' then milli_energy >= 0
    when 'grant_plan' then milli_energy > 0
    when 'grant_topup' then milli_energy > 0
    when 'reserve' then milli_energy <= 0
    when 'settle' then milli_energy >= 0
    when 'release' then milli_energy >= 0
    when 'expire' then milli_energy < 0
    else false
  end),
  check ((kind = 'settle') = (cost_micro_usd is not null)),
  check (cost_micro_usd is null or cost_micro_usd >= 0),
  check ((kind in ('settle', 'release', 'expire')) = (related_id is not null)),
  check ((kind in ('grant_plan', 'grant_topup')) = (expires_at is not null)),
  check (expires_at is null or expires_at > at)
);

create unique index energy_ledger_one_close on energy_ledger (user_id, related_id)
  where kind in ('settle', 'release');
create unique index energy_ledger_one_gift on energy_ledger (user_id) where kind = 'grant_gift';
create index energy_ledger_history on energy_ledger (user_id, position);
create index energy_ledger_cost_day on energy_ledger (at) where kind = 'settle';

create table coin_ledger (
  position bigint generated always as identity primary key,
  id uuid not null unique,
  user_id uuid not null,
  kind text not null,
  coins bigint not null,
  ref text not null,
  idempotency_key text not null,
  request text not null,
  at timestamptz not null,
  unique (user_id, idempotency_key),
  check (case kind
    when 'market_sale' then coins > 0
    when 'plaza_sale' then coins > 0
    when 'milestone' then coins > 0
    when 'daily_visit' then coins > 0
    when 'spend' then coins < 0
    when 'plaza_buy' then coins < 0
    when 'adjust' then coins <> 0
    else false
  end)
);
create index coin_ledger_history on coin_ledger (user_id, position);

create function aurora_reject_ledger_mutation() returns trigger language plpgsql as $$
begin
  raise exception '台帳の記録は追記だけです。';
end;
$$;

create trigger energy_ledger_append_only before update or delete or truncate on energy_ledger
  for each statement execute function aurora_reject_ledger_mutation();
create trigger coin_ledger_append_only before update or delete or truncate on coin_ledger
  for each statement execute function aurora_reject_ledger_mutation();
