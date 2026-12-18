-- Twelve Business Loyalty Program (TBLP) - MVP
-- Staff manage programs through RLS. Cashiers and end customers use only the
-- SECURITY DEFINER functions below (anon key): no table is readable by anon.
-- Time zone used for "day" and "month" boundaries: America/Puerto_Rico.

create table if not exists public.loyalty_programs (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null unique references public.clients(id) on delete cascade,
 name text not null check (char_length(trim(name)) between 2 and 100),
 industry text not null default 'retail' check (industry in ('retail','restaurant','medical','service','gym')),
 earn_mode text not null default 'per_amount' check (earn_mode in ('per_amount','per_visit')),
 earn_rate numeric(10,4) not null default 1 check (earn_rate>0 and earn_rate<=10000),
 welcome_bonus integer not null default 0 check (welcome_bonus between 0 and 10000),
 value_per_point numeric(10,4) not null default 0.05 check (value_per_point>=0 and value_per_point<=100),
 daily_cap_points integer not null default 500 check (daily_cap_points between 1 and 100000),
 tiers jsonb not null default '[{"name":"Bronce","min":0},{"name":"Plata","min":300},{"name":"Oro","min":800}]'::jsonb
   check (jsonb_typeof(tiers)='array' and jsonb_array_length(tiers) between 1 and 6),
 liability_gl text,
 expense_gl text,
 public_slug text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,10),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(id,client_id)
);

create table if not exists public.loyalty_rewards (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null,
 program_id uuid not null,
 name text not null check (char_length(trim(name)) between 2 and 100),
 points_cost integer not null check (points_cost between 1 and 1000000),
 cash_cost numeric(12,2) not null default 0 check (cash_cost>=0),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(id,program_id),
 foreign key (program_id,client_id) references public.loyalty_programs(id,client_id) on delete cascade
);

create table if not exists public.loyalty_members (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null,
 program_id uuid not null,
 name text not null check (char_length(trim(name)) between 2 and 80),
 phone text not null check (phone ~ '^[0-9]{7,15}$'),
 token_hash bytea not null unique,
 consent_at timestamptz not null,
 joined_at timestamptz not null default now(),
 unique(program_id,phone),
 unique(id,program_id),
 foreign key (program_id,client_id) references public.loyalty_programs(id,client_id) on delete cascade
);

create table if not exists public.loyalty_devices (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null,
 program_id uuid not null,
 label text not null check (char_length(trim(label)) between 2 and 60),
 key_hash bytea not null unique,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 last_used_at timestamptz,
 foreign key (program_id,client_id) references public.loyalty_programs(id,client_id) on delete cascade
);

create table if not exists public.loyalty_tickets (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null,
 program_id uuid not null,
 code text not null unique check (code ~ '^[A-Z0-9]{8,20}$'),
 amount numeric(12,2) not null default 0 check (amount>=0 and amount<=1000000),
 source text not null default 'cashier' check (source in ('cashier','pos_csv','pos_api','demo')),
 device_id uuid references public.loyalty_devices(id) on delete set null,
 created_at timestamptz not null default now(),
 claimed_by uuid,
 claimed_at timestamptz,
 unique(id,program_id),
 foreign key (program_id,client_id) references public.loyalty_programs(id,client_id) on delete cascade,
 foreign key (claimed_by,program_id) references public.loyalty_members(id,program_id) on delete restrict,
 check ((claimed_by is null)=(claimed_at is null))
);

create table if not exists public.loyalty_ledger (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null,
 program_id uuid not null,
 member_id uuid not null,
 kind text not null check (kind in ('earn','welcome','redeem','expire','adjust')),
 points integer not null check (points<>0),
 ticket_id uuid,
 reward_id uuid,
 cash_cost numeric(12,2) not null default 0 check (cash_cost>=0),
 note text not null default '' check (char_length(note)<=300),
 created_at timestamptz not null default now(),
 check ((kind in ('earn','welcome') and points>0) or (kind in ('redeem','expire') and points<0) or kind='adjust'),
 foreign key (member_id,program_id) references public.loyalty_members(id,program_id) on delete restrict,
 foreign key (program_id,client_id) references public.loyalty_programs(id,client_id) on delete cascade,
 foreign key (ticket_id,program_id) references public.loyalty_tickets(id,program_id) on delete set null (ticket_id),
 foreign key (reward_id,program_id) references public.loyalty_rewards(id,program_id) on delete set null (reward_id)
);

