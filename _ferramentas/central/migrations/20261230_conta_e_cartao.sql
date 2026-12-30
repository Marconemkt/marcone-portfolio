alter table public.central_ledger add column payment_method text
  check (payment_method in ('pix','debit','bill','other') and (payment_method not in ('debit','bill') or direction='expense'));

create table central_private.card_batches (
  id uuid primary key,
  owner_id uuid not null references central_private.owner_account(user_id),
  source text not null check (source in ('c6','plan')),
  first_month date not null,
  items jsonb not null,
  unique (owner_id,id,source)
);
create unique index central_c6_bill_month_once on central_private.card_batches(owner_id,first_month) where source='c6';
alter table central_private.card_batches enable row level security;
revoke all on table central_private.card_batches from public, anon, authenticated;

create table public.central_card_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  batch_id uuid not null,
  source text not null check (source in ('c6','plan')),
  title text not null check (length(btrim(title)) between 1 and 120),
  category text not null default '' check (length(category)<=120),
  purchased_on date not null check (purchased_on between date '2000-01-01' and date '2099-12-31'),
  bill_month date not null check (bill_month between date '2000-01-01' and date '2099-12-01' and extract(day from bill_month)=1 and bill_month>=date_trunc('month',purchased_on)::date),
  amount_cents integer not null check (amount_cents between -999999999 and 999999999 and amount_cents<>0 and (source='c6' or amount_cents>0)),
  part_no integer not null check (part_no>=1),
  parts_total integer not null check (parts_total between part_no and 99),
  foreign key (owner_id,batch_id,source) references central_private.card_batches(owner_id,id,source)
);
create index central_card_items_month on public.central_card_items(owner_id,bill_month);
alter table public.central_card_items enable row level security;
revoke all on table public.central_card_items from public, anon, authenticated;
grant select on table public.central_card_items to authenticated;
create policy central_card_items_owner on public.central_card_items for select to authenticated
  using ((select public.central_can_access()) and owner_id=(select auth.uid()));

create function public.central_save_card_batch(p_id uuid,p_source text,p_month date,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); batch uuid; existing jsonb; canonical jsonb; n integer;
begin
  if who is null or not public.central_can_access() then raise exception 'card_no_access'; end if;
  if p_id is null or p_source is null or p_source not in ('c6','plan') or p_month is null
     or p_month not between date '2000-01-01' and date '2099-12-01' or extract(day from p_month)<>1
     or p_items is null or jsonb_typeof(p_items)<>'array' or octet_length(p_items::text)>450000 then raise exception 'card_bad_batch'; end if;
  n:=jsonb_array_length(p_items);
  if n<1 or n>1000 or (p_source='plan' and n>48) then raise exception 'card_bad_batch'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) as i(row) where jsonb_typeof(i.row)<>'array') then raise exception 'card_bad_batch'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) as i(row) where jsonb_array_length(i.row)<>6 or
       (p_source='plan' and ((i.row->>5)::integer is distinct from n or (i.row->>4)::integer not between 1 and n))) then raise exception 'card_bad_batch'; end if;
  if p_source='plan' and (select count(distinct (i.row->>4)::integer) from jsonb_array_elements(p_items) as i(row))<>n then raise exception 'card_bad_batch'; end if;
  select jsonb_agg(i.row order by i.row) into canonical from jsonb_array_elements(p_items) as i(row);
  perform pg_advisory_xact_lock(261230028);
  select b.id,b.items into batch,existing from central_private.card_batches b
   where b.owner_id=who and b.source=p_source and ((p_source='c6' and b.first_month=p_month) or (p_source='plan' and b.id=p_id and b.first_month=p_month));
  if batch is not null then
    if existing=canonical then return 0; end if;
    raise exception 'card_month_exists';
  end if;
  insert into central_private.card_batches values(p_id,who,p_source,p_month,canonical);
  insert into public.central_card_items(owner_id,batch_id,source,title,category,purchased_on,bill_month,amount_cents,part_no,parts_total)
    select who,p_id,p_source,btrim(i.row->>1),coalesce(i.row->>2,''),(i.row->>0)::date,
           case when p_source='c6' then p_month else (p_month+make_interval(months=>(i.row->>4)::integer-1))::date end,
           (i.row->>3)::integer,(i.row->>4)::integer,(i.row->>5)::integer
    from jsonb_array_elements(canonical) as i(row);
  return n;
end $$;
revoke all on function public.central_save_card_batch(uuid,text,date,jsonb) from public, anon, authenticated;
grant execute on function public.central_save_card_batch(uuid,text,date,jsonb) to authenticated;
