do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = current_schema()
      and table_name = 'transactions'
      and column_name = 'expense_owner_member_id'
  ) then
    alter table transactions
      add column expense_owner_member_id text references members(id) on delete set null;
    update transactions
    set expense_owner_member_id = member_id
    where kind = 'expense';
  end if;
end
$$;

create table if not exists recurring_expense_decisions (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  signature text not null,
  status text not null check (status in ('confirmed', 'dismissed')),
  title text not null,
  frequency text not null check (frequency in ('weekly', 'monthly')),
  expected_rials bigint not null check (expected_rials > 0),
  category text not null,
  owner_member_id text references members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, signature)
);