create table if not exists public.loyalty_period_closes (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.clients(id) on delete cascade,
 period_month date not null check (period_month=date_trunc('month',period_month)::date),
 summary jsonb not null,
 liability_amount numeric(14,2) not null,
 delta_amount numeric(14,2) not null,
 je_id text,
 kpis_published boolean not null default false,
 posted_at timestamptz not null default now(),
 posted_by uuid default auth.uid(),
 unique(client_id,period_month)
);

create index if not exists loyalty_ledger_member_idx on public.loyalty_ledger(member_id,created_at);
create index if not exists loyalty_ledger_program_time_idx on public.loyalty_ledger(program_id,created_at);
create index if not exists loyalty_tickets_program_time_idx on public.loyalty_tickets(program_id,created_at);
create index if not exists loyalty_members_program_idx on public.loyalty_members(program_id,joined_at);

do $$
declare t text;
begin
 foreach t in array array['loyalty_programs','loyalty_rewards','loyalty_members','loyalty_devices','loyalty_tickets','loyalty_ledger','loyalty_period_closes'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('drop policy if exists %I on public.%I',t||'_staff',t);
  execute format('create policy %I on public.%I for all to authenticated using (public.tbs_is_staff()) with check (public.tbs_is_staff())',t||'_staff',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 end loop;
end $$;

-- Member balances for the staff screen. security_invoker keeps the staff-only RLS of the base tables.
create or replace view public.loyalty_member_balances with (security_invoker=true) as
 select m.id as member_id,m.client_id,m.program_id,m.name,m.phone,m.joined_at,
        coalesce(sum(l.points),0)::int as balance,
        coalesce(sum(l.points) filter (where l.points>0),0)::int as lifetime,
        max(l.created_at) filter (where l.kind='earn') as last_earn_at
 from public.loyalty_members m left join public.loyalty_ledger l on l.member_id=m.id
 group by m.id;
revoke all on public.loyalty_member_balances from public,anon,authenticated;
grant select on public.loyalty_member_balances to authenticated;

-- ---------------------------------------------------------------- helpers
create or replace function public.tbs_loyalty_hash(p_secret text)
returns bytea language sql immutable set search_path=public as $$
 select sha256(convert_to(coalesce(p_secret,''),'UTF8'))
$$;

create or replace function public.tbs_loyalty_secret()
returns text language sql volatile set search_path=public as $$
 select replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','')
$$;

create or replace function public.tbs_loyalty_points(p_mode text,p_rate numeric,p_amount numeric)
returns integer language sql immutable set search_path=public as $$
 select case when p_mode='per_visit' then floor(p_rate)::int
        else floor(coalesce(p_amount,0)*p_rate)::int end
$$;

create or replace function public.tbs_loyalty_tier(p_tiers jsonb,p_lifetime integer)
returns text language sql immutable set search_path=public as $$
 select coalesce((select t->>'name' from jsonb_array_elements(p_tiers) t
   where (t->>'min')::int<=p_lifetime order by (t->>'min')::int desc limit 1),'')
$$;

create or replace function public.tbs_loyalty_next_tier(p_tiers jsonb,p_lifetime integer)
returns jsonb language sql immutable set search_path=public as $$
 select (select jsonb_build_object('name',t->>'name','min',(t->>'min')::int)
   from jsonb_array_elements(p_tiers) t
   where (t->>'min')::int>p_lifetime order by (t->>'min')::int asc limit 1)
$$;

create or replace function public.tbs_loyalty_card(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare m public.loyalty_members; p public.loyalty_programs; bal int; life int;
begin
 select * into m from public.loyalty_members where id=p_member;
 select * into p from public.loyalty_programs where id=m.program_id;
 select coalesce(sum(points),0),coalesce(sum(points) filter (where points>0),0) into bal,life
   from public.loyalty_ledger where member_id=m.id;
 return jsonb_build_object(
  'member',jsonb_build_object('name',m.name,'joined_at',m.joined_at),
  'program',jsonb_build_object('name',p.name,'slug',p.public_slug,'earn_mode',p.earn_mode,'earn_rate',p.earn_rate),
  'balance',bal,'lifetime',life,
  'tier',public.tbs_loyalty_tier(p.tiers,life),
  'next_tier',public.tbs_loyalty_next_tier(p.tiers,life),
  'rewards',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'points_cost',r.points_cost,'affordable',bal>=r.points_cost) order by r.points_cost)
     from public.loyalty_rewards r where r.program_id=p.id and r.active),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(jsonb_build_object('kind',h.kind,'points',h.points,'at',h.created_at) order by h.created_at desc)
     from (select kind,points,created_at from public.loyalty_ledger where member_id=m.id order by created_at desc limit 10) h),'[]'::jsonb));
