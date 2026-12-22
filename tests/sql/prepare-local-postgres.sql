-- Minimal Supabase-compatible bootstrap for a clean PostgreSQL 16 instance.
-- The local LAN stack must provide these roles and the pgcrypto schema before migrations.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema public, extensions to service_role;
grant all on schema public to service_role;

-- Supabase Storage's bucket registry is managed by the hosted Storage service.
-- The migration test harness supplies only the columns used by project migrations.
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
