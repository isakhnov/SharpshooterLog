-- SharpshooterLog: first schema.
-- Every row has an owner; row-level security lets each person see and change only their own rows.
-- Raw inputs (screenshots, CSVs) live in storage and are never overwritten. Analysis results are
-- rebuilt by the engine and stored with its version.

-- ---------- component library ----------

create type part_kind as enum ('chassis', 'action', 'trigger', 'barrel', 'scope', 'suppressor');

create table parts (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        part_kind not null,
  maker       text not null,
  model       text not null,
  name        text not null,
  part_number text,
  -- [{url, source: 'maker'|'retailer', note}]
  links       jsonb not null default '[]',
  -- kind-specific fields: barrel calibre, length, twist, rated life; scope unit, click; ...
  specs       jsonb not null default '{}',
  notes       text,
  cloned_from uuid references parts (id) on delete set null,
  version     int not null default 1,
  retired     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- An edit to a part that a rifle uses is kept here, so old sessions show the part as it was.
create table part_versions (
  part_id    uuid not null references parts (id) on delete cascade,
  version    int not null,
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  snapshot   jsonb not null,
  created_at timestamptz not null default now(),
  primary key (part_id, version)
);

create table rifle_bases (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null,
  chassis_id uuid not null references parts (id),
  action_id  uuid not null references parts (id),
  trigger_id uuid not null references parts (id),
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A rifle: base + barrel + scope, zeroed with a suppressor or none.
create table rifles (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null,
  base_id         uuid not null references rifle_bases (id),
  barrel_id       uuid not null references parts (id),
  scope_id        uuid not null references parts (id),
  zero_distance_yd numeric,
  zero_date       date,
  zero_ammo_id    uuid,
  zero_suppressor_id uuid references parts (id),
  rounds_before   int,
  retired         boolean not null default false,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table ammo (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null,
  maker          text,
  item_number    text,
  calibre        text not null,
  bullet         text,
  weight_gr      numeric,
  g1             numeric,
  g7             numeric,
  velocity_fps   numeric,
  test_barrel_in numeric,
  lot            text,
  factory        boolean not null default false,
  url            text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table rifles add constraint rifles_zero_ammo_fk foreign key (zero_ammo_id) references ammo (id) on delete set null;

-- ---------- sessions and raw inputs ----------

create table sessions (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date           date not null,
  rifle_id       uuid not null references rifles (id),
  ammo_id        uuid references ammo (id),
  suppressor_id  uuid references parts (id),
  distance_yd    numeric not null default 600,
  -- phone location and time, typed values, and the weather filled in after sync
  conditions     jsonb not null default '{}',
  notes          text,
  -- set on the phone; lets a capture made offline be uploaded twice without duplicating it
  client_id      text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (owner_id, client_id)
);

-- A stored raw file: a ShotMarker screenshot or a Xero CSV. Kept for good.
create table raw_files (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id   uuid not null references sessions (id) on delete cascade,
  kind         text not null check (kind in ('shotmarker', 'xero', 'other')),
  storage_path text not null,
  sha256       text not null,
  captured_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (owner_id, sha256)
);

-- What Claude read from a screenshot: done once per screenshot, then kept.
create table screen_reads (
  raw_file_id uuid primary key references raw_files (id) on delete cascade,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  model       text not null,
  read        jsonb not null,
  created_at  timestamptz not null default now()
);

create table groups (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id  uuid not null references sessions (id) on delete cascade,
  screenshot_id uuid references raw_files (id),
  -- placeholder for a chrono group with no screenshot, or one added by hand
  is_blank    boolean not null default false,
  blank_key   numeric,
  manual      boolean not null default false,
  note        text,
  technique   boolean not null default false,
  -- typed corrections, beside the read values: label, idx, pin, shots, dialE (elevation), dialW (wind hold), matchIdx
  overrides   jsonb not null default '{}',
  client_id   text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (owner_id, client_id)
);

-- ---------- derived results ----------

-- The engine's output for a session, rebuilt whenever an input changes or the engine improves.
create table session_results (
  session_id     uuid primary key references sessions (id) on delete cascade,
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  engine_version text not null,
  result         jsonb not null,
  -- elevation dope per group, kept as columns for the dope card
  rounds         int not null,
  computed_at    timestamptz not null default now()
);

create table group_dope (
  group_id       uuid primary key references groups (id) on delete cascade,
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rifle_id       uuid not null references rifles (id),
  ammo_id        uuid references ammo (id),
  distance_yd    numeric not null,
  -- elevation only, MOA; wind is held, never dialled
  elevation_moa  numeric not null,
  se_moa         numeric,
  hold_to_centre_moa numeric,
  engine_version text not null,
  computed_at    timestamptz not null default now()
);

-- Reference cards: imported or computed, versioned when trued.
create table dope_cards (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rifle_id    uuid not null references rifles (id),
  ammo_id     uuid references ammo (id),
  version     int not null default 1,
  source      text not null check (source in ('imported', 'computed', 'trued')),
  -- [{distance_yd, elevation_moa, wind_per_10mph_moa}]
  rows        jsonb not null,
  inputs      jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

-- ---------- row-level security ----------

do $$
declare t text;
begin
  foreach t in array array['parts','part_versions','rifle_bases','rifles','ammo','sessions','raw_files',
                           'screen_reads','groups','session_results','group_dope','dope_cards'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
                   t || '_owner', t);
    execute format('create index on %I (owner_id)', t);
  end loop;
end $$;
