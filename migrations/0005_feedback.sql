create table if not exists app_feedback (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  member_id text not null references members(id) on delete cascade,
  message text not null check (char_length(message) between 3 and 500),
  created_at timestamptz not null default now()
);

create index if not exists app_feedback_household_idx
  on app_feedback (household_id, created_at desc);
