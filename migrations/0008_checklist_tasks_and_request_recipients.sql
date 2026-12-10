alter table approval_requests
  add column if not exists recipient_member_id text references members(id) on delete set null;

create index if not exists approval_requests_recipient_idx
  on approval_requests (recipient_member_id, status, created_at desc);

create table if not exists checklist_tasks (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  member_id text not null references members(id) on delete cascade,
  created_by text not null references members(id) on delete cascade,
  title text not null,
  jy integer not null check (jy between 1300 and 1500),
  jm integer not null check (jm between 1 and 12),
  created_at timestamptz not null default now()
);

create index if not exists checklist_tasks_household_month_idx
  on checklist_tasks (household_id, jy, jm, created_at desc);
