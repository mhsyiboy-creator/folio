alter table members add column if not exists generation text not null default 'parent';

alter table installments add column if not exists visibility text not null default 'parents';

create table if not exists categories (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  label text not null,
  hashtag text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists categories_household_tag_idx
  on categories (household_id, hashtag);

create table if not exists allowances (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  child_id text not null unique references members(id) on delete cascade,
  monthly_rials bigint not null check (monthly_rials > 0),
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists allowance_payments (
  id text primary key,
  allowance_id text not null references allowances(id) on delete cascade,
  household_id text not null references households(id) on delete cascade,
  jy integer not null,
  jm integer not null check (jm between 1 and 12),
  rials bigint not null check (rials > 0),
  note text not null default '',
  unique (allowance_id, jy, jm)
);
