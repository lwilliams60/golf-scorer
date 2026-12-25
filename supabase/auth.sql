-- Golf Scorer accounts: run this once in Supabase (SQL Editor > New query > Run), AFTER schema.sql,
-- and only once sign-in is switched on in the app (VITE_SIGNIN). Safe to run again.
--
-- What changes:
--   * Nobody can read or write anything without signing in (coach links still work, see get_share).
--   * A round can only be read or changed by players who have joined it with its code.
--     Nobody can list or download everyone's rounds any more.
--   * Coach links can only be changed or switched off by the person who made them.
--   * Players can delete their own account.

-- ---------- Who has joined which round ----------
create table if not exists public.round_members (
  code text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (code, user_id)
);
create index if not exists round_members_user_idx on public.round_members (user_id);

alter table public.round_members enable row level security;
revoke all on public.round_members from anon, authenticated;
grant select on public.round_members to authenticated;
drop policy if exists "my rounds" on public.round_members;
create policy "my rounds" on public.round_members for select to authenticated using (user_id = (select auth.uid()));

-- Who made a row. Used for coach links.
alter table public.entries add column if not exists owner uuid default auth.uid();

-- ---------- Functions the app calls ----------

-- Is the signed-in player in this round? (security definer so policies can call it cheaply.)
create or replace function public.is_member(p_code text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.round_members where code = p_code and user_id = auth.uid())
$$;

-- Join a round by its code (or claim a new code when creating a round). Returns true if the round already exists.
create or replace function public.join_round(p_code text)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  found boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if p_code !~ '^[A-Z0-9]{4,12}$' then
    raise exception 'Not a round code';
  end if;
  select exists (select 1 from public.entries where code = p_code) into found;
  insert into public.round_members (code, user_id) values (p_code, auth.uid()) on conflict do nothing;
  return found;
end
$$;

-- A coach opens a link without an account: return just that one report.
-- Null when there is no such link; {"report": null} when it has been switched off.
create or replace function public.get_share(p_token text)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('report', v) from public.entries where code = 'share:' || p_token and k = 'report'
$$;

-- Delete the signed-in player's account and their coach links.
-- Scores in rounds played with others stay, as they are part of the other players' scorecards.
create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first';
  end if;
  delete from public.entries where code like 'share:%' and owner = me;
  delete from auth.users where id = me;
end
$$;

revoke execute on function public.is_member(text) from public, anon;
revoke execute on function public.join_round(text) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
revoke execute on function public.get_share(text) from public;
grant execute on function public.is_member(text) to authenticated;
grant execute on function public.join_round(text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.get_share(text) to anon, authenticated;

-- ---------- Lock down rounds ----------
revoke all on public.entries from anon;
grant select, insert, update on public.entries to authenticated;

drop policy if exists "app read" on public.entries;
drop policy if exists "app insert" on public.entries;
drop policy if exists "app update" on public.entries;
drop policy if exists "signed in read" on public.entries;
drop policy if exists "signed in insert" on public.entries;
drop policy if exists "signed in update" on public.entries;

-- 'library' is the shared course list every player can use and add to.
create policy "signed in read" on public.entries for select to authenticated using (
  code = 'library'
  or public.is_member(code)
  or (code like 'share:%' and owner = (select auth.uid()))
);
-- A shared course can only be changed by the player who added it.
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

-- ---------- Keep existing players' rounds ----------
-- Anyone who already signed in by text message gets the rounds their profile played in.
insert into public.round_members (code, user_id)
select distinct e.code, u.id
from public.entries e
join auth.users u on u.raw_user_meta_data ->> 'profileId' = e.v ->> 'profileId'
where e.k like 'p|%'
on conflict do nothing;
