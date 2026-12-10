-- Admin role (first user is admin) and approval requests for hashtag, name, role, and allowance changes.

alter table members add column if not exists is_admin boolean not null default false;

create table if not exists approval_requests (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  requester_member_id text not null references members(id) on delete cascade,
  request_type text not null check (request_type in ('category_add', 'category_update', 'member_profile', 'allowance_request')),
  payload text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by text references members(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists approval_requests_household_idx
  on approval_requests (household_id, status, created_at desc);
