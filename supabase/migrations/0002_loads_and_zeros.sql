-- A session can mix loads, and a zero is set with a load. Dope belongs to a rifle, a zero and a load.

-- The load fired in each group; null means the session's load.
alter table groups add column ammo_id uuid references ammo (id);

-- Every zero a rifle has had, kept so old dope stays tied to the zero it was shot on. The current
-- one is the newest; rifles.zero_* stay as a copy of it for quick reads.
create table rifle_zeros (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rifle_id       uuid not null references rifles (id) on delete cascade,
  distance_yd    numeric not null,
  -- null for a zero from before the rifle was logged here
  zero_date      date,
  ammo_id        uuid references ammo (id) on delete set null,
  suppressor_id  uuid references parts (id),
  created_at     timestamptz not null default now()
);

alter table rifle_zeros enable row level security;
create policy rifle_zeros_owner on rifle_zeros for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create index rifle_zeros_owner_idx on rifle_zeros (owner_id);
create index rifle_zeros_rifle_idx on rifle_zeros (rifle_id, zero_date);

alter table group_dope add column zero_id uuid references rifle_zeros (id);
