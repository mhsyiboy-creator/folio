alter table transactions
  add column if not exists payer_member_id text references members(id) on delete set null;
