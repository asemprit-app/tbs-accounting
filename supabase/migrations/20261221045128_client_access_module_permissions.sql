-- Four client access modes; existing profiles retain their existing access_level.
alter table public.profiles drop constraint tbs_profiles_access_level_check;
alter table public.profiles add constraint tbs_profiles_access_level_check
 check ((role='staff' and access_level in ('admin','supervisor')) or (role='client' and access_level in ('portal','admin','invoicing','loyalty')));
alter table public.profiles alter column access_level set default 'portal';

-- Dedicated private schema is not exposed through the Data API.
create schema if not exists tbs_access;
revoke all on schema tbs_access from public, anon;
grant usage on schema tbs_access to authenticated;

create or replace function tbs_access.is_owner()
returns boolean language sql stable set search_path='' as $$
 select coalesce(auth.uid()='b6ea3040-f313-4a4d-a9d6-328e7397f7ce'::uuid
   and lower(coalesce(auth.jwt()->>'email',''))='asemprit@twelvestrategies.com'
   and public.tbs_is_supervisor(),false);
$$;
revoke all on function tbs_access.is_owner() from public,anon;
grant execute on function tbs_access.is_owner() to authenticated;

-- Owner-only profile writes; protect direct PostgREST writes as well as the API.
create policy tbs_owner_only_profile_insert on public.profiles as restrictive for insert to authenticated
 with check ((select tbs_access.is_owner()));
create policy tbs_owner_only_profile_update on public.profiles as restrictive for update to authenticated
 using ((select tbs_access.is_owner())) with check ((select tbs_access.is_owner()));
create policy tbs_owner_only_profile_delete on public.profiles as restrictive for delete to authenticated
 using ((select tbs_access.is_owner()));

-- Also enforce the owner rule on indirect authenticated writes (e.g. a definer RPC).
-- Server-side service_role provisioning still uses the explicitly authorized API.
create or replace function tbs_access.guard_profile_write()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not tbs_access.is_owner() then
  raise exception 'Only the TBS owner can grant or change client access' using errcode='42501';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function tbs_access.guard_profile_write() from public,anon,authenticated;
create trigger tbs_owner_profile_write_guard before insert or update or delete on public.profiles
 for each row execute function tbs_access.guard_profile_write();

-- Existing private workspace restrictions in has_client_access must continue to apply.
create or replace function tbs_access.module_allowed(p_client uuid,p_module text)
returns boolean language sql stable set search_path='' as $$
 select coalesce(public.has_client_access(p_client) and exists(
  select 1 from public.profiles p where p.id=auth.uid() and
   (p.role='staff' or
    (p.role='client' and p.client_id=p_client and
      (p_module='portal' or p.access_level=p_module)))
 ),false);
$$;
revoke all on function tbs_access.module_allowed(uuid,text) from public,anon;
grant execute on function tbs_access.module_allowed(uuid,text) to authenticated;

-- Every existing client-scoped table is staff-only unless explicitly assigned
-- to a module. Preserve separate private-workspace guards and permissive policies.
do $$
declare t record; m text;
begin
 for t in select c.table_name from information_schema.columns c join information_schema.tables b
 on b.table_schema=c.table_schema and b.table_name=c.table_name
 where c.table_schema='public' and c.column_name='client_id' and b.table_type='BASE TABLE'
 and c.table_name not in ('profiles','tbs_client_health_snapshots')
 loop
  m:=case
   when t.table_name=any(array['employees','payroll_runs','payroll_lines','services','leave_entries','leave_accrual_rules','leave_settings','tbs_check_print_profiles','tbs_payment_certifications','tbs_client_requests']) then 'admin'
   when t.table_name=any(array['invoices','customers','products']) then 'invoicing'
   when t.table_name=any(array['loyalty_programs','loyalty_rewards','loyalty_members','loyalty_ledger','loyalty_tickets']) then 'loyalty'
   else 'staff' end;
  execute format('drop policy if exists tbs_portal_only_guard on public.%I',t.table_name);
  execute format('create policy tbs_client_module_guard on public.%I as restrictive for all to authenticated using (tbs_access.module_allowed(client_id,%L)) with check (tbs_access.module_allowed(client_id,%L))',t.table_name,m,m);
 end loop;
