begin;

create table public.club_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.club_ledger (
  id integer primary key default 1 check (id = 1),
  revision integer not null default 0 check (revision >= 0),
  document jsonb not null default '{"accounts":[],"people":[],"entries":[],"batches":[],"events":[]}',
  constraint ledger_shape check (
    jsonb_typeof(document) = 'object'
    and document ?& array['accounts','people','entries','batches','events']
    and jsonb_typeof(document->'accounts') = 'array'
    and jsonb_typeof(document->'people') = 'array'
    and jsonb_typeof(document->'entries') = 'array'
    and jsonb_typeof(document->'batches') = 'array'
    and jsonb_typeof(document->'events') = 'array'
  )
);

alter table public.club_admins enable row level security;
alter table public.club_ledger enable row level security;
revoke all on public.club_admins, public.club_ledger from public, anon, authenticated;
grant select on public.club_admins, public.club_ledger to authenticated;
grant update (document, revision) on public.club_ledger to authenticated;

create policy own_admin_membership on public.club_admins
for select to authenticated using (user_id = (select auth.uid()));

create policy admin_ledger_read on public.club_ledger
for select to authenticated using (exists (
  select from public.club_admins where user_id = (select auth.uid())
));

create policy admin_ledger_write on public.club_ledger
for update to authenticated using (exists (
  select from public.club_admins where user_id = (select auth.uid())
))
with check (exists (
  select from public.club_admins where user_id = (select auth.uid())
));

insert into public.club_ledger default values;
commit;
