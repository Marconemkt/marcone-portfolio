-- Aplicar depois de 20261229_freelas_entregues.sql. Não cria contratos nem pagamentos de exemplo.
begin;

create table if not exists public.central_monthly_contracts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  amount_cents integer not null check (amount_cents between 1 and 999999999),
  starts_on date not null check (starts_on between date '2000-01-01' and date '2099-12-01' and extract(day from starts_on)=1),
  ends_on date check (ends_on between starts_on and date '2099-12-01' and extract(day from ends_on)=1),
  notes text check (char_length(notes)<=1500),
  unique(owner_id,id)
);
create unique index if not exists central_unique_contract_title on public.central_monthly_contracts(owner_id,lower(btrim(title)));
alter table public.central_monthly_contracts enable row level security;
revoke all on public.central_monthly_contracts from public, anon, authenticated;
grant select, insert, update on public.central_monthly_contracts to authenticated;

do $$
begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='central_monthly_contracts' and policyname='central_monthly_read') then
    create policy central_monthly_read on public.central_monthly_contracts for select to authenticated using ((select public.central_can_access()) and owner_id=(select auth.uid()));
    create policy central_monthly_insert on public.central_monthly_contracts for insert to authenticated with check ((select public.central_can_access()) and owner_id=(select auth.uid()));
    create policy central_monthly_update on public.central_monthly_contracts for update to authenticated using ((select public.central_can_access()) and owner_id=(select auth.uid())) with check ((select public.central_can_access()) and owner_id=(select auth.uid()));
  end if;
end $$;

alter table public.central_ledger
  add column if not exists contract_id uuid,
  add column if not exists contract_month date,
  add column if not exists monthly_paid_entry_id uuid references public.central_ledger(id) on delete restrict;

do $$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.central_ledger'::regclass and conname='central_ledger_contract_fk') then
    alter table public.central_ledger add constraint central_ledger_contract_fk
      foreign key (owner_id,contract_id) references public.central_monthly_contracts(owner_id,id) on delete restrict;
    alter table public.central_ledger add constraint central_ledger_contract_columns check (
      (contract_id is null and contract_month is null and monthly_paid_entry_id is null)
      or (contract_id is not null and contract_month is not null and extract(day from contract_month)=1
         and direction='income' and job_id is null and not job_receivable and not is_freelance
         and ((state='pending' and monthly_paid_entry_id is null and month_only and entry_on=contract_month)
              or (state='settled' and monthly_paid_entry_id is null and not month_only)
              or (state='canceled' and monthly_paid_entry_id is not null and not month_only and monthly_paid_entry_id<>id)))) ;
  end if;
end $$;
create unique index if not exists central_contract_competence on public.central_ledger(owner_id,contract_id,contract_month) where contract_id is not null;
create unique index if not exists central_contract_payment_once on public.central_ledger(monthly_paid_entry_id) where monthly_paid_entry_id is not null;

-- Alterações contratuais afetam somente as competências que ainda não foram lançadas.
create or replace function central_private.protect_contract_start()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.starts_on is distinct from new.starts_on and exists (
    select 1 from public.central_ledger where owner_id=old.owner_id and contract_id=old.id
  ) then raise exception 'monthly_start_locked'; end if;
  return new;
end $$;
revoke all on function central_private.protect_contract_start() from public, anon, authenticated;
create or replace trigger central_protect_contract_start before update on public.central_monthly_contracts
for each row execute function central_private.protect_contract_start();

