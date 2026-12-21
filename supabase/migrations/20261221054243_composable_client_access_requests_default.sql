-- Access is composed of optional Client Portal, Payroll & Services, Invoices,
-- and Loyalty modules. Client Requests is always available to linked clients.
-- Existing profiles retain every module they previously could use; only new
-- or explicitly edited accounts follow the newly selected modules.
alter table public.profiles drop constraint tbs_profiles_access_level_check;
alter table public.profiles add constraint tbs_profiles_access_level_check
 check ((role='staff' and access_level in ('admin','supervisor'))
     or (role='client' and access_level in ('requests','portal','admin','portal,admin','invoicing','portal,invoicing','admin,invoicing','portal,admin,invoicing','loyalty','portal,loyalty','admin,loyalty','portal,admin,loyalty','invoicing,loyalty','portal,invoicing,loyalty','admin,invoicing,loyalty','portal,admin,invoicing,loyalty')));
update public.profiles set access_level='portal,'||access_level
 where role='client' and access_level in ('admin','invoicing','loyalty');
alter table public.profiles alter column access_level set default 'requests';

-- Keep the verified CFO-only staff restriction and the existing private
-- client/workspace guard. Exact token membership never grants staff permissions.
create or replace function tbs_access.module_allowed(p_client uuid,p_module text)
returns boolean language sql stable set search_path='' as $$
 select coalesce(public.has_client_access(p_client) and exists(
  select 1 from public.profiles p where p.id=auth.uid() and
   ((p.role='staff' and (p_module is distinct from 'loyalty' or tbs_access.is_owner())) or
    (p.role='client' and p.client_id=p_client and
      (p_module='requests' or (p_module in ('portal','admin','invoicing','loyalty')
        and p_module=any(string_to_array(p.access_level,','))))))
 ),false);
$$;
revoke all on function tbs_access.module_allowed(uuid,text) from public,anon;
grant execute on function tbs_access.module_allowed(uuid,text) to authenticated;

-- Requests/messages/documents are independent of Client Portal access.
alter policy tbs_client_module_guard on public.tbs_client_requests
 using (tbs_access.module_allowed(client_id,'requests'))
 with check (tbs_access.module_allowed(client_id,'requests'));

-- The approved-snapshot policy already calls module_allowed(...,'portal').
-- Also protect the benchmark RPC, which otherwise bypasses snapshot RLS.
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
     or not tbs_access.module_allowed(p_client_id,'portal')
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
