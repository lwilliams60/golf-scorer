-- Golf Scorer shared course cards: run this once in Supabase (SQL Editor > New query > Run), AFTER auth.sql.
-- Safe to run again.
--
-- What changes:
--   * Everyone signed in can still use every shared course and add new ones.
--   * Only the player who added a course can change its shared card. Before, anyone could change it for everybody.
--   * Rounds and coach links work exactly as before.

drop policy if exists "signed in insert" on public.entries;
drop policy if exists "signed in update" on public.entries;

create policy "signed in insert" on public.entries for insert to authenticated with check (
  public.is_member(code)
  or ((code = 'library' or code like 'share:%') and owner = (select auth.uid()))
);
create policy "signed in update" on public.entries for update to authenticated
  using (
    public.is_member(code)
    or ((code = 'library' or code like 'share:%') and owner = (select auth.uid()))
  )
  with check (
    public.is_member(code)
    or ((code = 'library' or code like 'share:%') and owner = (select auth.uid()))
  );