create or replace function central_private.protect_monthly_ledger()
returns trigger language plpgsql set search_path='' as $$
begin
  if current_user not in ('authenticated','anon') then return new; end if;
  if tg_op='UPDATE' then
    if old.contract_id is not null then
      if row(old.id,old.owner_id,old.title,old.direction,old.state,old.amount_cents,old.month_only,old.job_id,old.is_freelance,old.job_receivable,old.category,old.contract_id,old.contract_month,old.monthly_paid_entry_id)
        is distinct from row(new.id,new.owner_id,new.title,new.direction,new.state,new.amount_cents,new.month_only,new.job_id,new.is_freelance,new.job_receivable,new.category,new.contract_id,new.contract_month,new.monthly_paid_entry_id)
        or old.state='canceled' or (new.state='pending' and old.entry_on<>new.entry_on)
        or (new.state='settled' and new.entry_on>(now() at time zone 'America/Maceio')::date) then
        raise exception 'monthly_use_confirm';
      end if;
      return new;
    end if;
    if row(old.id,old.owner_id,old.job_id,old.state,old.amount_cents,old.direction,old.is_freelance,old.job_receivable)
       is distinct from row(new.id,new.owner_id,new.job_id,new.state,new.amount_cents,new.direction,new.is_freelance,new.job_receivable)
       and exists (select 1 from public.central_ledger where owner_id=old.owner_id and monthly_paid_entry_id=old.id) then
      raise exception 'monthly_payment_linked';
    end if;
  end if;
  if new.contract_id is not null or new.contract_month is not null or new.monthly_paid_entry_id is not null then
    raise exception 'monthly_use_confirm';
  end if;
  return new;
end $$;
revoke all on function central_private.protect_monthly_ledger() from public, anon, authenticated;
create or replace trigger central_protect_monthly_ledger before insert or update on public.central_ledger
for each row execute function central_private.protect_monthly_ledger();

-- Ao abrir/atualizar o painel, gera competências até o mês atual, sem agendamento ou duplicatas.
create or replace function public.central_sync_monthly_charges()
returns integer language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  this_month date := date_trunc('month',now() at time zone 'America/Maceio')::date;
  added integer;
begin
  if who is null or not public.central_can_access() then raise exception 'monthly_no_access'; end if;
  insert into public.central_ledger(owner_id,title,direction,state,amount_cents,entry_on,category,month_only,contract_id,contract_month)
  select c.owner_id,c.title,'income','pending',c.amount_cents,moment::date,'Contratos mensais',true,c.id,moment::date
    from public.central_monthly_contracts c cross join lateral
      generate_series(c.starts_on::timestamp,least(coalesce(c.ends_on,this_month),this_month)::timestamp,interval '1 month') as months(moment)
    where c.owner_id=who
  on conflict (owner_id,contract_id,contract_month) where contract_id is not null do nothing;
  get diagnostics added = row_count;
  return added;
end $$;
revoke all on function public.central_sync_monthly_charges() from public, anon, authenticated;
grant execute on function public.central_sync_monthly_charges() to authenticated;

create or replace function public.central_confirm_monthly_payment(p_id uuid,p_paid_on date,p_existing_id uuid,p_notes text,p_update_notes boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  current_day date := (now() at time zone 'America/Maceio')::date;
  charge public.central_ledger%rowtype;
  previous public.central_ledger%rowtype;
begin
  if who is null or not public.central_can_access() then raise exception 'monthly_no_access'; end if;
  select * into charge from public.central_ledger where id=p_id and owner_id=who and contract_id is not null and state='pending' for update;
  if not found then raise exception 'monthly_not_pending'; end if;
  if p_existing_id is not null then
    select * into previous from public.central_ledger where id=p_existing_id and owner_id=who for update;
    if not found or previous.state<>'settled' or previous.direction<>'income' or previous.entry_on>current_day
       or previous.job_id is not null or previous.contract_id is not null or previous.is_freelance or previous.amount_cents<>charge.amount_cents
       or exists (select 1 from public.central_ledger where monthly_paid_entry_id=p_existing_id) then
      raise exception 'monthly_bad_link';
    end if;
    update public.central_ledger set state='canceled',month_only=false,monthly_paid_entry_id=p_existing_id,
      notes=case when p_update_notes is true then p_notes else notes end where id=p_id;
  else
    if p_paid_on is null or p_paid_on < date '2000-01-01' or p_paid_on > current_day then raise exception 'monthly_bad_date'; end if;
    update public.central_ledger set state='settled',entry_on=p_paid_on,month_only=false,
      notes=case when p_update_notes is true then p_notes else notes end where id=p_id;
  end if;
  return p_id;
exception when unique_violation then
  raise exception 'monthly_bad_link';
end $$;
revoke all on function public.central_confirm_monthly_payment(uuid,date,uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.central_confirm_monthly_payment(uuid,date,uuid,text,boolean) to authenticated;

commit;