end $$;

create or replace function public.tbs_loyalty_device(p_key text)
returns public.loyalty_devices language plpgsql security definer set search_path=public as $$
declare d public.loyalty_devices;
begin
 select * into d from public.loyalty_devices where key_hash=public.tbs_loyalty_hash(p_key) and active;
 if not found then raise exception 'TBLP:DEVICE_INVALID'; end if;
 update public.loyalty_devices set last_used_at=now() where id=d.id;
 return d;
end $$;

-- ------------------------------------------------- public (anon) functions
create or replace function public.loyalty_public_program(p_slug text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare p public.loyalty_programs;
begin
 select * into p from public.loyalty_programs where public_slug=p_slug and active;
 if not found then raise exception 'TBLP:PROGRAM_NOT_FOUND'; end if;
 return jsonb_build_object('name',p.name,'earn_mode',p.earn_mode,'earn_rate',p.earn_rate,'welcome_bonus',p.welcome_bonus,
  'rewards',coalesce((select jsonb_agg(jsonb_build_object('name',r.name,'points_cost',r.points_cost) order by r.points_cost)
     from public.loyalty_rewards r where r.program_id=p.id and r.active),'[]'::jsonb));
end $$;

create or replace function public.loyalty_public_ticket(p_code text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare t public.loyalty_tickets; p public.loyalty_programs;
begin
 select * into t from public.loyalty_tickets where code=upper(trim(p_code));
 if not found then raise exception 'TBLP:TICKET_NOT_FOUND'; end if;
 select * into p from public.loyalty_programs where id=t.program_id and active;
 if not found then raise exception 'TBLP:PROGRAM_NOT_FOUND'; end if;
 return jsonb_build_object('slug',p.public_slug,'program_name',p.name,'claimed',t.claimed_by is not null,
  'points',public.tbs_loyalty_points(p.earn_mode,p.earn_rate,t.amount));
end $$;

create or replace function public.loyalty_register(p_slug text,p_name text,p_phone text,p_consent boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.loyalty_programs; v_phone text:=regexp_replace(coalesce(p_phone,''),'\D','','g');
        v_token text:=public.tbs_loyalty_secret(); v_id uuid;
begin
 if p_consent is distinct from true then raise exception 'TBLP:CONSENT_REQUIRED'; end if;
 if char_length(trim(coalesce(p_name,''))) not between 2 and 80 then raise exception 'TBLP:NAME_INVALID'; end if;
 if v_phone !~ '^[0-9]{7,15}$' then raise exception 'TBLP:PHONE_INVALID'; end if;
 select * into p from public.loyalty_programs where public_slug=p_slug and active;
 if not found then raise exception 'TBLP:PROGRAM_NOT_FOUND'; end if;
 begin
  insert into public.loyalty_members(client_id,program_id,name,phone,token_hash,consent_at)
  values(p.client_id,p.id,trim(p_name),v_phone,public.tbs_loyalty_hash(v_token),now()) returning id into v_id;
 exception when unique_violation then raise exception 'TBLP:ALREADY_REGISTERED';
 end;
 if p.welcome_bonus>0 then
  insert into public.loyalty_ledger(client_id,program_id,member_id,kind,points,note)
  values(p.client_id,p.id,v_id,'welcome',p.welcome_bonus,'Bono de bienvenida');
 end if;
 return jsonb_build_object('token',v_token)||public.tbs_loyalty_card(v_id);
end $$;

create or replace function public.loyalty_member_card(p_token text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_id uuid;
begin
 select id into v_id from public.loyalty_members where token_hash=public.tbs_loyalty_hash(p_token);
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 return public.tbs_loyalty_card(v_id);
end $$;

create or replace function public.loyalty_claim_ticket(p_token text,p_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare m public.loyalty_members; p public.loyalty_programs; t public.loyalty_tickets; pts int; recent int;
begin
 select * into m from public.loyalty_members where token_hash=public.tbs_loyalty_hash(p_token) for update;
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 select * into p from public.loyalty_programs where id=m.program_id and active;
 if not found then raise exception 'TBLP:PROGRAM_NOT_FOUND'; end if;
 select * into t from public.loyalty_tickets where code=upper(trim(p_code)) and program_id=m.program_id for update;
 if not found then raise exception 'TBLP:TICKET_NOT_FOUND'; end if;
 if t.claimed_by is not null then raise exception 'TBLP:TICKET_ALREADY_CLAIMED'; end if;
 if t.created_at<now()-interval '30 days' then raise exception 'TBLP:TICKET_EXPIRED'; end if;
 pts:=public.tbs_loyalty_points(p.earn_mode,p.earn_rate,t.amount);
 if pts<=0 then raise exception 'TBLP:NO_POINTS'; end if;
 select coalesce(sum(points),0) into recent from public.loyalty_ledger
  where member_id=m.id and kind='earn' and created_at>now()-interval '24 hours';
 if recent+pts>p.daily_cap_points then raise exception 'TBLP:DAILY_CAP_REACHED'; end if;
 update public.loyalty_tickets set claimed_by=m.id,claimed_at=now() where id=t.id;
 insert into public.loyalty_ledger(client_id,program_id,member_id,kind,points,ticket_id,note)
 values(p.client_id,p.id,m.id,'earn',pts,t.id,'Recibo '||t.code);
 return jsonb_build_object('earned',pts)||public.tbs_loyalty_card(m.id);
end $$;

-- ------------------------------------------------ cashier (device key) functions
create or replace function public.loyalty_cashier_create_ticket(p_device_key text,p_amount numeric default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d public.loyalty_devices; p public.loyalty_programs; v_code text; v_amount numeric(12,2);
begin
 d:=public.tbs_loyalty_device(p_device_key);
 select * into p from public.loyalty_programs where id=d.program_id and active;
 if not found then raise exception 'TBLP:PROGRAM_NOT_FOUND'; end if;
 if p.earn_mode='per_amount' and (p_amount is null or p_amount<=0 or p_amount>100000) then raise exception 'TBLP:AMOUNT_INVALID'; end if;
 v_amount:=case when p.earn_mode='per_amount' then round(p_amount,2) else coalesce(round(p_amount,2),0) end;
 v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.loyalty_tickets(client_id,program_id,code,amount,source,device_id)
 values(p.client_id,p.id,v_code,v_amount,'cashier',d.id);
 return jsonb_build_object('code',v_code,'amount',v_amount,'points',public.tbs_loyalty_points(p.earn_mode,p.earn_rate,v_amount),'program',p.name,'slug',p.public_slug);
end $$;

create or replace function public.loyalty_cashier_lookup(p_device_key text,p_member_token text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d public.loyalty_devices; m public.loyalty_members;
begin
 d:=public.tbs_loyalty_device(p_device_key);
 select * into m from public.loyalty_members where token_hash=public.tbs_loyalty_hash(p_member_token) and program_id=d.program_id;
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 return public.tbs_loyalty_card(m.id);
end $$;

create or replace function public.loyalty_cashier_redeem(p_device_key text,p_member_token text,p_reward uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d public.loyalty_devices; m public.loyalty_members; r public.loyalty_rewards; bal int;
begin
 d:=public.tbs_loyalty_device(p_device_key);
 select * into m from public.loyalty_members where token_hash=public.tbs_loyalty_hash(p_member_token) and program_id=d.program_id for update;
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 select * into r from public.loyalty_rewards where id=p_reward and program_id=d.program_id and active;
 if not found then raise exception 'TBLP:REWARD_INVALID'; end if;
 select coalesce(sum(points),0) into bal from public.loyalty_ledger where member_id=m.id;
 if bal<r.points_cost then raise exception 'TBLP:INSUFFICIENT_POINTS'; end if;
 insert into public.loyalty_ledger(client_id,program_id,member_id,kind,points,reward_id,cash_cost,note)
 values(d.client_id,d.program_id,m.id,'redeem',-r.points_cost,r.id,r.cash_cost,r.name);
 return jsonb_build_object('redeemed',r.name)||public.tbs_loyalty_card(m.id);
end $$;

-- ----------------------------------------------------------- staff functions
create or replace function public.loyalty_staff_create_device(p_program uuid,p_label text)
returns text language plpgsql security definer set search_path=public as $$
declare v_key text:=public.tbs_loyalty_secret(); p public.loyalty_programs;
begin
 if not public.tbs_is_staff() then raise exception 'Staff only'; end if;
 select * into p from public.loyalty_programs where id=p_program;
 if not found then raise exception 'TBLP:PROGRAM_NOT_FOUND'; end if;
 insert into public.loyalty_devices(client_id,program_id,label,key_hash) values(p.client_id,p.id,p_label,public.tbs_loyalty_hash(v_key));
 return v_key;
end $$;

create or replace function public.loyalty_staff_reissue_member_token(p_member uuid)
returns text language plpgsql security definer set search_path=public as $$
declare v_token text:=public.tbs_loyalty_secret();
begin
 if not public.tbs_is_staff() then raise exception 'Staff only'; end if;
 update public.loyalty_members set token_hash=public.tbs_loyalty_hash(v_token) where id=p_member;
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 return v_token;
end $$;

create or replace function public.loyalty_monthly_summary(p_client uuid,p_period date,p_total_sales numeric default null)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare
 p public.loyalty_programs; tz constant text:='America/Puerto_Rico';
 v_start timestamptz; v_end timestamptz; v_prev timestamptz;
 members_total int; new_members int; active_m int; repeat_m int; prev_active int; retained int;
 issued int; redeemed int; expired int; outstanding int; redeem_count int;
 redemption_cost numeric; tickets_total numeric; identified numeric; base numeric; liability numeric;
begin
 if not public.tbs_is_staff() then raise exception 'Staff only'; end if;
 if p_period is null or extract(day from p_period)<>1 then raise exception 'First day of month required'; end if;
 select * into p from public.loyalty_programs where client_id=p_client;
 if not found then raise exception 'TBLP:PROGRAM_NOT_FOUND'; end if;
 v_start:=p_period::timestamp at time zone tz;
 v_end:=(p_period+interval '1 month')::timestamp at time zone tz;
 v_prev:=(p_period-interval '1 month')::timestamp at time zone tz;
 select count(*) into members_total from public.loyalty_members where program_id=p.id and joined_at<v_end;
 select count(*) into new_members from public.loyalty_members where program_id=p.id and joined_at>=v_start and joined_at<v_end;
 select count(distinct member_id) into active_m from public.loyalty_ledger
   where program_id=p.id and kind='earn' and created_at>=v_start and created_at<v_end;
 select count(*) into repeat_m from (select member_id from public.loyalty_ledger
   where program_id=p.id and kind='earn' and created_at>=v_start and created_at<v_end
   group by member_id having count(distinct (created_at at time zone tz)::date)>=2) x;
 select count(distinct member_id) into prev_active from public.loyalty_ledger
   where program_id=p.id and kind='earn' and created_at>=v_prev and created_at<v_start;
 select count(distinct a.member_id) into retained from public.loyalty_ledger a
   where a.program_id=p.id and a.kind='earn' and a.created_at>=v_start and a.created_at<v_end
     and exists(select 1 from public.loyalty_ledger b where b.member_id=a.member_id and b.kind='earn' and b.created_at>=v_prev and b.created_at<v_start);
 select coalesce(sum(points) filter (where points>0),0),coalesce(-sum(points) filter (where kind='redeem'),0),
        coalesce(-sum(points) filter (where kind='expire'),0),coalesce(count(*) filter (where kind='redeem'),0),
        coalesce(sum(cash_cost) filter (where kind='redeem'),0)
   into issued,redeemed,expired,redeem_count,redemption_cost
   from public.loyalty_ledger where program_id=p.id and created_at>=v_start and created_at<v_end;
 select coalesce(sum(points),0) into outstanding from public.loyalty_ledger where program_id=p.id and created_at<v_end;
 select coalesce(sum(amount),0),coalesce(sum(amount) filter (where claimed_by is not null),0) into tickets_total,identified
   from public.loyalty_tickets where program_id=p.id and created_at>=v_start and created_at<v_end;
 base:=coalesce(p_total_sales,tickets_total);
 liability:=round(outstanding*p.value_per_point,2);
 return jsonb_build_object(
  'period',p_period,'program',p.name,'value_per_point',p.value_per_point,
  'members_total',members_total,'new_members',new_members,'active_members',active_m,
  'repeat_members',repeat_m,'repeat_pct',case when active_m>0 then round(repeat_m*100.0/active_m,1) end,
  'prev_active_members',prev_active,'retained_members',retained,
  'retention_pct',case when prev_active>0 then round(retained*100.0/prev_active,1) end,
  'points_issued',issued,'points_redeemed',redeemed,'points_expired',expired,'outstanding_points',outstanding,
  'liability_amount',liability,'redeem_count',redeem_count,
  'redemption_rate_pct',case when issued>0 then round(redeemed*100.0/issued,1) end,
  'redemption_cost',round(redemption_cost,2),
  'tickets_total',round(tickets_total,2),'identified_sales',round(identified,2),
  'sales_base',round(base,2),'sales_base_source',case when p_total_sales is null then 'tickets' else 'engine' end,
  'identified_pct',case when base>0 then round(identified*100.0/base,1) end,
  'program_cost_pct',case when base>0 then round(redemption_cost*100.0/base,2) end);
end $$;

create or replace function public.loyalty_publish_kpis(p_client uuid,p_period date,p_total_sales numeric default null)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare s jsonb; r record; v_metric uuid;
begin
 s:=public.loyalty_monthly_summary(p_client,p_period,p_total_sales);
 for r in select * from (values
   ('TBLP - Miembros activos','miembros','last',s->>'active_members'),
   ('TBLP - Ventas identificadas','%','average',s->>'identified_pct'),
   ('TBLP - Recompra de miembros','%','average',s->>'repeat_pct'),
   ('TBLP - Retencion de miembros','%','average',s->>'retention_pct'),
   ('TBLP - Tasa de canje','%','average',s->>'redemption_rate_pct'),
   ('TBLP - Puntos en circulacion','puntos','last',s->>'outstanding_points'),
   ('TBLP - Costo de canjes','USD','sum',s->>'redemption_cost')
  ) as v(name,unit,aggregation,val) where val is not null loop
  insert into public.tbs_operational_metrics(client_id,name,unit,aggregation,description)
  values(p_client,r.name,r.unit,r.aggregation,'Generado por Twelve Business Loyalty Program')
  on conflict (client_id,name) do update set active=true
  returning id into v_metric;
  insert into public.tbs_operational_metric_values(client_id,metric_id,period_month,value,notes)
  values(p_client,v_metric,p_period,r.val::numeric,'TBLP')
  on conflict (metric_id,period_month) do update set value=excluded.value,notes=excluded.notes;
 end loop;
 insert into public.loyalty_period_closes(client_id,period_month,summary,liability_amount,delta_amount,kpis_published)
 values(p_client,p_period,s,(s->>'liability_amount')::numeric,0,true)
 on conflict (client_id,period_month) do update set summary=excluded.summary,kpis_published=true;
 return s;
end $$;

do $$
declare f text;
begin
 foreach f in array array[
  'tbs_loyalty_hash(text)','tbs_loyalty_secret()','tbs_loyalty_points(text,numeric,numeric)','tbs_loyalty_tier(jsonb,integer)',
  'tbs_loyalty_next_tier(jsonb,integer)','tbs_loyalty_card(uuid)','tbs_loyalty_device(text)',
  'loyalty_public_program(text)','loyalty_public_ticket(text)','loyalty_register(text,text,text,boolean)','loyalty_member_card(text)',
  'loyalty_claim_ticket(text,text)','loyalty_cashier_create_ticket(text,numeric)','loyalty_cashier_lookup(text,text)',
  'loyalty_cashier_redeem(text,text,uuid)','loyalty_staff_create_device(uuid,text)','loyalty_staff_reissue_member_token(uuid)',
  'loyalty_monthly_summary(uuid,date,numeric)','loyalty_publish_kpis(uuid,date,numeric)'] loop
  execute format('revoke all on function public.%s from public,anon,authenticated',f);
 end loop;
 foreach f in array array[
  'loyalty_public_program(text)','loyalty_public_ticket(text)','loyalty_register(text,text,text,boolean)','loyalty_member_card(text)',
  'loyalty_claim_ticket(text,text)','loyalty_cashier_create_ticket(text,numeric)','loyalty_cashier_lookup(text,text)',
  'loyalty_cashier_redeem(text,text,uuid)'] loop
  execute format('grant execute on function public.%s to anon,authenticated',f);
 end loop;
 foreach f in array array[
  'loyalty_staff_create_device(uuid,text)','loyalty_staff_reissue_member_token(uuid)','loyalty_monthly_summary(uuid,date,numeric)','loyalty_publish_kpis(uuid,date,numeric)'] loop
  execute format('grant execute on function public.%s to authenticated',f);
 end loop;
end $$;
