create table market_reviews (
  work_id uuid primary key references works(id),
  requested_at timestamptz not null,
  finished_at timestamptz
);
