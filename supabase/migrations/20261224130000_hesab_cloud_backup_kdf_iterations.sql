-- Align the manifest KDF constraint with the actual client envelope (PBKDF2-SHA256, 100000 iterations).
alter table public.hesab_cloud_backups
  drop constraint if exists hesab_cloud_backups_kdf_iterations_check;

alter table public.hesab_cloud_backups
  add constraint hesab_cloud_backups_kdf_iterations_check
  check (kdf_iterations = 100000);
