-- CFO-only internal screens; preserve client module permissions and daily staff work.
-- The existing owner helper verifies the authorized CFO's user ID, email and supervisor profile.
create policy tbs_cfo_portal_internal_guard on public.tbs_client_health_snapshots
 as restrictive for all to authenticated
 using ((select tbs_access.is_owner()) or public.tbs_is_client_for(client_id))
 with check ((select tbs_access.is_owner()) or public.tbs_is_client_for(client_id));

-- Clients retain their assigned loyalty access. Only the CFO may use staff
-- loyalty functionality. All non-loyalty module permissions are unchanged.
create or replace function tbs_access.module_allowed(p_client uuid,p_module text)
returns boolean language sql stable set search_path='' as $$
 select coalesce(public.has_client_access(p_client) and exists(
  select 1 from public.profiles p where p.id=auth.uid() and
   ((p.role='staff' and (p_module is distinct from 'loyalty' or tbs_access.is_owner())) or
    (p.role='client' and p.client_id=p_client and
      (p_module='portal' or p.access_level=p_module)))
 ),false);
$$;
revoke all on function tbs_access.module_allowed(uuid,text) from public,anon;
grant execute on function tbs_access.module_allowed(uuid,text) to authenticated;

-- These three loyalty tables were internal staff-only, not part of client access.
-- Restrict them to the same verified CFO, but leave public token-based QR and
-- cashier functions unchanged.
create policy tbs_cfo_loyalty_devices_guard on public.loyalty_devices
 as restrictive for all to authenticated using ((select tbs_access.is_owner()))
 with check ((select tbs_access.is_owner()));
create policy tbs_cfo_loyalty_closes_guard on public.loyalty_period_closes
 as restrictive for all to authenticated using ((select tbs_access.is_owner()))
 with check ((select tbs_access.is_owner()));
create policy tbs_cfo_loyalty_edits_guard on public.loyalty_member_edits
 as restrictive for all to authenticated using ((select tbs_access.is_owner()))
 with check ((select tbs_access.is_owner()));

-- Separate all-client Check Templates administration from per-client templates
-- used in Payroll & Services. Existing operational check printing is untouched.
create or replace function public.tbs_cfo_check_templates()
returns table(client_id uuid,library jsonb,updated_at timestamptz)
language plpgsql stable security invoker set search_path='' as $$
begin
 if not tbs_access.is_owner() then raise exception 'CFO only' using errcode='42501';end if;
 return query select p.client_id,p.library,p.updated_at
 from public.tbs_check_print_profiles p order by p.updated_at desc;
end $$;
revoke all on function public.tbs_cfo_check_templates() from public,anon;
grant execute on function public.tbs_cfo_check_templates() to authenticated;

CREATE OR REPLACE FUNCTION public.loyalty_staff_reissue_member_token(p_member uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_token text:=public.tbs_loyalty_secret();
begin
 if not tbs_access.is_owner() then raise exception 'CFO only' using errcode='42501'; end if;
 update public.loyalty_members set token_hash=public.tbs_loyalty_hash(v_token) where id=p_member;
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 return v_token;
end $function$
;

CREATE OR REPLACE FUNCTION public.loyalty_staff_update_member(p_member uuid, p_name text, p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 m public.loyalty_members;
 v_email text:=lower(coalesce(auth.jwt()->>'email',''));
 v_name text:=trim(coalesce(p_name,''));
 v_phone text:=regexp_replace(coalesce(p_phone,''),'\D','','g');
begin
 if not tbs_access.is_owner() then raise exception 'TBLP:NOT_ALLOWED'; end if;
 if char_length(v_name) not between 2 and 80 then raise exception 'TBLP:NAME_INVALID'; end if;
 if v_phone !~ '^[0-9]{7,15}$' then raise exception 'TBLP:PHONE_INVALID'; end if;
 select * into m from public.loyalty_members where id=p_member for update;
 if not found then raise exception 'TBLP:MEMBER_INVALID'; end if;
 if m.name=v_name and m.phone=v_phone then return jsonb_build_object('changed',false,'name',m.name,'phone',m.phone); end if;
 begin
  update public.loyalty_members set name=v_name,phone=v_phone where id=m.id;
 exception when unique_violation then raise exception 'TBLP:ALREADY_REGISTERED';
 end;
 insert into public.loyalty_member_edits(member_id,program_id,old_name,new_name,old_phone,new_phone,edited_by)
 values(m.id,m.program_id,m.name,v_name,m.phone,v_phone,v_email);
 return jsonb_build_object('changed',true,'name',v_name,'phone',v_phone);
end $function$
;

CREATE OR REPLACE FUNCTION public.loyalty_publish_kpis(p_client uuid, p_period date, p_total_sales numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare s jsonb; r record; v_metric uuid;
begin
 if not tbs_access.is_owner() or not public.has_client_access(p_client) then raise exception 'CFO only' using errcode='42501'; end if;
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
end $function$
;

CREATE OR REPLACE FUNCTION public.tbs_portal_benchmarks(p_client_id uuid, p_period_start date)
 RETURNS TABLE(sector text, metric text, n integer, p25 numeric, median numeric, p75 numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sector text;
begin
  if auth.uid() is null
     or not public.has_client_access(p_client_id)
     or not (tbs_access.is_owner() or public.tbs_is_client_for(p_client_id)) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select c.benchmark_sector into v_sector from public.clients c where c.id = p_client_id;
  if v_sector is null then
    return;
  end if;

  return query
  with peers as (
    select s.metrics
    from public.tbs_client_health_snapshots s
    join public.clients c on c.id = s.client_id
    where c.benchmark_sector = v_sector
      and c.financial_reports_required
      and c.id not in ('1c1153da-0789-4981-a2d0-e2efb320c284'::uuid, 'ca067f47-b0b1-410c-ab16-5ca36f9ac975'::uuid)
      and s.period_start = date_trunc('month', p_period_start)::date
      and s.data_complete
      and (s.period_start < date '2026-09-01'
           or exists (select 1 from public.tbs_monthly_closes mc
                      where mc.client_id = s.client_id
                        and date_trunc('month', mc.period_start) = s.period_start
                        and mc.status = 'CLOSED'))
  ), vals as (
    select m.metric, (p.metrics ->> m.metric)::numeric as v
    from peers p
    cross join (values ('net_margin'), ('gross_margin'), ('expenses_to_revenue')) as m(metric)
    where jsonb_typeof(p.metrics -> m.metric) = 'number'
  )
  select v_sector, vals.metric, count(*)::integer,
         round(percentile_cont(0.25) within group (order by vals.v)::numeric, 1),
         round(percentile_cont(0.5)  within group (order by vals.v)::numeric, 1),
         round(percentile_cont(0.75) within group (order by vals.v)::numeric, 1)
  from vals
  group by vals.metric
  having count(*) >= 5;

  if not found then
    return query select v_sector, null::text, 0, null::numeric, null::numeric, null::numeric;
  end if;
end;
$function$
;
