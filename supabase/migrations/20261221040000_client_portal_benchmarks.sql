-- Client portal ("Mi negocio"): clients read their own published monthly KPI
-- snapshots, and get anonymous sector benchmarks through a SECURITY DEFINER RPC
-- that only returns quartiles for groups of 5+ clients with monthly reports.

create policy tbs_health_client_read on public.tbs_client_health_snapshots
  for select to authenticated
  using (client_id = public.tbs_current_client_id() and data_complete);

create or replace function public.tbs_portal_benchmarks(p_client_id uuid, p_period_start date)
returns table(sector text, metric text, n integer, p25 numeric, median numeric, p75 numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_sector text;
begin
  if auth.uid() is null
     or not (public.tbs_is_staff() or p_client_id = public.tbs_current_client_id()) then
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

  -- Always tell the caller its sector, even when no metric reaches 5 peers.
  if not found then
    return query select v_sector, null::text, 0, null::numeric, null::numeric, null::numeric;
  end if;
end;
$$;

revoke all on function public.tbs_portal_benchmarks(uuid, date) from public, anon;
grant execute on function public.tbs_portal_benchmarks(uuid, date) to authenticated;
