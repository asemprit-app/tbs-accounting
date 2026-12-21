-- Sector used to group industries for client-portal benchmarks (applied 2026-12-21).
-- Filled automatically from industry; NULL means no portfolio benchmark yet.
alter table public.clients add column if not exists benchmark_sector text
  check (benchmark_sector in ('salud','alimentos','inmuebles_hospedaje','oficios_tecnicos'));

comment on column public.clients.benchmark_sector is 'Sector para comparativas del portal. Se calcula automáticamente desde industry (trigger). NULL = sin comparativa de cartera. Solo cuentan clientes con financial_reports_required.';

create or replace function public.tbs_benchmark_sector_for(p_industry text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_industry in ('primary_care','aesthetic_gynecology','wellness_aesthetics') then 'salud'
    when p_industry in ('restaurant','bakery','bookstore_cafe') then 'alimentos'
    when p_industry in ('hospitality','commercial_leasing','coworking') then 'inmuebles_hospedaje'
    when p_industry in ('construction','hvac','solar','septic_services','auto_repair') then 'oficios_tecnicos'
    else null end;
$$;

create or replace function public.tbs_set_benchmark_sector()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.benchmark_sector := public.tbs_benchmark_sector_for(new.industry);
  return new;
end;
$$;

drop trigger if exists trg_clients_benchmark_sector on public.clients;
create trigger trg_clients_benchmark_sector
  before insert or update of industry, benchmark_sector on public.clients
  for each row execute function public.tbs_set_benchmark_sector();

update public.clients set benchmark_sector = public.tbs_benchmark_sector_for(industry);
