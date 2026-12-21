-- Include the published operational KPI measurements in existing monthly portal
-- snapshots. Retain the financial metrics, approval rules and existing RLS.
-- Do not publish internal notes or definitions' descriptions.
with operational as (
 select s.client_id,s.period_start,
        jsonb_agg(jsonb_build_object(
          'metricId',m.id,'name',m.name,'unit',coalesce(nullif(m.unit,''),'unidades'),
          'aggregation',coalesce(m.aggregation,'sum'),'value',v.value
        ) order by m.name,m.id) as entries
 from public.tbs_client_health_snapshots s
 join public.tbs_operational_metric_values v on v.client_id=s.client_id and v.period_month=s.period_start
 join public.tbs_operational_metrics m on m.id=v.metric_id and m.client_id=v.client_id
 where m.active and v.value is not null
 group by s.client_id,s.period_start
)
update public.tbs_client_health_snapshots s
set metrics=jsonb_set(coalesce(s.metrics,'{}'::jsonb),'{operational}',o.entries,true)
from operational o
where s.client_id=o.client_id and s.period_start=o.period_start
  and not (coalesce(s.metrics,'{}'::jsonb) ? 'operational');
