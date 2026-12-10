create table if not exists feature_teaser_settings (
  singleton boolean primary key default true check (singleton),
  baseline_count integer not null default 3 check (baseline_count >= 0),
  countdown_at timestamptz
);

insert into feature_teaser_settings (singleton, baseline_count)
values (true, 3)
on conflict (singleton) do nothing;

create table if not exists feature_teaser_votes (
  user_id text primary key,
  is_voted boolean not null default true,
  last_toggled_at timestamptz not null default now()
);

create index if not exists feature_teaser_active_votes_idx
  on feature_teaser_votes (is_voted)
  where is_voted = true;
