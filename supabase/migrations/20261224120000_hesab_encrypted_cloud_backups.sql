-- Private, immutable encrypted Hesab backup objects and server-side manifests.
create table public.hesab_cloud_backups (
  backup_id uuid primary key,
  device_id text not null references public.hesab_devices(device_id),
  object_path text not null unique,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 20971520),
  algorithm text not null check (algorithm = 'AES-GCM-PBKDF2'),
  kdf_algorithm text not null check (kdf_algorithm = 'PBKDF2-SHA256'),
  kdf_iterations integer not null check (kdf_iterations = 60000),
  salt text not null check (salt ~ '^[A-Za-z0-9+/]{22}==
  format text not null check (format = 'BILLION_HESAB_ENC_V1'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index hesab_cloud_backups_created_at_idx
  on public.hesab_cloud_backups (created_at desc)
  where deleted_at is null;

alter table public.hesab_cloud_backups enable row level security;
revoke all on public.hesab_cloud_backups from public, anon, authenticated;
grant all on public.hesab_cloud_backups to service_role;

-- The Edge Function is the only access path; clients never receive Storage credentials.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hesab-encrypted-backups',
  'hesab-encrypted-backups',
  false,
  20971520,
  array['application/json']
)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520,
    allowed_mime_types = array['application/json'];

-- No policies are granted to anon/authenticated. The Edge Function uses service_role
-- after validating the app's own device session and always encrypts client-side.
),
  iv text not null check (iv ~ '^[A-Za-z0-9+/]{16}
  format text not null check (format = 'BILLION_HESAB_ENC_V1'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index hesab_cloud_backups_created_at_idx
  on public.hesab_cloud_backups (created_at desc)
  where deleted_at is null;

alter table public.hesab_cloud_backups enable row level security;
revoke all on public.hesab_cloud_backups from public, anon, authenticated;
grant all on public.hesab_cloud_backups to service_role;

-- The Edge Function is the only access path; clients never receive Storage credentials.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hesab-encrypted-backups',
  'hesab-encrypted-backups',
  false,
  20971520,
  array['application/json']
)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520,
    allowed_mime_types = array['application/json'];

-- No policies are granted to anon/authenticated. The Edge Function uses service_role
-- after validating the app's own device session and always encrypts client-side.
),
  format text not null check (format = 'BILLION_HESAB_ENC_V1'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index hesab_cloud_backups_created_at_idx
  on public.hesab_cloud_backups (created_at desc)
  where deleted_at is null;

alter table public.hesab_cloud_backups enable row level security;
revoke all on public.hesab_cloud_backups from public, anon, authenticated;
grant all on public.hesab_cloud_backups to service_role;

-- The Edge Function is the only access path; clients never receive Storage credentials.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hesab-encrypted-backups',
  'hesab-encrypted-backups',
  false,
  20971520,
  array['application/json']
)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520,
    allowed_mime_types = array['application/json'];

-- No policies are granted to anon/authenticated. The Edge Function uses service_role
-- after validating the app's own device session and always encrypts client-side.
