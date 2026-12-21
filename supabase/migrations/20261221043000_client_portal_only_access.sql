-- Portal-only client access ("Mi negocio"): profiles.access_level = 'portal'.
-- 1) Clients see only months whose Monthly Close is approved (CLOSED). Per Armando
--    (2026-12-21), every month before September 2026 counts as approved.
-- 2) Benchmarks use only approved months.
-- 3) Portal-only users are blocked by RESTRICTIVE policies from every other
--    client-scoped table, so they can only read their own published snapshots.

alter table public.profiles drop constraint if exists tbs_profiles_access_level_check;
alter table public.profiles add constraint tbs_profiles_access_level_check
  check (access_level = any (array['supervisor'::text, 'admin'::text, 'portal'::text]));

create or replace function public.tbs_is_portal_only()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p
                where p.id = auth.uid() and p.role = 'client' and p.access_level = 'portal');
$$;
revoke all on function public.tbs_is_portal_only() from public, anon;
grant execute on function public.tbs_is_portal_only() to authenticated;

drop policy if exists tbs_health_client_read on public.tbs_client_health_snapshots;
create policy tbs_health_client_read on public.tbs_client_health_snapshots
  for select to authenticated
  using (
    client_id = public.tbs_current_client_id()
    and data_complete
    and (tbs_client_health_snapshots.period_start < date '2026-09-01'
         or exists (select 1 from public.tbs_monthly_closes mc
                    where mc.client_id = tbs_client_health_snapshots.client_id
                      and date_trunc('month', mc.period_start) = tbs_client_health_snapshots.period_start
                      and mc.status = 'CLOSED'))
  );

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
$$;

-- Restrictive guard on every client-scoped table except the portal's own data.
do $$
declare t record;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'client_id' and tb.table_type = 'BASE TABLE'
      and c.table_name not in ('tbs_client_health_snapshots', 'profiles')
  loop
    execute format('drop policy if exists tbs_portal_only_guard on public.%I', t.table_name);
    execute format('create policy tbs_portal_only_guard on public.%I as restrictive for all to authenticated using (not (select public.tbs_is_portal_only())) with check (not (select public.tbs_is_portal_only()))', t.table_name);
  end loop;
end $$;
