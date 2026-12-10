create table if not exists households (
  id text primary key,
  name text not null,
  invite_code text not null unique,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists members (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  user_id text,
  title text not null,
  role text not null check (role in ('parent', 'member')),
  created_at timestamptz not null default now()
);

create unique index if not exists members_user_unique
  on members (user_id) where user_id is not null;

create index if not exists members_household_idx on members (household_id);

create table if not exists goals (
  household_id text primary key references households(id) on delete cascade,
  name text not null,
  target_rials bigint not null
);

create table if not exists transactions (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  member_id text not null references members(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  rials bigint not null check (rials > 0),
  category text not null,
  note text not null default '',
  gdate date not null,
  created_at timestamptz not null default now()
);

create index if not exists transactions_household_idx
  on transactions (household_id, gdate desc);

create table if not exists installments (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  member_id text not null references members(id) on delete cascade,
  title text not null,
  monthly_rials bigint not null check (monthly_rials > 0),
  total_count integer not null check (total_count between 1 and 360),
  paid_count integer not null default 0 check (paid_count >= 0),
  start_jy integer not null,
  start_jm integer not null check (start_jm between 1 and 12),
  note text not null default '',
  created_at timestamptz not null default now()
);
