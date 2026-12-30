-- Uma cópia dos compromissos só pode ser lida pelo dono da Central.
create table public.central_icloud_agenda (
  id integer primary key check (id = 1),
  checked_on date not null,
  updated_at timestamptz not null default now(),
  days jsonb not null check (jsonb_typeof(days) = 'object' and octet_length(days::text) <= 600000)
);

alter table public.central_icloud_agenda enable row level security;
revoke all on table public.central_icloud_agenda from public, anon, authenticated, service_role;
grant select on table public.central_icloud_agenda to authenticated;
grant select, insert, update on table public.central_icloud_agenda to service_role;
create policy central_icloud_agenda_owner on public.central_icloud_agenda
  for select to authenticated using ((select public.central_can_access()));
