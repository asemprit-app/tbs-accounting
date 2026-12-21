-- Classification used by Client Profile and new executive reports.
alter table public.clients
  add column industry text not null default 'general',
  add constraint clients_industry_check check (industry in ('general', 'services', 'retail', 'restaurant', 'bakery', 'bookstore_cafe', 'poultry_eggs', 'coworking', 'pharmacy', 'healthcare', 'primary_care', 'aesthetic_gynecology', 'veterinary', 'eldercare', 'gym', 'construction', 'hospitality', 'solar', 'customs_logistics', 'lottery_retail', 'insurance', 'hvac', 'commercial_leasing'));
