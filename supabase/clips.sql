-- Golf Scorer shot videos: run this once in Supabase (SQL Editor > New query > Run), AFTER auth.sql.
-- Safe to run again.
--
-- What changes:
--   * Adds a private "clips" store for the photos and videos players add to a round.
--   * Only players who have joined a round can see, add or remove its clips. There are no public links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', false, 26214400, array['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Files are named <round code>/<clip id>.<type>, so the first folder says which round a clip belongs to.
drop policy if exists "clips read" on storage.objects;
drop policy if exists "clips add" on storage.objects;
drop policy if exists "clips remove" on storage.objects;
create policy "clips read" on storage.objects for select to authenticated
  using (bucket_id = 'clips' and public.is_member((storage.foldername(name))[1]));
create policy "clips add" on storage.objects for insert to authenticated
  with check (bucket_id = 'clips' and public.is_member((storage.foldername(name))[1]));
create policy "clips remove" on storage.objects for delete to authenticated
  using (bucket_id = 'clips' and public.is_member((storage.foldername(name))[1]));
