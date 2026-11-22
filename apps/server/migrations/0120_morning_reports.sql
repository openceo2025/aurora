create table morning_reports_seen (
  home_id uuid not null references homes(id),
  report_date date not null,
  seen_at timestamptz not null,
  primary key (home_id, report_date)
);

create index events_market_reaction_at on events ((envelope ->> 'at'))
  where envelope #>> '{event,type}' = 'market.reaction';