end $$;

-- Invoicing clients may work only with their own invoices, contacts and catalog.
do $$
declare t text;
begin
 foreach t in array array['invoices','customers','products'] loop
  execute format('drop policy if exists %I on public.%I','tbs_staff_only_'||t,t);
  execute format('create policy tbs_invoicing_scope on public.%I as restrictive for all to authenticated using (tbs_access.module_allowed(client_id,''invoicing'')) with check (tbs_access.module_allowed(client_id,''invoicing''))',t);
 end loop;
end $$;

-- Client invoice operations must not change linked bank payments, synced services,
-- or closed months. TBS retains payment allocation, posting and invoice deletion.
create or replace function tbs_access.guard_client_invoice()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.tbs_is_staff() then
  if tg_op='DELETE' then return old; end if; return new;
 end if;
 if tg_op='DELETE' then raise exception 'Only TBS can delete invoices' using errcode='42501'; end if;
 if not tbs_access.module_allowed(new.client_id,'invoicing') then raise exception 'Not authorized' using errcode='42501'; end if;
 if coalesce(new.paid,0)<>0 or coalesce(new.payments,'[]'::jsonb)<>'[]'::jsonb
  or new.synced_client_id is not null or new.synced_service_id is not null or new.synced_at is not null
  or coalesce(new.status,'') not in ('Pending','Pendiente') then
  raise exception 'Only TBS can register payments or synchronize invoices' using errcode='42501';
 end if;
 if tg_op='UPDATE' then
  if old.client_id is distinct from new.client_id or old.id is distinct from new.id or old.number is distinct from new.number
   or coalesce(old.paid,0)<>0 or coalesce(old.payments,'[]'::jsonb)<>'[]'::jsonb
   or old.synced_client_id is not null or old.synced_service_id is not null or old.synced_at is not null
   or exists(select 1 from public.tbs_monthly_closes mc where mc.client_id=old.client_id
     and date_trunc('month',mc.period_start)::date=date_trunc('month',old.date)::date and mc.status='CLOSED')
  then raise exception 'Ask TBS to change a paid, linked or closed-period invoice' using errcode='42501'; end if;
 end if;
 if exists(select 1 from public.tbs_monthly_closes mc where mc.client_id=new.client_id
    and date_trunc('month',mc.period_start)::date=date_trunc('month',new.date)::date and mc.status='CLOSED') then
  raise exception 'Ask TBS to modify a closed period' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function tbs_access.guard_client_invoice() from public,anon,authenticated;
create trigger tbs_client_invoice_write_guard before insert or update or delete on public.invoices
 for each row execute function tbs_access.guard_client_invoice();

create or replace function tbs_access.guard_client_customer()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.tbs_is_staff() then
  if tg_op='DELETE' then return old; end if;return new;
 end if;
 if tg_op='DELETE' then
  if exists(select 1 from public.invoices i where i.client_id=old.client_id and i.client=old.name)
  then raise exception 'Ask TBS to remove a customer with invoices' using errcode='42501';end if;
  return old;
 end if;
 if not tbs_access.module_allowed(new.client_id,'invoicing') then raise exception 'Not authorized' using errcode='42501'; end if;
 if tg_op='INSERT' then
  if new.linked_client_id is not null then raise exception 'Only TBS can link workspaces' using errcode='42501'; end if;
 else
  if old.client_id is distinct from new.client_id or old.id is distinct from new.id or old.linked_client_id is distinct from new.linked_client_id
   or (old.name is distinct from new.name and exists(select 1 from public.invoices i where i.client_id=old.client_id and i.client=old.name))
  then raise exception 'Ask TBS to change linked customers or names on existing invoices' using errcode='42501';end if;
 end if;
 return new;
end $$;
revoke all on function tbs_access.guard_client_customer() from public,anon,authenticated;
create trigger tbs_client_customer_write_guard before insert or update or delete on public.customers
 for each row execute function tbs_access.guard_client_customer();

