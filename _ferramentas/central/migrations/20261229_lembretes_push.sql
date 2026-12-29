-- Instalação isolada; não grava em Trabalhos ou no Financeiro.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table central_private.push_devices (
  endpoint text primary key check (length(endpoint) between 20 and 1900),
  owner_id uuid not null references central_private.owner_account(user_id) on delete cascade,
  keys jsonb not null,
  active boolean not null default true,
  last_test_at timestamptz,
  last_claimed_on date
);
alter table central_private.push_devices enable row level security;
revoke all on table central_private.push_devices from public, anon, authenticated, service_role;

create function public.central_push_vapid(p_candidate jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pair jsonb;
begin
  perform pg_advisory_xact_lock(260129091);
  select decrypted_secret::jsonb into pair from vault.decrypted_secrets where name='central_push_vapid';
  if pair is null and p_candidate is not null then
    if coalesce(p_candidate->>'publicKey','') !~ '^[A-Za-z0-9_-]{87}$' or
       coalesce(p_candidate->>'privateKey','') !~ '^[A-Za-z0-9_-]{43}$' then
      raise exception 'invalid key pair';
    end if;
    perform vault.create_secret(p_candidate::text, 'central_push_vapid');
    pair := p_candidate;
  end if;
  return pair;
end $$;

create function public.central_push_device(p_owner uuid, p_action text, p_endpoint text, p_keys jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved jsonb;
begin
  if not exists(select 1 from central_private.owner_account where user_id=p_owner) then
    raise exception 'not the owner';
  end if;
  case p_action
    when 'save' then
      if p_keys is null or coalesce(p_keys->>'p256dh','') !~ '^[A-Za-z0-9_-]{87}$' or
         coalesce(p_keys->>'auth','') !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'invalid subscription'; end if;
      perform pg_advisory_xact_lock(260129092);
      if (select count(*) from central_private.push_devices where owner_id=p_owner and active and endpoint<>p_endpoint)>=8 then
        raise exception 'device limit reached';
      end if;
      insert into central_private.push_devices(endpoint, owner_id, keys) values(p_endpoint,p_owner,p_keys)
        on conflict(endpoint) do update set active=true, keys=excluded.keys where push_devices.owner_id=p_owner;
      return 'true'::jsonb;
    when 'status' then
      return to_jsonb(exists(select 1 from central_private.push_devices where owner_id=p_owner and endpoint=p_endpoint and active));
    when 'disable' then
      update central_private.push_devices set active=false where owner_id=p_owner and endpoint=p_endpoint;
      return 'true'::jsonb;
    when 'test' then
      update central_private.push_devices set last_test_at=clock_timestamp()
        where owner_id=p_owner and endpoint=p_endpoint and active
          and (last_test_at is null or last_test_at < clock_timestamp()-interval '30 seconds')
        returning jsonb_build_object('endpoint',endpoint,'keys',keys) into saved;
      return saved;
    else raise exception 'invalid action';
  end case;
end $$;

-- Uma única reserva por dispositivo e data, inclusive em execuções concorrentes.
create function central_private.claim_push_devices(p_date date)
returns table (owner_id uuid, endpoint text, keys jsonb) language sql set search_path = '' as $$
  update central_private.push_devices as d set last_claimed_on=p_date
  where d.active and (d.last_claimed_on is null or d.last_claimed_on < p_date)
  and exists (select 1 from public.central_jobs j where j.owner_id=d.owner_id and j.due_on=p_date
    and j.stage not in ('delivered','canceled'))
  returning d.owner_id,d.endpoint,d.keys;
$$;

-- A fila HTTP recebe apenas um identificador de uso único, nunca uma chave permanente.
create table central_private.push_dispatch_ticket (
  singleton boolean primary key default true check(singleton),
  nonce uuid not null,
  expires_at timestamptz not null,
  consumed boolean not null default false
);
alter table central_private.push_dispatch_ticket enable row level security;
revoke all on table central_private.push_dispatch_ticket from public, anon, authenticated, service_role;

create function public.central_push_claim(p_dispatch uuid)
returns table (owner_id uuid, endpoint text, keys jsonb) language plpgsql security definer set search_path = '' as $$
declare local_now timestamp := timezone('America/Maceio',clock_timestamp());
begin
  update central_private.push_dispatch_ticket set consumed=true
    where nonce=p_dispatch and not consumed and expires_at>clock_timestamp();
  if not found then raise exception 'unauthorized' using errcode='42501'; end if;
  if local_now::time >= time '09:00' and local_now::time < time '09:20' then
    return query select * from central_private.claim_push_devices(local_now::date);
  end if;
end $$;

create function central_private.enqueue_deadline_push()
returns bigint language plpgsql set search_path = '' as $$
declare ticket uuid := gen_random_uuid();
begin
  insert into central_private.push_dispatch_ticket(nonce,expires_at) values(ticket,clock_timestamp()+interval '90 seconds')
    on conflict(singleton) do update set nonce=excluded.nonce,expires_at=excluded.expires_at,consumed=false;
  return net.http_post(
    url := 'https://oemarblsgipnepmcszcb.supabase.co/functions/v1/central-deadline-push',
    body := '{"action":"dispatch"}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','X-Central-Dispatch',ticket),
    timeout_milliseconds := 15000
  );
end $$;

revoke all on function public.central_push_vapid(jsonb), public.central_push_device(uuid,text,text,jsonb), public.central_push_claim(uuid) from public, anon, authenticated, service_role;
grant execute on function public.central_push_vapid(jsonb), public.central_push_device(uuid,text,text,jsonb), public.central_push_claim(uuid) to service_role;
revoke all on function central_private.claim_push_devices(date), central_private.enqueue_deadline_push() from public, anon, authenticated, service_role;
