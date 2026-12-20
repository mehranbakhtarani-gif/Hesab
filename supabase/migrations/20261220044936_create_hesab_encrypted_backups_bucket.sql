-- Store only client-side AES-GCM encrypted backup envelopes.
-- The bucket is private; browser clients never receive Storage object permissions.
-- The Edge Function validates a short-lived workspace session and uses its service key.
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'hesab-encrypted-backups',
  'hesab-encrypted-backups',
  false,
  32000000,
  array['application/json']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 32000000,
  allowed_mime_types = array['application/json'];