-- Mi negocio is available at every level. A definer helper verifies approved
-- closes without granting clients direct access to the Monthly Close table.
create or replace function tbs_access.approved_snapshot(p_client uuid,p_period date)
returns boolean language sql stable security definer set search_path='' as $$
 select tbs_access.module_allowed(p_client,'portal') and
  (p_period<date '2026-09-01' or exists(select 1 from public.tbs_monthly_closes mc
    where mc.client_id=p_client and date_trunc('month',mc.period_start)::date=p_period and mc.status='CLOSED'));
$$;
revoke all on function tbs_access.approved_snapshot(uuid,date) from public,anon;
grant execute on function tbs_access.approved_snapshot(uuid,date) to authenticated;
drop policy tbs_health_client_read on public.tbs_client_health_snapshots;
create policy tbs_health_client_read on public.tbs_client_health_snapshots for select to authenticated
 using (client_id=public.tbs_current_client_id() and data_complete and tbs_access.approved_snapshot(client_id,period_start));

-- Loyalty clients can see their own program, members and records, manage rewards,
-- calculate indicators and create cashier links. Financial posting stays staff-only.
do $$
declare t text;
begin
 foreach t in array array['loyalty_programs','loyalty_rewards','loyalty_members','loyalty_tickets','loyalty_ledger'] loop
  execute format('create policy tbs_loyalty_client_read on public.%I for select to authenticated using (tbs_access.module_allowed(client_id,''loyalty''))',t);
 end loop;
end $$;
create policy tbs_loyalty_client_reward_insert on public.loyalty_rewards for insert to authenticated
 with check (tbs_access.module_allowed(client_id,'loyalty') and exists(select 1 from public.loyalty_programs p where p.id=loyalty_rewards.program_id and p.client_id=loyalty_rewards.client_id));
create policy tbs_loyalty_client_reward_update on public.loyalty_rewards for update to authenticated
 using (tbs_access.module_allowed(client_id,'loyalty'))
 with check (tbs_access.module_allowed(client_id,'loyalty') and exists(select 1 from public.loyalty_programs p where p.id=loyalty_rewards.program_id and p.client_id=loyalty_rewards.client_id));

create or replace function public.loyalty_staff_create_device(p_program uuid,p_label text)
returns text language plpgsql security definer set search_path='' as $$
declare v_key text; p public.loyalty_programs;
begin
 select * into p from public.loyalty_programs where id=p_program;
 if not found or not tbs_access.module_allowed(p.client_id,'loyalty') then raise exception 'Not authorized' using errcode='42501';end if;
 v_key:=public.tbs_loyalty_secret();
 insert into public.loyalty_devices(client_id,program_id,label,key_hash)
  values(p.client_id,p.id,left(coalesce(nullif(trim(p_label),''),'Caja'),100),public.tbs_loyalty_hash(v_key));
 return v_key;
end $$;
CREATE OR REPLACE FUNCTION public.loyalty_monthly_summary(p_client uuid, p_period date, p_total_sales numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
 p public.loyalty_programs; tz constant text:='America/Puerto_Rico';
 v_start timestamptz; v_end timestamptz; v_prev timestamptz;
 members_total int; new_members int; active_m int; repeat_m int; prev_active int; retained int;
 issued int; redeemed int; expired int; outstanding int; redeem_count int;
 redemption_cost numeric; tickets_total numeric; identified numeric; base numeric; liability numeric;
begin
 if not tbs_access.module_allowed(p_client,'loyalty') then raise exception 'Not authorized' using errcode='42501'; end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.loyalty_publish_kpis(p_client uuid, p_period date, p_total_sales numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare s jsonb; r record; v_metric uuid;
begin
 if not public.tbs_is_staff() or not public.has_client_access(p_client) then raise exception 'Staff only' using errcode='42501'; end if;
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
end $function$;

revoke all on function public.loyalty_staff_create_device(uuid,text),public.loyalty_monthly_summary(uuid,date,numeric),public.loyalty_publish_kpis(uuid,date,numeric) from public,anon;
grant execute on function public.loyalty_staff_create_device(uuid,text),public.loyalty_monthly_summary(uuid,date,numeric),public.loyalty_publish_kpis(uuid,date,numeric) to authenticated;
