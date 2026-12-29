-- Aplicar no Supabase privado após o schema original. Não classifica nem altera dados históricos.
begin;

alter table public.central_jobs
  add column if not exists billing_kind text not null default 'task' check (billing_kind in ('task','freelance')),
  add column if not exists agreed_cents integer check (
    (billing_kind='task' and agreed_cents is null)
    or (billing_kind='freelance' and agreed_cents is not null and agreed_cents between 1 and 999999999)
  ),
  add column if not exists delivered_on date check (
    (billing_kind='freelance' and stage='delivered' and delivered_on is not null and delivered_on between date '2000-01-01' and date '2099-12-31')
    or ((billing_kind<>'freelance' or stage<>'delivered') and delivered_on is null)
  );

alter table public.central_ledger
  add column if not exists job_receivable boolean not null default false check (
    not job_receivable or (job_id is not null and direction='income' and is_freelance and not month_only)
  );
create unique index if not exists central_one_job_receivable
  on public.central_ledger(owner_id,job_id) where job_receivable;

create or replace function central_private.sync_job_receivable()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.delivered_on>(now() at time zone 'America/Maceio')::date then
    raise exception 'freela_future_delivery';
  end if;
  -- O recebimento confirmado não volta a pendente ao editar ou reabrir o trabalho.
  if exists (select 1 from public.central_ledger where owner_id=new.owner_id and job_id=new.id
             and job_receivable and state='settled') then
    return new;
  end if;
  if new.billing_kind<>'freelance' or new.stage<>'delivered' or exists (
     select 1 from public.central_ledger where owner_id=new.owner_id and job_id=new.id
       and not job_receivable and direction='income' and state in ('pending','settled')
  ) then
    update public.central_ledger set state='canceled'
      where owner_id=new.owner_id and job_id=new.id and job_receivable and state='pending';
    return new;
  end if;
  insert into public.central_ledger(owner_id,job_id,title,direction,state,amount_cents,entry_on,category,is_freelance,job_receivable)
    values (new.owner_id,new.id,new.title,'income','pending',new.agreed_cents,new.delivered_on,'Freelance',true,true)
  on conflict (owner_id,job_id) where job_receivable do update
    set title=excluded.title, state='pending', amount_cents=excluded.amount_cents, entry_on=excluded.entry_on
    where central_ledger.state<>'settled';
  return new;
end $$;
revoke all on function central_private.sync_job_receivable() from public, anon, authenticated;
create or replace trigger central_sync_job_receivable
  after insert or update on public.central_jobs
  for each row execute function central_private.sync_job_receivable();

-- O formulário financeiro baixa o registro gerado, mas não cria outro para o mesmo freela.
-- Se o Pix já estava como recebido, é possível vincular aquele registro existente com valor idêntico.
create or replace function central_private.protect_job_receivable()
returns trigger language plpgsql set search_path='' as $$
declare
  generated public.central_ledger%rowtype;
begin
  if current_user not in ('authenticated','anon') then return new; end if;
  if tg_op='UPDATE' then
    if old.job_receivable then
      if old.state='pending' and new.state='settled' then raise exception 'freela_confirm_payment'; end if;
      if row(old.id,old.owner_id,old.job_id,old.title,old.amount_cents,old.direction,old.category,old.is_freelance,old.month_only,old.job_receivable)
        is distinct from row(new.id,new.owner_id,new.job_id,new.title,new.amount_cents,new.direction,new.category,new.is_freelance,new.month_only,new.job_receivable)
        or old.state='canceled' or new.state='canceled' or (old.state='settled' and new.state<>'settled')
        or (new.state='pending' and old.entry_on<>new.entry_on)
        or (new.state='settled' and new.entry_on>(now() at time zone 'America/Maceio')::date) then
        raise exception 'freela_update_job';
      end if;
      return new;
    end if;
    if old.job_id is not null and old.state='settled' and old.direction='income' and old.is_freelance
       and row(old.job_id,old.state,old.direction,old.is_freelance,old.amount_cents)
          is distinct from row(new.job_id,new.state,new.direction,new.is_freelance,new.amount_cents)
       and exists(select 1 from public.central_ledger l where l.owner_id=old.owner_id and l.job_id=old.job_id and l.job_receivable) then
      raise exception 'freela_update_job';
    end if;
  end if;
  if new.job_receivable then raise exception 'freela_update_job'; end if;
  if new.job_id is null or new.direction<>'income' or new.state not in ('pending','settled') then return new; end if;
  select l.* into generated from public.central_ledger l
    where l.owner_id=new.owner_id and l.job_id=new.job_id and l.job_receivable and l.state in ('pending','settled') for update;
  if not found then return new; end if;
  if tg_op='UPDATE' then
    if generated.state='pending' and old.direction='income' and old.state='settled'
       and new.state='settled' and old.amount_cents=new.amount_cents and new.amount_cents=generated.amount_cents then
      new.is_freelance := true;
      return new;
    end if;
  end if;
  raise exception 'freela_use_existing';
end $$;
revoke all on function central_private.protect_job_receivable() from public, anon, authenticated;
create or replace trigger central_protect_job_receivable
  before insert or update on public.central_ledger
  for each row execute function central_private.protect_job_receivable();

create or replace function central_private.reconcile_linked_freela()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.central_ledger set state='canceled'
    where owner_id=new.owner_id and job_id=new.job_id and job_receivable and state='pending' and amount_cents=new.amount_cents;
  return new;
end $$;
revoke all on function central_private.reconcile_linked_freela() from public, anon, authenticated;
create or replace trigger central_reconcile_linked_freela
  after update on public.central_ledger for each row
  when (not new.job_receivable and old.state='settled' and new.state='settled' and new.direction='income' and new.job_id is not null)
  execute function central_private.reconcile_linked_freela();

-- A baixa é explícita e atômica: a entrega do trabalho não pode invocar este fluxo.
create or replace function public.central_confirm_freela_payment(p_id uuid,p_paid_on date,p_notes text,p_update_notes boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  confirmed uuid;
begin
  if who is null or not public.central_can_access() then raise exception 'freela_no_access'; end if;
  if p_paid_on is null or p_paid_on < date '2000-01-01' or p_paid_on > (now() at time zone 'America/Maceio')::date then
    raise exception 'freela_bad_payment_date';
  end if;
  update public.central_ledger set state='settled',entry_on=p_paid_on,
    notes=case when p_update_notes is true then p_notes else notes end
    where id=p_id and owner_id=who and job_receivable and state='pending'
    returning id into confirmed;
  if not found then raise exception 'freela_not_pending'; end if;
  return confirmed;
end $$;
revoke all on function public.central_confirm_freela_payment(uuid,date,text,boolean) from public, anon, authenticated;
grant execute on function public.central_confirm_freela_payment(uuid,date,text,boolean) to authenticated;

commit;
