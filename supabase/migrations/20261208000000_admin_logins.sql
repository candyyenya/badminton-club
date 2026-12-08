begin;

create table public.club_admin_logins (
  user_id uuid primary key references public.club_admins(user_id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$')
);

alter table public.club_admin_logins enable row level security;
revoke all on public.club_admin_logins from public, anon, authenticated;
grant select, update (username) on public.club_admin_logins to authenticated;

create policy own_admin_login_read on public.club_admin_logins
for select to authenticated using (user_id = (select auth.uid()));

create policy own_admin_login_update on public.club_admin_logins
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create function public.lookup_club_admin_email(login_name text)
returns text
language sql stable security definer set search_path = ''
as $$
  select u.email::text
    from public.club_admin_logins l
    join auth.users u on u.id = l.user_id
   where l.username = login_name;
$$;

revoke all on function public.lookup_club_admin_email(text) from public, anon, authenticated;
grant execute on function public.lookup_club_admin_email(text) to service_role;

commit;
