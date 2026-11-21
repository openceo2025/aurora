create table market_reactions (
 work_id uuid not null references works(id) on delete cascade,
 resident_id text not null, resident_name text not null,
 kind text not null check (kind in ('view','like','buy')),
 coins integer not null check (coins >= 0 and (coins = 0 or kind = 'buy')),
 due_at timestamptz not null, delivered_at timestamptz,
 primary key (work_id, resident_id, kind)
);
create index market_reactions_due on market_reactions (due_at) where delivered_at is null;
